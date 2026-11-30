$Root = 'C:\libidojan2026'
Set-Location $Root

$branchBot = 'bot/sentinela-v9'
git show-ref --verify --quiet "refs/heads/$branchBot"
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Ainda nao ha melhorias pendentes na branch bot/sentinela-v9.' -ForegroundColor Yellow
  return
}

Write-Host '=== MELHORIAS PRONTAS FEITAS PELO SENTINELA v9 ===' -ForegroundColor Cyan
git log main..$branchBot --oneline
Write-Host ''
Write-Host 'Arquivos alterados:' -ForegroundColor Cyan
git diff --stat main..$branchBot
Write-Host ''

$resp = (Read-Host 'Deseja aprovar essas melhorias e publicar na Vercel agora? (S/N)').Trim().ToUpper()
if ($resp -ne 'S') {
  Write-Host 'Cancelado. Nada foi enviado para producao.' -ForegroundColor Yellow
  return
}

git checkout main
git merge $branchBot --no-edit
if ($LASTEXITCODE -ne 0) {
  git merge --abort
  Write-Host '[x] Conflito ao mesclar. Merge cancelado com seguranca.' -ForegroundColor Red
  return
}

npm run build
if ($LASTEXITCODE -ne 0) {
  Write-Host '[x] Build falhou apos merge. Nao enviado para producao.' -ForegroundColor Red
  return
}

git push origin main
if ($LASTEXITCODE -eq 0) {
  Write-Host '[ok] Melhorias aprovadas e enviadas para a Vercel!' -ForegroundColor Green
} else {
  Write-Host '[x] Erro no git push.' -ForegroundColor Red
}