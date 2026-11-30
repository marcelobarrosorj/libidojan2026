$ErrorActionPreference = 'SilentlyContinue'
$Root = 'C:\libidojan2026'
Set-Location $Root

$jaRodando = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
               Where-Object { $_.CommandLine -match 'sentinela-v9\.mjs' })

if ($jaRodando.Count -gt 0) { exit 0 }

$logFile = Join-Path $Root 'RELATORIO_SENTINELA_V9.log'
if ((Test-Path $logFile) -and ((Get-Item $logFile).Length -gt 2MB)) {
  $ultimas = Get-Content $logFile -Tail 2000
  [System.IO.File]::WriteAllLines($logFile, $ultimas, (New-Object System.Text.UTF8Encoding($false)))
}

Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' -ArgumentList 'tools\sentinela-v9.mjs' -WorkingDirectory $Root -WindowStyle Hidden