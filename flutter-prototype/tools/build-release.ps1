param(
    [string]$OutputDirectory,
    [string]$FlutterSdk,
    [string]$AndroidSdk,
    [string]$AndroidKeystore,
    [string]$NodeArchive,
    [string]$Zig,
    [string]$WebView2Package,
    [string]$VcRedistDirectory,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$prototype = Split-Path $PSScriptRoot -Parent
$repo = Split-Path $prototype -Parent
. (Join-Path $PSScriptRoot 'app-version.ps1')
$version = Get-DndAppVersion $prototype
if (!$OutputDirectory) { $OutputDirectory = Join-Path $repo 'release\synced' }
$output = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$destination = Join-Path $output $version.Label
if (Test-Path -LiteralPath $destination) {
    throw "Release already exists at $destination. Increment the version in pubspec.yaml or choose another output directory."
}

$androidOptions = @{ Offline = $Offline }
$windowsOptions = @{ Offline = $Offline }
foreach ($name in @('FlutterSdk', 'AndroidSdk', 'AndroidKeystore', 'NodeArchive')) {
    if ($PSBoundParameters.ContainsKey($name)) { $androidOptions[$name] = $PSBoundParameters[$name] }
}
foreach ($name in @('FlutterSdk', 'Zig', 'WebView2Package', 'VcRedistDirectory')) {
    if ($PSBoundParameters.ContainsKey($name)) { $windowsOptions[$name] = $PSBoundParameters[$name] }
}

# Publish the version directory in one rename on the same volume.
$stage = Join-Path $output ('.staging-' + [Guid]::NewGuid().ToString('N'))
$apk = Join-Path $stage "DND5e-$($version.Label)-Flutter-Android.apk"
$exe = Join-Path $stage "DND5e-$($version.Label)-Flutter-win-x64.exe"
New-Item -ItemType Directory -Path $stage | Out-Null
try {
    & (Join-Path $PSScriptRoot 'build-android.ps1') @androidOptions -OutputFile $apk | Out-Host
    & (Join-Path $PSScriptRoot 'build-windows.ps1') @windowsOptions -OutputFile $exe | Out-Host
    if (!(Test-Path -LiteralPath $apk -PathType Leaf) -or !(Test-Path -LiteralPath $exe -PathType Leaf)) {
        throw 'Release requires both the APK and the EXE.'
    }
    $currentVersion = Get-DndAppVersion $prototype
    if ($currentVersion.Number -ne $version.Number -or $currentVersion.BuildNumber -ne $version.BuildNumber) {
        throw 'The version in pubspec.yaml changed during the build.'
    }
    [IO.Directory]::Move($stage, $destination)
} finally {
    if (Test-Path -LiteralPath $stage -PathType Container) {
        foreach ($file in @($apk, $exe)) {
            if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
        }
        [IO.Directory]::Delete($stage)
    }
}

Get-ChildItem -LiteralPath $destination -File
