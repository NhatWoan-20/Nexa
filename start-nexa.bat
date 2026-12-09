@echo off
title Nexa - Build and Launch (MySQL 8.4 LTS + Redis 8.10 Edition)
echo ================================================================
echo   Nexa - All-in-One Social Network (MySQL 8.4 LTS + Redis 8.10)
echo   Starting Redis 8.10, MySQL 8.4 LTS, Backend API and Desktop Host
echo ================================================================

set "PROJ=%~dp0"
if "%PROJ:~-1%"=="\" set "PROJ=%PROJ:~0,-1%"
set "RUNTIME=%LOCALAPPDATA%\NexaRuntime"

:: 1. Start Redis 8.10 Server (127.0.0.1:6379) if not running
tasklist /FI "IMAGENAME eq redis-server.exe" 2>NUL | find /I /N "redis-server.exe">NUL
if "%ERRORLEVEL%" NEQ "0" (
  if exist "%RUNTIME%\redis\redis-server.exe" (
    echo Starting Redis 8.10 Server on 127.0.0.1:6379...
    start "" /B /D "%RUNTIME%\redis" "%RUNTIME%\redis\redis-server.exe" redis.conf
  )
)

:: 2. Start MySQL 8.4 LTS Server (127.0.0.1:3306) if not running
tasklist /FI "IMAGENAME eq mysqld.exe" 2>NUL | find /I /N "mysqld.exe">NUL
if "%ERRORLEVEL%" NEQ "0" (
  if exist "%RUNTIME%\mysql\bin\mysqld.exe" (
    echo Starting MySQL 8.4 LTS Server on 127.0.0.1:3306...
    start "" /B /D "%RUNTIME%\mysql" "%RUNTIME%\mysql\bin\mysqld.exe" --defaults-file="%RUNTIME%\mysql\my.ini"
  )
)

:: 3. Stop old Nexa API Server process if running on port 5179
for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":5179"') do (
  echo Stopping process on port 5179 (PID %%a)...
  taskkill /F /PID %%a >NUL 2>NUL
)
timeout /t 2 /nobreak >NUL

:: 4. Start fresh Nexa MySQL + Redis API Server (127.0.0.1:5179)
if exist "%PROJ%\Server\api-server.js" (
  echo Starting Nexa MySQL + Redis API Server on 127.0.0.1:5179...
  start "" /B node "%PROJ%\Server\api-server.js"
  timeout /t 2 /nobreak >NUL
)

:: 5. Stop old Nexa.exe if running
taskkill /f /im Nexa.exe >nul 2>nul
timeout /t 1 /nobreak >NUL

if exist "%PROJ%\bin\Debug\Nexa.exe" del /f /q "%PROJ%\bin\Debug\Nexa.exe" 2>nul
if not exist "%PROJ%\bin\Debug" mkdir "%PROJ%\bin\Debug"

xcopy /s /e /y /q "%PROJ%\WebApp\*" "%PROJ%\bin\Debug\WebApp\" >nul 2>nul

if exist "%PROJ%\nexa.ico" copy /y "%PROJ%\nexa.ico" "%PROJ%\bin\Debug\nexa.ico" >nul 2>nul

echo Compiling Nexa Host Server with logo icon...
powershell.exe -ExecutionPolicy Bypass -Command "& 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe' /nologo /target:winexe /win32icon:'%PROJ%\nexa.ico' /out:'%PROJ%\bin\Debug\Nexa.exe' /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Net.dll /r:System.Windows.Forms.dll '%PROJ%\Program.cs' '%PROJ%\Host\EmbeddedWebServer.cs' '%PROJ%\Host\HostLauncherForm.cs' '%PROJ%\Properties\AssemblyInfo.cs'"

if exist "%PROJ%\bin\Debug\Nexa.exe" goto :launch_nexa

echo Launching via Python HTTP Server fallback...
start "" "http://127.0.0.1:5173"
python -m http.server 5173 --directory "%PROJ%\WebApp"
goto :eof

:launch_nexa
echo Launching Nexa...
start "" "%PROJ%\bin\Debug\Nexa.exe"
exit /b 0
