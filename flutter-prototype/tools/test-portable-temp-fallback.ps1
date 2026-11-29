param(
    [Parameter(Mandatory)][string]$Executable,
    [Parameter(Mandatory)][string]$TestRoot
)

$ErrorActionPreference = 'Stop'
$exe = (Get-Item -LiteralPath $Executable).FullName
$root = (New-Item -ItemType Directory -Force -Path $TestRoot).FullName
$fixture = (New-Item -ItemType Directory -Path (Join-Path $root ("temp-fallback-" + [guid]::NewGuid()))).FullName
$blocked = (New-Item -ItemType Directory -Path (Join-Path $fixture 'blocked-temp')).FullName
$data = Join-Path $fixture 'Data-Flutter'
$export = Join-Path $fixture 'result.dnd5e.json'
$originalAcl = Get-Acl -LiteralPath $blocked
$blockedAcl = Get-Acl -LiteralPath $blocked
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User
$blockedAcl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new(
    $identity, [Security.AccessControl.FileSystemRights]::CreateDirectories,
    [Security.AccessControl.AccessControlType]::Deny))

Set-Acl -LiteralPath $blocked -AclObject $blockedAcl
try {
    $denied = $false
    try {
        [void][IO.Directory]::CreateDirectory((Join-Path $blocked 'probe'))
    } catch {
        $denied = $_.Exception.GetBaseException() -is [UnauthorizedAccessException]
        if (!$denied) { throw }
    }
    if (!$denied) { throw 'Test fixture did not deny directory creation' }

    $start = [Diagnostics.ProcessStartInfo]::new($exe)
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardError = $true
    $start.Environment['TEMP'] = $blocked
    $start.Environment['TMP'] = $blocked
    $start.Environment['DND_FLUTTER_DATA_DIR'] = $data
    [void]$start.Environment.Remove('DND_FLUTTER_RULES_DIR')
    $start.ArgumentList.Add('--smoke-export')
    $start.ArgumentList.Add($export)
    $process = [Diagnostics.Process]::Start($start)
    $stderr = $process.StandardError.ReadToEndAsync()
    if (!$process.WaitForExit(45000)) {
        $process.Kill($true)
        throw 'The portable startup smoke test timed out'
    }
    if ($process.ExitCode -ne 0) { throw $stderr.GetAwaiter().GetResult().Trim() }

    $document = Get-Content -LiteralPath $export -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($document.format -ne 'dnd5e-character' -or $document.character.level -ne 2) {
        throw 'The portable startup test did not export the expected character'
    }
    if (!(Test-Path -LiteralPath (Join-Path $data 'characters.db')) -or
        @(Get-ChildItem -LiteralPath $data -Directory -Filter 'dnd-v4-flutter-*').Count -ne 0) {
        throw 'Expected the character database and a clean runtime directory'
    }
    Write-Output 'Portable startup, character export, and runtime cleanup passed with TEMP and TMP denied.'
} finally {
    Set-Acl -LiteralPath $blocked -AclObject $originalAcl
}
