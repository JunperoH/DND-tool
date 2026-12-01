function Get-DndAppVersion([string]$PrototypeDirectory) {
    $manifest = Get-Content -LiteralPath (Join-Path $PrototypeDirectory 'pubspec.yaml') -Raw
    $match = [regex]::Match($manifest, '(?m)^version:[ \t]*(\d+)\.(\d+)\.(\d+)(?:\+\d+)?[ \t]*\r?$')
    if (!$match.Success) { throw 'Expected a numeric application version in pubspec.yaml' }
    $parts = 1..3 | ForEach-Object { [int]$match.Groups[$_].Value }
    if ($parts | Where-Object { $_ -gt 65535 }) { throw 'Windows version parts must fit in 16 bits' }
    $label = 'v{0}.{1}.{2:00}' -f $parts
    [PSCustomObject]@{
        Number = $parts -join '.'
        Windows = ($parts + 0) -join ','
        Label = $label
        Define = "DND_DESKTOP_VERSION=$label"
    }
}
