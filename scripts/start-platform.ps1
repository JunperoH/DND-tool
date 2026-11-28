param(
    [switch]$Legacy,
    [switch]$KeepAlive,
    [switch]$Rebuild,
    [switch]$NoOpen
)

if (!$Legacy) {
    & (Join-Path $PSScriptRoot 'start-platform-v4.ps1') -KeepAlive:$KeepAlive -Rebuild:$Rebuild -NoOpen:$NoOpen
    return
}

$ErrorActionPreference = 'Stop'
$app = Join-Path (Split-Path -Parent $PSScriptRoot) 'app'
$web = 'http://127.0.0.1:5173'
$api = 'http://127.0.0.1:3001'
$launcherLog = Join-Path $app 'launcher.log'
$sharedNode = 'E:\Claudework\.shared-tools\nodejs\22.12.0\node-v22.12.0-win-x64\node.exe'
$node = if (Test-Path -LiteralPath $sharedNode) { $sharedNode } else { (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source }
$nodeVersion = & $node -p 'process.versions.node'
if ([version]$nodeVersion -lt [version]'22.12.0' -or [version]$nodeVersion -ge [version]'25.0.0') {
    throw "需要 Node >= 22.12 且 < 25，当前是 $nodeVersion。"
}

# Called under the launcher's named mutex. Only a dead process's lock is removed;
# direct API starts never reclaim locks, so they cannot race another reclaimer.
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
        return $response.StatusCode -eq 200 -and $response.Content -like '*<title>D&D 5e *'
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

    $log = Join-Path $app "launcher-$name.log"
    $errorLog = Join-Path $app "launcher-$name-error.log"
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

    throw "D&D $name 启动失败。日志：$errorLog"
}

# Prevent simultaneous clicks from starting separate writers for characters.db.
$mutex = [System.Threading.Mutex]::new($false, 'Local\Dnd5eCharacterLauncher')
$locked = $false
try {
    try {
        $locked = $mutex.WaitOne(0)
    } catch [System.Threading.AbandonedMutexException] {
        $locked = $true
    }
    if (!$locked) { return }

    Set-Content -LiteralPath $launcherLog -Value "D&D launcher $(Get-Date -Format o)" -Encoding UTF8
    if (!(Test-Path -LiteralPath (Join-Path $app 'dist\index.html'))) {
        throw '主界面发布文件不存在。请先在 app 目录运行 npm run build。'
    }
    $env:PORT = '3001'
    $env:VITE_API_TARGET = $api
    Start-LocalService 'api' 3001 { Test-Health $api } @('--import', './tests/node-user-shim.mjs', '--import', 'tsx', 'server/index.ts')
    Start-LocalService 'web' 5173 { Test-Page } @('./node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '5173', '--strictPort')
    if (!(Test-Health $web)) { throw '网页已启动，但无法连接角色 API。' }

    if (!$NoOpen) {
        Start-Process -FilePath "$web/"
        Add-Content -LiteralPath $launcherLog -Value "Opened $web/."
    }
} catch {
    Add-Content -LiteralPath $launcherLog -Value ($_ | Out-String) -ErrorAction SilentlyContinue
    if ($NoOpen) { throw }
    Add-Type -AssemblyName System.Windows.Forms
    $message = "$($_.Exception.Message)`r`n`r`n启动日志：$launcherLog"
    $null = [System.Windows.Forms.MessageBox]::Show($message, 'D&D 角色卡启动失败', 'OK', 'Error')
    exit 1
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
