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
$manifest = Get-Content -LiteralPath (Join-Path $prototype 'pubspec.yaml') -Raw
$match = [regex]::Match($manifest, '(?m)^version:[ \t]*(\d+)\.(\d+)\.(\d+)(?:\+\d+)?[ \t]*\r?$')
if (!$match.Success) { throw 'Expected a numeric application version in pubspec.yaml' }
$versionParts = 1..3 | ForEach-Object { [int]$match.Groups[$_].Value }
if ($versionParts | Where-Object { $_ -gt 65535 }) { throw 'The Windows version parts must fit in 16 bits' }
$version = $versionParts -join '.'
$versionLabel = if ($versionParts[2]) { "v$version" } else { "v$($versionParts[0]).$($versionParts[1])" }
$portableName = "DND5e-$versionLabel-Flutter-win-x64.exe"
$dartDefine = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("DND_DESKTOP_VERSION=$versionLabel"))
$exe = if ($OutputFile) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile) } else {
    Join-Path $repo "release\$portableName"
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

function Build-AppResources($Output, $OriginalFilename, $Description) {
    $template = Get-Content -LiteralPath (Join-Path $prototype 'windows/app.rc.in') -Raw -Encoding UTF8
    $script = $template.Replace('@DISPLAY_VERSION@', $versionLabel)
    $script = $script.Replace('@WINDOWS_VERSION@', (($versionParts + 0) -join ','))
    $script = $script.Replace('@VERSION@', $version).Replace('@FILENAME@', $OriginalFilename)
    $script = $script.Replace('@FILE_DESCRIPTION@', $Description)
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

    $resourceDirectory = (New-Item -Force -ItemType Directory -Path "$build\resources").FullName
    Copy-Item -LiteralPath 'windows/app.ico' -Destination $resourceDirectory -Force
    $runner = Join-Path $staging 'DndV4Flutter.exe'
    $runnerResources = Join-Path $resourceDirectory 'runner.obj'
    Build-AppResources $runnerResources 'DndV4Flutter.exe' 'D&D 5e Character Manager'
    Invoke-Checked $Zig @('cc', '-target', 'x86_64-windows-gnu', '-O2', '-Wall', '-Wextra',
        '-municode', '-Wl,--subsystem,windows', '-I', $engine, 'windows/runner.c',
        $runnerResources, "$engine\flutter_windows.dll.lib",
        '-lcomdlg32', '-ldwmapi', '-lole32', '-lshell32', '-lgdi32', '-o', $runner)
    Assert-AppVersion $runner

    $launcher = (New-Item -Force -ItemType Directory -Path "$build\launcher").FullName
    Copy-Item -LiteralPath 'windows/portable.go' -Destination "$launcher\main.go" -Force
    [IO.File]::WriteAllText("$launcher\go.mod", "module dnd5e-portable`n`ngo 1.23`n")
    Build-AppResources (Join-Path $launcher 'rsrc_windows_amd64.syso') $portableName 'D&D 5e Character Manager Portable'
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
