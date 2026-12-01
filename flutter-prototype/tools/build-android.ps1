param(
    [string]$FlutterSdk = 'E:\Claudework\.shared-tools\flutter\3.41.9-source',
    [string]$AndroidSdk = $env:ANDROID_HOME,
    [string]$NodeArchive,
    [string]$OutputFile,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$prototype = Split-Path $PSScriptRoot -Parent
$repo = Split-Path $prototype -Parent
. (Join-Path $PSScriptRoot 'app-version.ps1')
$appVersion = Get-DndAppVersion $prototype
$flutter = Join-Path $FlutterSdk 'bin\flutter.bat'
if (!(Test-Path -LiteralPath $flutter)) { throw "Flutter SDK not found at $FlutterSdk" }
if (!$AndroidSdk) { throw 'Set ANDROID_HOME or pass -AndroidSdk.' }
$env:ANDROID_HOME = $AndroidSdk
$env:ANDROID_SDK_ROOT = $AndroidSdk
$llvm = Join-Path $AndroidSdk 'ndk\29.0.14206865\toolchains\llvm\prebuilt\windows-x86_64\bin'
$clang = Join-Path $llvm 'clang++.exe'
if (!(Test-Path -LiteralPath $clang)) { throw 'Install Android NDK 29.0.14206865.' }
$cachedPub = Join-Path (Split-Path $FlutterSdk -Parent) 'pub-cache'
if (!$env:PUB_CACHE -and (Test-Path -LiteralPath $cachedPub)) { $env:PUB_CACHE = $cachedPub }

function Invoke-Checked($Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool exited with code $LASTEXITCODE" }
}

$signing = (New-Item -ItemType Directory -Force (Join-Path $prototype '.android-signing')).FullName
$keystore = Join-Path $signing 'debug.keystore'
if (!(Test-Path -LiteralPath $keystore)) {
    $keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool.exe' }
    Invoke-Checked $keytool @('-genkeypair', '-keystore', $keystore, '-storepass', 'android',
        '-alias', 'androiddebugkey', '-keypass', 'android', '-keyalg', 'RSA', '-keysize', '2048',
        '-validity', '10000', '-dname', 'CN=Android Debug,O=Android,C=US', '-noprompt')
}

$stage = (New-Item -ItemType Directory -Force (Join-Path $prototype '.dart_tool\android-rules')).FullName
$nodeVersion = '24.22.1-0'
$nodeFile = "nodejs-mobile-android-lite-$nodeVersion.zip"
$nodeHash = '87ac319660b9dbff1c3a878d5dec2e15560a42f04d7660c8ddaf87c24627ac82'
if (!$NodeArchive) {
    $NodeArchive = Join-Path $stage $nodeFile
    if (!(Test-Path -LiteralPath $NodeArchive)) {
        if ($Offline) { throw 'Provide the cached Node.js Mobile archive with -NodeArchive.' }
        $download = "$NodeArchive.partial"
        Invoke-Checked curl.exe @('--fail', '--location', '--retry', '2', '--connect-timeout', '20',
            '--max-time', '180', '--output', $download,
            "https://github.com/fogtape/nodejs-mobile/releases/download/v$nodeVersion/$nodeFile")
        if ((Get-FileHash -LiteralPath $download).Hash -ne $nodeHash) {
            throw 'Unexpected Node.js Mobile download checksum.'
        }
        Move-Item -LiteralPath $download -Destination $NodeArchive
    }
}
if ((Get-FileHash -LiteralPath $NodeArchive).Hash -ne $nodeHash) {
    throw 'Unexpected Node.js Mobile archive checksum.'
}

$node = Join-Path $stage "node-$nodeVersion"
Expand-Archive -LiteralPath $NodeArchive -DestinationPath $node -Force
$nodeLicense = Join-Path $stage 'Node.js-24.22.1-LICENSE.txt'
if (!(Test-Path -LiteralPath $nodeLicense)) {
    if ($Offline) { throw "The cached Node.js license is missing at $nodeLicense." }
    Invoke-Checked curl.exe @('--fail', '--location', '--connect-timeout', '20',
        '--max-time', '60', '--output', $nodeLicense,
        'https://raw.githubusercontent.com/nodejs/node/v24.22.1/LICENSE')
}
if ((Get-FileHash -LiteralPath $nodeLicense).Hash -ne '5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace') {
    throw 'Unexpected Node.js license checksum.'
}
$runtime = (New-Item -ItemType Directory -Force (Join-Path $stage 'runtime')).FullName
$assets = (New-Item -ItemType Directory -Force (Join-Path $stage 'assets')).FullName
$drawable = (New-Item -ItemType Directory -Force (Join-Path $stage 'res\drawable-nodpi')).FullName
$archive = Join-Path $assets 'dnd-rules.zip'

Push-Location -LiteralPath $prototype
try {
    Invoke-Checked python @('tools/prepare_assets.py')
    Invoke-Checked node @('tools/package_rules.mjs', $runtime, '--android')
    Invoke-Checked node @('tools/package_dice.mjs', (Join-Path $assets 'dnd-dice'))
    Copy-Item -LiteralPath 'windows/app-icon.png' -Destination (Join-Path $drawable 'dnd_launcher.png') -Force

    foreach ($abi in @('arm64-v8a', 'x86_64')) {
        $triple = if ($abi -eq 'arm64-v8a') { 'aarch64-linux-android' } else { 'x86_64-linux-android' }
        $output = (New-Item -ItemType Directory -Force (Join-Path $stage "jniLibs\$abi")).FullName
        $library = Get-ChildItem -LiteralPath $node -Filter libnode.so -Recurse |
            Where-Object { $_.Directory.Name -eq $abi } | Select-Object -First 1
        if (!$library) { throw "libnode.so missing for $abi" }
        Copy-Item -LiteralPath $library.FullName -Destination $output -Force
        Copy-Item -LiteralPath (Join-Path $llvm "../sysroot/usr/lib/$triple/libc++_shared.so") -Destination $output -Force
        Invoke-Checked $clang @("--target=${triple}24", '-O2', '-pie', '-nostdlib++',
            '-Wl,-s,-z,max-page-size=16384', '-Wl,-rpath,$ORIGIN', '-L', $output,
            'android/rules_main.cpp', '-Wl,--no-as-needed', '-lc++_shared', '-lnode',
            '-o', (Join-Path $output 'libdnd_rules.so'))
    }
    Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $runtime 'licenses\Node.js.txt') -Force
    Push-Location -LiteralPath $runtime
    try {
        Invoke-Checked python @('-m', 'zipfile', '-c', $archive, 'app', 'dnd5e.db', 'licenses')
    } finally {
        Pop-Location
    }
    [IO.File]::WriteAllText((Join-Path $assets 'dnd-rules.version'), (Get-FileHash -LiteralPath $archive).Hash.ToLowerInvariant())
    $buildArguments = @('--suppress-analytics', 'build', 'apk', '--release',
        '--target-platform', 'android-arm64,android-x64', "--dart-define=$($appVersion.Define)",
        "--build-name=$($appVersion.Number)", "--build-number=$($appVersion.BuildNumber)")
    if ($Offline) {
        Invoke-Checked $flutter @('--suppress-analytics', 'pub', 'get', '--offline')
        $buildArguments += '--no-pub'
    }
    Invoke-Checked $flutter $buildArguments
} finally {
    Pop-Location
}

if (!$OutputFile) {
    $OutputFile = Join-Path $repo "release\DND5e-$($appVersion.Label)-Flutter-Android.apk"
}
$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile)
New-Item -ItemType Directory -Force (Split-Path $destination -Parent) | Out-Null
Copy-Item -LiteralPath (Join-Path $prototype 'build\app\outputs\flutter-apk\app-release.apk') -Destination $destination -Force
Get-Item -LiteralPath $destination
