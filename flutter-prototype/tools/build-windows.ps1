param(
    [string]$FlutterSdk = 'E:\Claudework\.shared-tools\flutter\3.41.9-source',
    [string]$Zig = 'E:\Claudework\.shared-tools\zig\0.15.2\zig-x86_64-windows-0.15.2\zig.exe',
    [string]$VcRedistDirectory = "$env:SystemRoot\System32",
    [string]$OutputFile,
    [string]$BuildDirectory,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$prototype = Split-Path $PSScriptRoot -Parent
$repo = Split-Path $prototype -Parent
$exe = if ($OutputFile) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile) } else {
    Join-Path $repo 'release\DND5e-V4-Flutter-win-x64.exe'
}
$buildPath = if ($BuildDirectory) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BuildDirectory) } else {
    Join-Path $prototype 'build\zig-windows'
}
$flutter = Join-Path $FlutterSdk 'bin\flutter.bat'
if (!(Test-Path -LiteralPath $flutter)) { throw "Flutter SDK not found at $FlutterSdk" }
$zigCommand = Get-Command $Zig -ErrorAction SilentlyContinue
if (!$zigCommand) { throw "Zig was not found at $Zig" }
$zigLibrary = Join-Path (Split-Path $zigCommand.Source -Parent) 'lib'
if (!$env:ZIG_LIB_DIR -and (Test-Path -LiteralPath $zigLibrary)) { $env:ZIG_LIB_DIR = $zigLibrary }

function Invoke-Checked($Tool, [string[]]$Arguments) {
    & $Tool @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool exited with code $LASTEXITCODE" }
}

Push-Location -LiteralPath $prototype
try {
    Invoke-Checked python @('tools/prepare_assets.py')
    $resolvePackages = @('pub', 'get')
    if ($Offline) { $resolvePackages += '--offline' }
    Invoke-Checked $flutter $resolvePackages
    $build = (New-Item -Force -ItemType Directory -Path $buildPath).FullName
    $data = (New-Item -Force -ItemType Directory -Path "$build\data").FullName
    Invoke-Checked $flutter @('--suppress-analytics', 'assemble', '-dTargetPlatform=windows-x64', '-dBuildMode=release', '-dTargetFile=lib/main.dart', '-dTreeShakeIcons=true', "--output=$data", 'release_bundle_windows-x64_assets')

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

    Invoke-Checked $Zig @('cc', '-target', 'x86_64-windows-gnu', '-O2', '-Wall', '-Wextra',
        '-municode', '-Wl,--subsystem,windows', '-I', $engine, 'windows/runner.c', "$engine\flutter_windows.dll.lib",
        '-lcomdlg32', '-ldwmapi', '-lole32', '-lshell32', '-lgdi32', '-o', "$staging\DndV4Flutter.exe")

    $launcher = (New-Item -Force -ItemType Directory -Path "$build\launcher").FullName
    Copy-Item -LiteralPath 'windows/portable.go' -Destination "$launcher\main.go" -Force
    Invoke-Checked python @('tools/package_runtime.py', $staging, "$launcher\payload.zip")
    New-Item -Force -ItemType Directory -Path (Split-Path $exe -Parent) | Out-Null
    Push-Location -LiteralPath $launcher
    try {
        $env:GOOS = 'windows'
        $env:GOARCH = 'amd64'
        $env:CGO_ENABLED = '0'
        Invoke-Checked go @('build', '-trimpath', '-ldflags', '-s -w -H=windowsgui', '-o', $exe, 'main.go')
    } finally {
        Pop-Location
    }
    Get-Item -LiteralPath $exe
} finally {
    Pop-Location
}
