# Установка AutoFlash для текущего пользователя: копирует собранное приложение и создаёт ярлыки.
#   powershell -ExecutionPolicy Bypass -File desktop\install.ps1
$ErrorActionPreference = "Stop"

$source = Join-Path $PSScriptRoot "out\AutoFlash-win32-x64"
if (-not (Test-Path (Join-Path $source 'resources/app.asar'))) { throw "Build is incomplete (no resources). Run: npm run desktop:build" }
if (-not (Test-Path (Join-Path $source "AutoFlash.exe"))) {
  throw "Сначала соберите приложение: npm run desktop:build"
}

$target = Join-Path $env:LOCALAPPDATA "Programs\AutoFlash"
Get-Process AutoFlash -ErrorAction SilentlyContinue | Stop-Process -Force
# The background adb.exe (started by the app) keeps files locked: stop only the one from the install folder.
Get-Process adb -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($target) } | Stop-Process -Force
Start-Sleep -Milliseconds 800
if (Test-Path $target) { Remove-Item $target -Recurse -Force }
New-Item -ItemType Directory -Force -Path $target | Out-Null
Copy-Item (Join-Path $source "*") $target -Recurse -Force
# Verify that everything was copied, otherwise the app will not start.
$srcCount = (Get-ChildItem $source -Recurse -File | Measure-Object).Count
$dstCount = (Get-ChildItem $target -Recurse -File | Measure-Object).Count
if ($srcCount -ne $dstCount -or -not (Test-Path (Join-Path $target 'resources'))) {
  throw ('Install incomplete: copied ' + $dstCount + ' of ' + $srcCount + ' files. Close AutoFlash and retry.')
}
# Снимаем пометку «файл из интернета», чтобы Windows не блокировал запуск скопированных файлов.
Get-ChildItem $target -Recurse -File | Unblock-File -ErrorAction SilentlyContinue

$exe = Join-Path $target "AutoFlash.exe"
$shell = New-Object -ComObject WScript.Shell

function New-Shortcut($path) {
  $lnk = $shell.CreateShortcut($path)
  $lnk.TargetPath = $exe
  $lnk.WorkingDirectory = $target
  $lnk.IconLocation = "$exe,0"
  $lnk.Description = "AutoFlash: диагностика и прошивки автомобилей"
  $lnk.Save()
}

$desktop = [Environment]::GetFolderPath("Desktop")
New-Shortcut (Join-Path $desktop "AutoFlash.lnk")
$startMenu = Join-Path ([Environment]::GetFolderPath("Programs")) "AutoFlash.lnk"
New-Shortcut $startMenu

Write-Host "Установлено: $target"
Write-Host "Ярлык на рабочем столе: $(Join-Path $desktop 'AutoFlash.lnk')"
