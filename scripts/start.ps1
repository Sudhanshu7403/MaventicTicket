# Runs the database, backend and frontend hidden in the background. Output goes to the logs folder.
$root = Split-Path $PSScriptRoot
$logs = Join-Path $root 'logs'
$data = Join-Path $root 'backend\.pgdata'
$pg = 'C:\Program Files\PostgreSQL\17\bin'
New-Item -ItemType Directory -Force $logs | Out-Null

function Test-Url($url, $expected) {
    (curl.exe -s -m 3 -o NUL -w '%{http_code}' $url) -eq $expected
}
function Start-Hidden($name, $folder, $command) {
    $log = Join-Path $logs "$name.log"
    Start-Process cmd.exe "/c `"$command > `"$log`" 2>&1`"" -WorkingDirectory $folder -WindowStyle Hidden
}
function Wait-For($name, $test) {
    Write-Host "Starting $name..." -NoNewline
    foreach ($i in 1..60) {
        if (& $test) { Write-Host ' ready'; return }
        Start-Sleep 1
    }
    Write-Host " failed. The reason is at the end of $logs\$name.log" -ForegroundColor Red
    Read-Host 'Press Enter to close'
    exit 1
}

$dbReady = { & "$pg\pg_isready.exe" -h 127.0.0.1 -p 5433 -q; $LASTEXITCODE -eq 0 }
$apiReady = { Test-Url 'http://127.0.0.1:8000/api/auth/me' '401' }
$webReady = { Test-Url 'http://localhost:5173/' '200' }

if (-not (& $dbReady)) { Start-Hidden 'database' $root "`"$pg\postgres.exe`" -D `"$data`"" }
Wait-For 'database' $dbReady
if (-not (& $apiReady)) {
    Start-Hidden 'backend' "$root\backend" "`"$root\backend\.venv\Scripts\python.exe`" -m uvicorn app.main:app"
}
if (-not (& $webReady)) {
    Start-Hidden 'frontend' "$root\frontend" "node `"$root\frontend\node_modules\vite\bin\vite.js`" --strictPort"
}
Wait-For 'backend' $apiReady
Wait-For 'frontend' $webReady
Start-Process 'http://localhost:5173'
