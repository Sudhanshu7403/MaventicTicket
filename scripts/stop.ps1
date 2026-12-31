# Stops only the processes that belong to this project.
$root = Split-Path $PSScriptRoot
Get-CimInstance Win32_Process |
    Where-Object { $_.Name -in 'python.exe', 'node.exe' -and $_.CommandLine -and
        $_.CommandLine.IndexOf($root, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and
        $_.CommandLine -match 'uvicorn app\.main|vite\.js' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
& 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe' -D "$root\backend\.pgdata" -m fast -w stop
