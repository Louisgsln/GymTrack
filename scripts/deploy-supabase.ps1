param(
  [string]$ProjectRef = 'ehmoruaqjkyizelrkgzf',
  [switch]$SkipDbPush,
  [switch]$SkipFunctions
)

$ErrorActionPreference = 'Stop'

Write-Host "==> 1/4 Vérification de la session Supabase CLI..." -ForegroundColor Cyan
npx --yes supabase@3 projects list | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "Connexion requise : exécution de 'npx supabase@3 login'..." -ForegroundColor Yellow
  npx --yes supabase@3 login
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "==> 2/4 Liaison au projet $ProjectRef..." -ForegroundColor Cyan
npx --yes supabase@3 link --project-ref $ProjectRef
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

if (-not $SkipDbPush) {
  Write-Host "==> 3/4 Application des 25 migrations SQL (tables + RLS InitPlan + index FK + 6 buckets Storage privés)..." -ForegroundColor Cyan
  npx --yes supabase@3 db push --remote
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if (-not $SkipFunctions) {
  Write-Host "==> 4/4 Déploiement des 5 Edge Functions..." -ForegroundColor Cyan
  foreach ($fn in @('usda-proxy', 'recipe-import', 'smart-logging', 'account-delete')) {
    Write-Host "  - Déploiement de $fn..."
    npx --yes supabase@3 functions deploy $fn
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  }
  Write-Host "  - Déploiement de billing-webhook (--no-verify-jwt)..."
  npx --yes supabase@3 functions deploy billing-webhook --no-verify-jwt
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "==> Smoke tests post-déploiement..." -ForegroundColor Cyan
$base = "https://$ProjectRef.supabase.co"
foreach ($check in @(
  @{ Path = '/functions/v1/usda-proxy?q=chicken'; Expected = 401; Method = 'GET' },
  @{ Path = '/functions/v1/billing-webhook'; Expected = 401; Method = 'POST' }
)) {
  try {
    $res = Invoke-WebRequest -Uri ($base + $check.Path) -Method $check.Method -UseBasicParsing -TimeoutSec 10
    $code = $res.StatusCode
  } catch {
    $code = $_.Exception.Response.StatusCode.value__
  }
  Write-Host ("  {0} {1} -> HTTP {2} (attendu: {3})" -f $check.Method, $check.Path, $code, $check.Expected)
}

Write-Host "Déploiement Supabase terminé." -ForegroundColor Green
