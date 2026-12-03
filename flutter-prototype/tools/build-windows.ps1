param(
    [string]$FlutterSdk = 'E:\Claudework\.shared-tools\flutter\3.41.9-source',
    [string]$Zig = 'E:\Claudework\.shared-tools\zig\0.15.2\zig-x86_64-windows-0.15.2\zig.exe',
    [string]$WebView2Package,
    [string]$VcRedistDirectory = "$env:SystemRoot\System32",
    [string]$OutputFile,
    [string]$BuildDirectory,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$prototype = Split-Path $PSScriptRoot -Parent
$repo = Split-Path $prototype -Parent
if ($WebView2Package) { $WebView2Package = (Resolve-Path -LiteralPath $WebView2Package).Path }
. (Join-Path $PSScriptRoot 'app-version.ps1')
$appVersion = Get-DndAppVersion $prototype
$version = $appVersion.Number
$versionLabel = $appVersion.Label
$portableName = "DND5e-$versionLabel-Flutter-win-x64.exe"
$dartDefine = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($appVersion.Define))
$exe = if ($OutputFile) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile) } else {
    Join-Path $repo "release\$portableName"
}
$buildPath = if ($BuildDirectory) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BuildDirectory) } else {
    Join-Path $prototype 'build\zig-windows'
}
$flutter = Join-Path $FlutterSdk 'bin\flutter.bat'
$cachedPub = Join-Path (Split-Path $FlutterSdk -Parent) 'pub-cache'
if (!$env:PUB_CACHE -and (Test-Path -LiteralPath $cachedPub)) { $env:PUB_CACHE = $cachedPub }
if (!(Test-Path -LiteralPath $flutter)) { throw "Flutter SDK not found at $FlutterSdk" }
$zigCommand = Get-Command $Zig -ErrorAction SilentlyContinue
if (!$zigCommand) { throw "Zig was not found at $Zig" }
$zigLibrary = Join-Path (Split-Path $zigCommand.Source -Parent) 'lib'
if (!$env:ZIG_LIB_DIR -and (Test-Path -LiteralPath $zigLibrary)) { $env:ZIG_LIB_DIR = $zigLibrary }

function Invoke-Checked($Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool exited with code $LASTEXITCODE" }
}

function Build-AppResources($Output, $OriginalFilename, [string]$DescriptionSuffix = '') {
    $template = Get-Content -LiteralPath (Join-Path $prototype 'windows/app.rc.in') -Raw -Encoding UTF8
    $script = $template.Replace('@DISPLAY_VERSION@', $versionLabel)
    $script = $script.Replace('@WINDOWS_VERSION@', $appVersion.Windows)
    $script = $script.Replace('@VERSION@', $version).Replace('@FILENAME@', $OriginalFilename)
    $script = $script.Replace('@FILE_DESCRIPTION_SUFFIX@', $DescriptionSuffix)
    $resourceName = [IO.Path]::GetFileNameWithoutExtension($OriginalFilename)
    $source = Join-Path $resourceDirectory "$resourceName.rc"
    [IO.File]::WriteAllText($source, $script, [Text.UTF8Encoding]::new($false))
    Push-Location -LiteralPath $resourceDirectory
    try {
        Invoke-Checked $Zig @('rc', '/:no-preprocess', '/c', '65001',
            '/:output-format', 'coff', '/:target', 'x64', '/fo', $Output, $source)
    } finally {
        Pop-Location
    }
}

function Assert-AppVersion($Executable) {
    $details = (Get-Item -LiteralPath $Executable).VersionInfo
    if ($details.FileVersion -ne $version -or $details.ProductVersion -ne $version) {
        throw "Windows version verification failed for $Executable"
    }
}

function Get-WebView2Sdk([string]$BuildPath) {
    $version = '1.0.4370.26'
    $expected = '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'
    $filename = "microsoft.web.webview2.$version.nupkg"
    $archive = $WebView2Package
    if (!$archive) {
        $archive = Join-Path $BuildPath $filename
        if (!(Test-Path -LiteralPath $archive -PathType Leaf)) {
            if ($Offline) { throw 'Provide the cached WebView2 SDK with -WebView2Package.' }
            $partial = "$archive.partial"
            Invoke-Checked curl.exe @('--fail', '--location', '--retry', '2', '--max-time', '120',
                '--output', $partial, "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/$filename")
            if ((Get-FileHash -LiteralPath $partial).Hash -ne $expected) { throw 'Unexpected WebView2 SDK checksum.' }
            Move-Item -LiteralPath $partial -Destination $archive
        }
    }
    if ((Get-FileHash -LiteralPath $archive).Hash -ne $expected) { throw 'Unexpected WebView2 SDK checksum.' }
    $sdk = Join-Path $BuildPath "webview2-$version"
    Invoke-Checked python @('-m', 'zipfile', '-e', $archive, $sdk)
    return $sdk
}

