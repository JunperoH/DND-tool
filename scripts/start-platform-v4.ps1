param([switch]$KeepAlive, [switch]$Rebuild, [switch]$NoOpen)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$app = Join-Path $root 'app'
$v4 = Join-Path $root 'v4-app'
$web = 'http://127.0.0.1:5174'
$api = 'http://127.0.0.1:3001'
$launcherLog = Join-Path $v4 'launcher-v4.log'
$sharedNode = 'E:\Claudework\.shared-tools\nodejs\22.12.0\node-v22.12.0-win-x64\node.exe'
$node = $null
if (Test-Path -LiteralPath $sharedNode) {
    try {
        & $sharedNode --version *> $null
        if ($LASTEXITCODE -eq 0) { $node = $sharedNode }
    } catch {}
}
if (!$node) {
    $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
}

function Clear-StaleCharacterLock {
    $database = if ($env:CHARACTERS_DB_PATH) {
        if ([IO.Path]::IsPathRooted($env:CHARACTERS_DB_PATH)) { $env:CHARACTERS_DB_PATH } else { Join-Path $app $env:CHARACTERS_DB_PATH }
    } else { Join-Path $app 'data\characters.db' }
    $lockFile = [IO.Path]::GetFullPath($database) + '.lock'
    if (!(Test-Path -LiteralPath $lockFile)) { return }
    $owner = Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json
    if (!$owner.pid -or [int]$owner.pid -le 0 -or !$owner.token) { throw "角色库锁记录无效，请检查：$lockFile" }
    if (Get-Process -Id ([int]$owner.pid) -ErrorAction SilentlyContinue) { return }
    Remove-Item -LiteralPath $lockFile
    Add-Content -LiteralPath $launcherLog -Value 'Removed a stale character lock after verifying its owner exited.'
}

function Test-Health([string]$baseUrl) {
    try {
        $response = Invoke-RestMethod -Uri "$baseUrl/api/health" -TimeoutSec 2
        return $response.status -eq 'ok'
    } catch {
        return $false
    }
}

function Test-Page {
    try {
        $response = Invoke-WebRequest -Uri $web -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200 -and $response.Content -match '<title>[^<]*\bv4</title>'
    } catch {
        return $false
    }
}

function Start-LocalService([string]$name, [int]$port, [scriptblock]$probe, [string[]]$arguments) {
    if (& $probe) {
        Add-Content -LiteralPath $launcherLog -Value "Reusing D&D $name on port $port."
        return
    }
    $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    if ($listeners.Port -contains $port) { throw "端口 $port 已被占用，无法启动 D&D $name。" }
    if ($name -eq 'api') { Clear-StaleCharacterLock }

    $log = Join-Path $v4 "launcher-$name.log"
    $errorLog = Join-Path $v4 "launcher-$name-error.log"
    $options = @{
        FilePath = $node
        ArgumentList = $arguments
        WorkingDirectory = $app
        WindowStyle = 'Hidden'
        RedirectStandardOutput = $log
        RedirectStandardError = $errorLog
        PassThru = $true
    }
    Add-Content -LiteralPath $launcherLog -Value "Starting D&D $name on port $port."
    $process = Start-Process @options
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    do {
        if ($process.HasExited) { break }
        if (& $probe) { return }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline)

    $errText = if (Test-Path -LiteralPath $errorLog) { Get-Content -LiteralPath $errorLog -Raw -ErrorAction SilentlyContinue } else { '' }
    throw "D&D $name 启动失败。日志：$errorLog`n$errText"
}

function Build-V4 {
    Add-Content -LiteralPath $launcherLog -Value 'Building v4 production bundle into v4-app/dist...'
    $buildLog = Join-Path $v4 'launcher-build.log'
    $buildErr = Join-Path $v4 'launcher-build-error.log'
    $buildProc = Start-Process -FilePath $node `
        -ArgumentList @('./node_modules/vite/bin/vite.js', 'build', '--configLoader', 'native', '--config', '../v4-app/vite.config.mjs') `
        -WorkingDirectory $app `
        -WindowStyle Hidden `
        -RedirectStandardOutput $buildLog `
        -RedirectStandardError $buildErr `
        -Wait -PassThru
    if ($buildProc.ExitCode -ne 0 -or !(Test-Path -LiteralPath $distIndex)) {
        $out = if (Test-Path -LiteralPath $buildLog) { Get-Content -LiteralPath $buildLog -Raw -ErrorAction SilentlyContinue } else { '' }
        $err = if (Test-Path -LiteralPath $buildErr) { Get-Content -LiteralPath $buildErr -Raw -ErrorAction SilentlyContinue } else { '' }
        throw "v4 构建失败 (exit $($buildProc.ExitCode))。`nSTDOUT:`n$out`nSTDERR:`n$err"
    }
    Add-Content -LiteralPath $launcherLog -Value 'v4 build succeeded.'
}

# Both versions use this mutex because they share the character API.
$mutex = [System.Threading.Mutex]::new($false, 'Local\Dnd5eCharacterLauncher')
$locked = $false
try {
    try {
        $locked = $mutex.WaitOne(0)
    } catch [System.Threading.AbandonedMutexException] {
        $locked = $true
    }
    if (!$locked) { return }

    Set-Content -LiteralPath $launcherLog -Value "D&D v4 launcher $(Get-Date -Format o)" -Encoding UTF8
    $distIndex = Join-Path $v4 'dist\index.html'
    if ($Rebuild -or !(Test-Path -LiteralPath $distIndex)) { Build-V4 }

    $env:PORT = '3001'
    $env:VITE_API_TARGET = $api
    Start-LocalService 'api' 3001 { Test-Health $api } @('--import', './tests/node-user-shim.mjs', '--import', 'tsx', 'server/index.ts')
    Start-LocalService 'web-v4' 5174 { Test-Page } @('./node_modules/vite/bin/vite.js', 'preview', '--configLoader', 'native', '--config', '../v4-app/vite.config.mjs', '--host', '127.0.0.1', '--port', '5174', '--strictPort')
    if (!(Test-Health $web)) { throw 'v4 网页已启动，但无法连接角色 API。' }

    Write-Host "D&D 5e V4: $web/"
    if (!$NoOpen) {
        Start-Process -FilePath "$web/"
        Add-Content -LiteralPath $launcherLog -Value "Opened $web/."
    }
} catch {
    Add-Content -LiteralPath $launcherLog -Value ($_ | Out-String) -ErrorAction SilentlyContinue
    if ($NoOpen) { throw }
    Add-Type -AssemblyName System.Windows.Forms
    $message = "$($_.Exception.Message)`r`n`r`n启动日志：$launcherLog"
    $null = [System.Windows.Forms.MessageBox]::Show($message, 'D&D 角色卡 V4 启动失败', 'OK', 'Error')
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}

if ($KeepAlive) {
    while ($true) {
        Start-Sleep -Seconds 5
    }
}
