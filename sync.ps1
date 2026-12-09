# Copies the layout and mods between this repo and a Herdr app home, with Copy-Item.
#
#   .\sync.ps1            # Herdr -> repo (after editing the mods in place)
#   .\sync.ps1 -Install   # repo -> Herdr (install on a new machine)
#
# The Herdr home is $env:HERDR_APP_HOME, else ~\.config\herdr-app. Files Herdr writes
# itself (gpui-kit.d.ts, jsconfig.json, *.error) are skipped. Nothing is deleted on
# the other side. Works in Windows PowerShell 5.1 and PowerShell 7. On Linux, macOS
# or WSL, use sync.sh.

param([switch]$Install)
$ErrorActionPreference = 'Stop'

$items = 'layouts/main-claude.json', 'mods/claude-account', 'mods/tab-plus', 'mods/footer-claude', 'mods/editors'
$skip = 'gpui-kit.d.ts', 'jsconfig.json'

$app = if ($env:HERDR_APP_HOME) { $env:HERDR_APP_HOME } else { Join-Path $HOME '.config\herdr-app' }
$repo = $PSScriptRoot
if ($Install) { $from = $repo; $to = $app } else { $from = $app; $to = $repo }

$n = 0
foreach ($item in $items) {
  $src = Join-Path $from $item
  if (-not (Test-Path -LiteralPath $src)) { throw "Missing $src" }
  $root = (Resolve-Path -LiteralPath $from).Path.TrimEnd('\', '/')
  $files = if ((Get-Item -LiteralPath $src).PSIsContainer) { Get-ChildItem -LiteralPath $src -Recurse -File } else { Get-Item -LiteralPath $src }
  foreach ($f in $files) {
    if ($skip -contains $f.Name -or $f.Name -like '*.error') { continue }
    $dst = Join-Path $to $f.FullName.Substring($root.Length).TrimStart('\', '/')
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dst) | Out-Null
    Copy-Item -LiteralPath $f.FullName -Destination $dst -Force
    $n++
  }
}

Write-Host "Copied $n files with Copy-Item from $from to $to"
if ($Install) { Write-Host 'Now run: herdr-app do layout.switch --name main-claude' }