Push-Location -LiteralPath $prototype
try {
    Invoke-Checked python @('tools/prepare_assets.py')
    $resolvePackages = @('pub', 'get')
    if ($Offline) { $resolvePackages += '--offline' }
    Invoke-Checked $flutter $resolvePackages
    $build = (New-Item -Force -ItemType Directory -Path $buildPath).FullName
    $data = (New-Item -Force -ItemType Directory -Path "$build\data").FullName
    Invoke-Checked $flutter @('--suppress-analytics', 'assemble', '-dTargetPlatform=windows-x64', '-dBuildMode=release', '-dTargetFile=lib/main.dart', '-dTreeShakeIcons=true', "-dDartDefines=$dartDefine", "--output=$data", 'release_bundle_windows-x64_assets')

    $engine = Join-Path $prototype 'windows\flutter\ephemeral'
    $staging = Join-Path $build 'runtime'
    $runtimeFiles = (New-Item -Force -ItemType Directory -Path "$staging\data").FullName
    Copy-Item -LiteralPath "$engine\flutter_windows.dll" -Destination $staging -Force
    Copy-Item -LiteralPath "$engine\icudtl.dat", "$data\windows\app.so" -Destination $runtimeFiles -Force
    Copy-Item -LiteralPath "$data\flutter_assets" -Destination $runtimeFiles -Recurse -Force
    foreach ($dll in @('msvcp140.dll', 'vcruntime140.dll', 'vcruntime140_1.dll')) {
        Copy-Item -LiteralPath (Join-Path $VcRedistDirectory $dll) -Destination $staging -Force
    }
    Copy-Item -LiteralPath (Join-Path $FlutterSdk 'LICENSE') -Destination "$staging\Flutter-LICENSE.txt" -Force
    Invoke-Checked node @('tools/package_rules.mjs', "$staging\rules")
    Invoke-Checked node @('tools/package_dice.mjs', "$staging\dice")
    $webView2 = Get-WebView2Sdk $build
    Copy-Item -LiteralPath "$webView2\build\native\x64\WebView2Loader.dll" -Destination $staging -Force
    Copy-Item -LiteralPath "$webView2\LICENSE.txt" -Destination "$staging\dice\licenses\WebView2.txt" -Force

    $resourceDirectory = (New-Item -Force -ItemType Directory -Path "$build\resources").FullName
    Copy-Item -LiteralPath 'windows/app.ico' -Destination $resourceDirectory -Force
    $runner = Join-Path $staging 'DndV4Flutter.exe'
    $runnerResources = Join-Path $resourceDirectory 'runner.obj'
    Build-AppResources $runnerResources 'DndV4Flutter.exe'
    $runnerObject = Join-Path $build 'runner-code.obj'
    $diceObject = Join-Path $build 'dice-surface.obj'
    Invoke-Checked $Zig @('cc', '-target', 'x86_64-windows-gnu', '-O2', '-Wall', '-Wextra',
        '-municode', '-I', $engine, '-c', 'windows/runner.c', '-o', $runnerObject)
    Invoke-Checked $Zig @('c++', '-target', 'x86_64-windows-gnu', '-std=c++17', '-fms-extensions',
        '-O2', '-I', $engine, '-I', 'windows', '-I', "$webView2\build\native\include", '-c', 'windows/dice_surface.cpp', '-o', $diceObject)
    Invoke-Checked $Zig @('c++', '-target', 'x86_64-windows-gnu', '-municode', '-Wl,--subsystem,windows',
        $runnerObject, $diceObject, $runnerResources, "$engine\flutter_windows.dll.lib",
        '-lcomdlg32', '-ldwmapi', '-ldcomp', '-lole32', '-lshell32', '-lgdi32', '-o', $runner)
    Assert-AppVersion $runner

    $launcher = (New-Item -Force -ItemType Directory -Path "$build\launcher").FullName
    Copy-Item -LiteralPath 'windows/portable.go' -Destination "$launcher\main.go" -Force
    [IO.File]::WriteAllText("$launcher\go.mod", "module dnd5e-portable`n`ngo 1.23`n")
    Build-AppResources (Join-Path $launcher 'rsrc_windows_amd64.syso') $portableName ' Portable'
    Invoke-Checked python @('tools/package_runtime.py', $staging, "$launcher\payload.zip")
    New-Item -Force -ItemType Directory -Path (Split-Path $exe -Parent) | Out-Null
    Push-Location -LiteralPath $launcher
    try {
        $env:GOOS = 'windows'
        $env:GOARCH = 'amd64'
        $env:CGO_ENABLED = '0'
        Invoke-Checked go @('build', '-trimpath', '-ldflags', "-s -w -H=windowsgui -X main.versionLabel=$versionLabel", '-o', $exe, '.')
    } finally {
        Pop-Location
    }
    Assert-AppVersion $exe
    Get-Item -LiteralPath $exe
} finally {
    Pop-Location
}
