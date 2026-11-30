$ErrorActionPreference = 'SilentlyContinue'

$procs = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
           Where-Object { $_.CommandLine -match 'sentinela-v9' })

if ($procs.Count -eq 0) {
  Write-Host '[!] Nenhum processo do Sentinela v9 estava rodando.' -ForegroundColor Yellow
} else {
  foreach ($p in $procs) {
    Stop-Process -Id $p.ProcessId -Force
    Write-Host ('[ok] Processo encerrado (PID ' + $p.ProcessId + ').') -ForegroundColor Green
  }
}

$tarefa = Get-ScheduledTask -TaskName 'Libido-Sentinela-v9' -ErrorAction SilentlyContinue
if ($tarefa) {
  Unregister-ScheduledTask -TaskName 'Libido-Sentinela-v9' -Confirm:$false
  Write-Host '[ok] Tarefa agendada removida.' -ForegroundColor Green
}

$atalhoStartup = Join-Path ([Environment]::GetFolderPath('Startup')) 'Libido-Sentinela-v9.lnk'
if (Test-Path $atalhoStartup) {
  Remove-Item $atalhoStartup -Force
  Write-Host '[ok] Atalho da pasta Inicializar removido.' -ForegroundColor Green
}