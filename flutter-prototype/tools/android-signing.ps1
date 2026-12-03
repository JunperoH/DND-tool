# Public SHA-256 of the certificate on the published v0.4.09 Android APK.
$DndAndroidReleaseCertificate = 'c6c34a540e640c623ff346cc77392766972f534c9e9156b07ba561b50deaa1a4'

function Resolve-DndAndroidKeystore([string]$Path, [string]$Prototype) {
    if (!$Path) { $Path = Join-Path $Prototype '.android-signing\debug.keystore' }
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw 'The existing Android release keystore is required. Set DND_ANDROID_KEYSTORE or pass -AndroidKeystore.'
    }
    $keystore = (Resolve-Path -LiteralPath $Path).Path
    $keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool.exe' }
    $pem = (& $keytool -exportcert -rfc -keystore $keystore -alias androiddebugkey -storepass android) -join "`n"
    if ($LASTEXITCODE -ne 0 -or $pem -notmatch '-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----') {
        throw 'Unable to read the Android release certificate from the supplied keystore.'
    }
    $certificate = [Convert]::FromBase64String($Matches[1])
    $sha256 = [Security.Cryptography.SHA256]::Create()
    try { $fingerprint = [BitConverter]::ToString($sha256.ComputeHash($certificate)).Replace('-', '') }
    finally { $sha256.Dispose() }
    if ($fingerprint -ne $DndAndroidReleaseCertificate) {
        throw "The Android keystore does not match the published release certificate ($DndAndroidReleaseCertificate)."
    }
    return $keystore
}

function Assert-DndApkCertificate([string]$Apk, [string]$AndroidSdk) {
    $buildTools = Get-ChildItem -LiteralPath (Join-Path $AndroidSdk 'build-tools') -Directory |
        Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' -and (Test-Path -LiteralPath (Join-Path $_.FullName 'apksigner.bat')) } |
        Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1
    if (!$buildTools) { throw 'Android SDK Build Tools with apksigner are required.' }
    $report = & (Join-Path $buildTools.FullName 'apksigner.bat') verify --print-certs $Apk
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    $certificates = [regex]::Matches(($report -join "`n"), '(?m)^(?:Signer #\d+|V[1-4] Signer(?: #\d+)?:) certificate SHA-256 digest:\s*([a-fA-F0-9]{64})\s*$') |
        ForEach-Object { $_.Groups[1].Value.ToLowerInvariant() } | Sort-Object -Unique
    if (@($certificates).Count -ne 1 -or $certificates -ne $DndAndroidReleaseCertificate) {
        throw "The APK does not match the published release certificate ($DndAndroidReleaseCertificate)."
    }
}
