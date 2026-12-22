<# :
@echo off
rem Copies your data from an installed FreeTube into this portable folder. The original data is only read.
rem To use another data folder, drag it onto this file.
title Import from FreeTube
set "HERE=%~dp0"
set "SELF=%~f0"
set "CUSTOM_SOURCE=%~1"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression (Get-Content -Raw -LiteralPath $env:SELF)"
set "RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %RESULT%
#>
$ErrorActionPreference = 'Stop'
$backup = $null
$partial = $null
try {
  $src = if ($env:CUSTOM_SOURCE) { $env:CUSTOM_SOURCE } else { Join-Path $env:APPDATA 'FreeTube' }
  $dst = Join-Path $env:HERE 'data'

  Write-Host ''
  Write-Host 'IMPORT FROM FREETUBE' -ForegroundColor Cyan
  Write-Host 'Copies your settings, subscriptions, playlists and history to this portable folder.'
  Write-Host ''
  Write-Host "  From: $src"
  Write-Host "  To:   $dst"
  Write-Host ''

  if (-not (Test-Path -LiteralPath (Join-Path $env:HERE 'FreeTube.exe'))) { throw 'FreeTube.exe is not in this folder. Put this file next to FreeTube.exe and run it again.' }
  if (-not (Test-Path -LiteralPath (Join-Path $src 'settings.db'))) { throw "No FreeTube data found in $src. If it is somewhere else, drag that folder onto this file." }
  if ([IO.Path]::GetFullPath($src).TrimEnd('\') -eq [IO.Path]::GetFullPath($dst)) { throw 'That folder is already the portable data folder.' }
  if (Get-Process FreeTube -ErrorAction SilentlyContinue) { throw 'FreeTube is still running. Close it, then run this file again.' }

  # Copy to a temporary name first, so that a failed copy never replaces existing data
  Write-Host '[1/2] Copying your data. This can take a few minutes...'
  $partial = Join-Path $env:HERE "data.partial-$PID"
  $log = robocopy $src $partial /E /XJD /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XD Cache 'Code Cache' GPUCache DawnCache DawnGraphiteCache DawnWebGPUCache Crashpad /XF lockfile
  if ($LASTEXITCODE -ge 8) { throw "Some files could not be copied (robocopy code $LASTEXITCODE).`n$($log -join "`n")" }

  Write-Host '[2/2] Turning on portable mode...'
  if (Test-Path -LiteralPath $dst) {
    $name = 'data.backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Rename-Item -LiteralPath $dst -NewName $name
    $backup = Join-Path $env:HERE $name
  }
  Rename-Item -LiteralPath $partial -NewName 'data'
  $partial = $null
  $marker = Join-Path $env:HERE 'portable.txt'
  if (-not (Test-Path -LiteralPath $marker)) { New-Item -ItemType File -Path $marker | Out-Null }

  $count = @(Get-ChildItem -LiteralPath $dst -Recurse -File -Force).Count
  Write-Host ''
  Write-Host "DONE. $count files copied." -ForegroundColor Green
  Write-Host 'Start FreeTube.exe from this folder. You do not need to run this file again.' -ForegroundColor Green
  if ($backup) {
    Write-Host ''
    Write-Host 'This folder already had data. It was replaced, and the old data was kept in:'
    Write-Host "  $backup"
  }
  exit 0
} catch {
  Write-Host ''
  Write-Host 'THE IMPORT DID NOT FINISH' -ForegroundColor Red
  Write-Host "$_" -ForegroundColor Red
  Write-Host 'The original data was not changed.'
  if ($partial -and (Test-Path -LiteralPath $partial)) { Remove-Item -LiteralPath $partial -Recurse -Force -ErrorAction SilentlyContinue }
  if ($backup) { Write-Host "The portable data from before is in $backup" }
  exit 1
}
