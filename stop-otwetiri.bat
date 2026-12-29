@echo off
setlocal

echo Checking ports 3002 and 4002...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ports = @(3002,4002); $connections = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort } | Sort-Object OwningProcess -Unique); if ($connections.Count -eq 0) { Write-Host 'No process is listening on ports 3002 or 4002.'; exit 0 }; $processIds = @($connections.OwningProcess | Sort-Object -Unique); foreach ($processId in $processIds) { $process = Get-Process -Id $processId -ErrorAction SilentlyContinue; Write-Host ('PID {0} - {1}' -f $processId, $(if ($process) { $process.ProcessName } else { 'unknown' })) }; $confirmation = Read-Host 'Stop these processes? (Y/N)'; if ($confirmation -notmatch '^[Yy]$') { Write-Host 'No processes were stopped.'; exit 2 }; $failed = $false; foreach ($processId in $processIds) { try { Stop-Process -Id $processId -Force -ErrorAction Stop; Write-Host ('Stopped PID {0}' -f $processId) } catch { Write-Warning ('Could not stop PID {0}: {1}' -f $processId, $_.Exception.Message); $failed = $true } }; if ($failed) { exit 1 }"

if errorlevel 2 (
  echo Cancelled.
  pause
  exit /b 0
)

if errorlevel 1 (
  echo One or more processes could not be stopped. Try running this file as Administrator.
  pause
  exit /b 1
)

echo Port cleanup complete. You can run start-otwetiri.bat now.
pause
endlocal
