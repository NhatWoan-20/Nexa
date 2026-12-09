# Nexa - Build and Launch Script (PowerShell)
# MySQL 8.4 LTS + Redis 8.10 Edition

Write-Host "================================================================" -ForegroundColor Cyan
Write-Host "  Nexa - All-in-One Social Network (MySQL 8.4 LTS + Redis 8.10)" -ForegroundColor Cyan
Write-Host "  Starting Redis 8.10, MySQL 8.4 LTS, Backend API and Desktop Host" -ForegroundColor Cyan
Write-Host "================================================================" -ForegroundColor Cyan
Write-Host ""

$PROJ = $PSScriptRoot
$RUNTIME = "$env:LOCALAPPDATA\NexaRuntime"

# 1. Start Redis 8.10 Server (127.0.0.1:6379) if not running
$redisProcess = Get-Process -Name "redis-server" -ErrorAction SilentlyContinue
if (-not $redisProcess) {
    $redisExe = "$RUNTIME\redis\redis-server.exe"
    if (Test-Path $redisExe) {
        Write-Host "Starting Redis 8.10 Server on 127.0.0.1:6379..." -ForegroundColor Yellow
        Start-Process -FilePath $redisExe -ArgumentList "redis.conf" -WorkingDirectory "$RUNTIME\redis" -WindowStyle Hidden
    }
} else {
    Write-Host "Redis already running (PID: $($redisProcess.Id))" -ForegroundColor Green
}

# 2. Start MySQL 8.4 LTS Server (127.0.0.1:3306) if not running
$mysqlProcess = Get-Process -Name "mysqld" -ErrorAction SilentlyContinue
if (-not $mysqlProcess) {
    $mysqlExe = "$RUNTIME\mysql\bin\mysqld.exe"
    if (Test-Path $mysqlExe) {
        Write-Host "Starting MySQL 8.4 LTS Server on 127.0.0.1:3306..." -ForegroundColor Yellow
        Start-Process -FilePath $mysqlExe -ArgumentList "--defaults-file=$RUNTIME\mysql\my.ini" -WorkingDirectory "$RUNTIME\mysql" -WindowStyle Hidden
    }
} else {
    Write-Host "MySQL already running (PID: $($mysqlProcess.Id))" -ForegroundColor Green
}

# 3. Stop old Nexa API Server process if running on port 5179
Write-Host "Checking for processes on port 5179..." -ForegroundColor Yellow
$netstatOutput = netstat -ano | Select-String ":5179"
if ($netstatOutput) {
    foreach ($line in $netstatOutput) {
        if ($line -match '\s+(\d+)\s*$') {
            $processId = $Matches[1]
            if ($processId -ne "0") {
                Write-Host "Stopping process on port 5179 (PID: $processId)..." -ForegroundColor Yellow
                Stop-Process -Id $processId -Force -ErrorAction SilentlyContinue
            }
        }
    }
    Start-Sleep -Seconds 2
}

# 4. Start fresh Nexa MySQL + Redis API Server (127.0.0.1:5179)
$apiServerJs = "$PROJ\Server\api-server.js"
if (Test-Path $apiServerJs) {
    Write-Host "Starting Nexa MySQL + Redis API Server on 127.0.0.1:5179..." -ForegroundColor Yellow
    Start-Process -FilePath "node" -ArgumentList $apiServerJs -WorkingDirectory "$PROJ\Server" -WindowStyle Hidden
    Start-Sleep -Seconds 2
}

# 5. Stop old Nexa.exe if running
$nexaProcess = Get-Process -Name "Nexa" -ErrorAction SilentlyContinue
if ($nexaProcess) {
    Write-Host "Stopping old Nexa.exe..." -ForegroundColor Yellow
    Stop-Process -Name "Nexa" -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 1
}

# 6. Clean and prepare build directory
$buildDir = "$PROJ\bin\Debug"
if (Test-Path "$buildDir\Nexa.exe") {
    Remove-Item "$buildDir\Nexa.exe" -Force -ErrorAction SilentlyContinue
}
if (-not (Test-Path $buildDir)) {
    New-Item -ItemType Directory -Path $buildDir -Force | Out-Null
}

# 7. Copy WebApp to build directory
Write-Host "Copying WebApp files..." -ForegroundColor Yellow
Copy-Item -Path "$PROJ\WebApp\*" -Destination "$buildDir\WebApp\" -Recurse -Force -ErrorAction SilentlyContinue

# 8. Copy icon to build directory
if (Test-Path "$PROJ\nexa.ico") {
    Copy-Item -Path "$PROJ\nexa.ico" -Destination "$buildDir\nexa.ico" -Force
}

# 9. Compile Nexa Host Server with logo icon
Write-Host "Compiling Nexa Host Server with logo icon..." -ForegroundColor Yellow
$csc = "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
}

$compileArgs = @(
    "/nologo",
    "/target:winexe",
    "/win32icon:$PROJ\nexa.ico",
    "/out:$buildDir\Nexa.exe",
    "/r:System.dll",
    "/r:System.Core.dll",
    "/r:System.Drawing.dll",
    "/r:System.Net.dll",
    "/r:System.Windows.Forms.dll",
    "$PROJ\Program.cs",
    "$PROJ\Host\EmbeddedWebServer.cs",
    "$PROJ\Host\HostLauncherForm.cs",
    "$PROJ\Properties\AssemblyInfo.cs"
)

& $csc $compileArgs

# 10. Launch Nexa or fallback to Python
if (Test-Path "$buildDir\Nexa.exe") {
    Write-Host "Launching Nexa..." -ForegroundColor Green
    Start-Process -FilePath "$buildDir\Nexa.exe"
    Write-Host ""
    Write-Host "Nexa launched successfully!" -ForegroundColor Green
    Write-Host "  API Server: http://127.0.0.1:5179" -ForegroundColor Cyan
    Write-Host "  Check the Windows taskbar for the Nexa icon" -ForegroundColor Cyan
} else {
    Write-Host "Compilation failed. Launching via Python HTTP Server fallback..." -ForegroundColor Red
    Start-Process "http://127.0.0.1:5173"
    Set-Location "$PROJ\WebApp"
    python -m http.server 5173
}
