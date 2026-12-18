# Builds a clean Chrome Web Store upload zip from the extension/ folder.
# The zip contains ONLY the runtime files, with manifest.json at the zip root.
# Output: dist/chrome/timetrack-v<version>.zip, and the same zip in dist/edge/ (Edge Add-ons takes it as it is)
# Usage:  pwsh scripts/build.ps1

$ErrorActionPreference = 'Stop'
# scripts/build.ps1  ->  project root is one level up
$root = Split-Path -Parent $PSScriptRoot
$extDir = Join-Path $root 'extension'

$manifest = Get-Content (Join-Path $extDir 'manifest.json') -Raw | ConvertFrom-Json
$version = $manifest.version
$name = "timetrack-v$version.zip"
$chromeDir = Join-Path $root 'dist/chrome'
$edgeDir = Join-Path $root 'dist/edge'
New-Item -ItemType Directory -Force -Path $chromeDir, $edgeDir | Out-Null
$zipPath = Join-Path $chromeDir $name

if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

# Zip the CONTENTS of extension/ (its children land at the zip root, as required).
$items = Get-ChildItem -Path $extDir | Select-Object -ExpandProperty FullName
Compress-Archive -Path $items -DestinationPath $zipPath -CompressionLevel Optimal
Copy-Item -Path $zipPath -Destination (Join-Path $edgeDir $name) -Force

$sizeKb = [math]::Round((Get-Item $zipPath).Length / 1KB, 1)
Write-Host "Created dist/chrome/$name and dist/edge/$name ($sizeKb KB) for version $version"

# Tidy up: zips of earlier versions move to archive/<version>/<browser>/ (git-ignored; the official copy of
# every release is attached to its GitHub Release). Never overwrites a file.
foreach ($browser in 'chrome', 'edge') {
  $dir = Join-Path $root "dist/$browser"
  $older = Get-ChildItem -Path $dir -Filter 'timetrack-v*.zip' | Where-Object { $_.Name -ne $name }
  foreach ($old in $older) {
    $oldVersion = if ($old.Name -match '^timetrack-v([\d.]+)') { $Matches[1].TrimEnd('.') } else { 'unknown' }
    $archiveDir = Join-Path $root "archive/$oldVersion/$browser"
    New-Item -ItemType Directory -Force -Path $archiveDir | Out-Null
    if (Test-Path (Join-Path $archiveDir $old.Name)) {
      Write-Warning "archive/$oldVersion/$browser/ already has $($old.Name); left it in dist/$browser/"
    } else {
      Move-Item -Path $old.FullName -Destination $archiveDir
      Write-Host "Archived $($old.Name) -> archive/$oldVersion/$browser/"
    }
  }
}
