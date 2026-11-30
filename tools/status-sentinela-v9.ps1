$Root = 'C:\libidojan2026'
Set-Location $Root

Write-Host ''
Write-Host '=== STATUS DO SENTINELA v9 ===' -ForegroundColor Cyan

$procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
           Where-Object { $_.CommandLine -match 'sentinela-v9\.mjs' })

if ($procs.Count -gt 0) {
  Write-Host ('  [ONLINE] Robo rodando em segundo plano (PID: ' + ($procs.ProcessId -join ', ') + ')') -ForegroundColor Green
} else {
  Write-Host '  [PARADO] Robo nao esta rodando no momento.' -ForegroundColor Yellow
}

$tarefa = Get-ScheduledTask -TaskName 'Libido-Sentinela-v9' -ErrorAction SilentlyContinue
$atalhoStartup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Libido-Sentinela-v9.lnk'

if ($tarefa -and $tarefa.State -ne 'Disabled') {
  Write-Host '  [AUTO]   Inicializacao automatica ativa (Tarefa Agendada).' -ForegroundColor Green
} elseif (Test-Path $atalhoStartup) {
  Write-Host '  [AUTO]   Inicializacao automatica ativa (Pasta Inicializar).' -ForegroundColor Green
} else {
  Write-Host '  [AUTO]   Inicializacao automatica desativada.' -ForegroundColor Yellow
}

Write-Host ''
Write-Host '=== MELHORIAS AGUARDANDO APROVACAO ===' -ForegroundColor Cyan
$pendentes = git log main..bot/sentinela-v9 --oneline 2>$null
if ($pendentes) {
  $pendentes | ForEach-Object { Write-Host ('  - ' + $_) -ForegroundColor White }
} else {
  Write-Host '  Nenhuma correcao pendente na branch bot/sentinela-v9.' -ForegroundColor DarkGray
}

$md = Join-Path $Root 'RELATORIO_SENTINELA_V9.md'
if (Test-Path $md) {
  Write-Host ''
  Write-Host '=== ULTIMO RELATORIO ===' -ForegroundColor Cyan
  Get-Content $md -TotalCount 25 | ForEach-Object { Write-Host ('  ' + $_) -ForegroundColor Gray }
}