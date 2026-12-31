<#
  Lance Ecolerr en mode auto-test (--smoke-test) et vérifie le résultat.
  Utilisé par GitHub Actions sur l'application réellement empaquetée.

  -Exe        chemin de l'exécutable à tester
  -Name       étiquette du test (nom du fichier de résultat)
  -IsolateData  utilise un dossier de données temporaire (sinon : %APPDATA%\Ecolerr réel)
#>
param(
  [Parameter(Mandatory = $true)][string]$Exe,
  [Parameter(Mandatory = $true)][string]$Name,
  [switch]$IsolateData
)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path $Exe)) { throw "Exécutable introuvable : $Exe" }

$tmp = if ($env:RUNNER_TEMP) { $env:RUNNER_TEMP } else { $env:TEMP }
$out = Join-Path $tmp "smoke-$Name.json"
Remove-Item $out -ErrorAction SilentlyContinue
$env:ECOLERR_SMOKE_OUT = $out
$env:ECOLERR_QUIET = '1'
if ($IsolateData) { $env:ECOLERR_USER_DATA = Join-Path $tmp "data-$Name" } else { Remove-Item Env:\ECOLERR_USER_DATA -ErrorAction SilentlyContinue }

Write-Host "==> Auto-test '$Name' : $Exe"
$p = Start-Process -FilePath $Exe -ArgumentList '--smoke-test' -PassThru
if (-not $p.WaitForExit(180000)) {
  try { $p.Kill() } catch {}
  throw "Délai dépassé (180 s) pour l'auto-test '$Name'."
}
if (-not (Test-Path $out)) { throw "Aucun résultat produit par '$Name' (code de sortie $($p.ExitCode))." }

$raw = Get-Content $out -Raw
Write-Host $raw
$r = $raw | ConvertFrom-Json
if (-not $r.ok) { throw "Auto-test '$Name' en échec." }
Write-Host "==> '$Name' : OK ($($r.checks.Count) vérifications, version $($r.version))"
Copy-Item $out (Join-Path (Get-Location) "smoke-$Name.json") -Force
