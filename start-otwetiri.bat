@echo off
setlocal

set "ROOT=%~dp0"
set "WEB_PORT=3002"
set "API_PORT=4002"

for /f "delims=" %%I in ('powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference = 'SilentlyContinue'; Get-NetIPAddress -AddressFamily IPv4 ^| Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -in @('Dhcp', 'Manual') } ^| Select-Object -ExpandProperty IPAddress -First 1"') do set "HOST_IP=%%I"
if not defined HOST_IP set "HOST_IP=localhost"

set "API_URL=http://%HOST_IP%:%API_PORT%/api/v1"
set "WEB_ORIGIN=http://localhost:%WEB_PORT%,http://%HOST_IP%:%WEB_PORT%"

if not exist "%ROOT%apps\api\.env" (
  echo Missing apps\api\.env
  echo Copy apps\api\.env.example to apps\api\.env and set DATABASE_URL and JWT_SECRET first.
  pause
  exit /b 1
)

if not exist "%ROOT%node_modules" (
  echo Dependencies are not installed.
  echo Run npm install from this folder first.
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports = @(3002,4002); if (Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort }) { exit 1 }"
if errorlevel 1 (
  echo Port 3002 or 4002 is already in use. Change WEB_PORT or API_PORT in this file and try again.
  pause
  exit /b 1
)

start "Otwetiri API - %API_PORT%" /D "%ROOT%apps\api" cmd /k "set API_PORT=%API_PORT%&& set WEB_ORIGIN=%WEB_ORIGIN%&& npm run dev"
start "Otwetiri Web - %WEB_PORT%" /D "%ROOT%apps\web" cmd /k "set PORT=%WEB_PORT%&& set NEXT_PUBLIC_API_URL=%API_URL%&& npm run dev"

echo API: http://localhost:%API_PORT%/api/v1
echo LAN API: http://%HOST_IP%:%API_PORT%/api/v1
echo Web: http://localhost:%WEB_PORT%
echo LAN Web: http://%HOST_IP%:%WEB_PORT%
echo Swagger: http://localhost:%API_PORT%/api/docs
echo LAN Swagger: http://%HOST_IP%:%API_PORT%/api/docs
endlocal
