# The check only changes an empty profile on a short-lived Windows test machine.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
  throw 'Diesen Installationstest nur auf einem frischen Windows-Prüfrechner von GitHub ausführen.'
}
$packages = Join-Path $PSScriptRoot '..\desktop\ausgabe\windows'
$test = New-Item -ItemType Directory -Path (Join-Path $env:RUNNER_TEMP 'Mitte-Test')
$launcher = Join-Path $test.FullName 'Mitte-Installieren.exe'
$log = 'HKCU:\Software\Classes\mitte\shell\open\command'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'Mitte.lnk'
$userProfile = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'Mitte'
if ((Test-Path $log) -or (Test-Path $menu) -or (Test-Path -LiteralPath $userProfile)) {
  throw 'Mitte ist schon eingerichtet.'
}
$settings = Join-Path $userProfile 'einstellungen.json'
$selection = Join-Path $userProfile 'symbol-auswaehlen'
$chip = if ($env:RUNNER_ARCH -eq 'ARM64') { 'arm64' } else { 'x64' }
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).mitteVersion
$package = Get-Item -LiteralPath (Join-Path $packages "$chip\Mitte-$version-$chip.exe")
$target = Join-Path $test.FullName $package.Name
Copy-Item -LiteralPath (Join-Path $packages 'Mitte-Installieren.exe') -Destination $launcher

function Test-MitteInstallation {
  $run = Start-Process -FilePath $launcher -ArgumentList '/S' -Wait -PassThru
  return $run.ExitCode
}

# First offer a faulty file. It must be neither executed nor installed.
Set-Content -LiteralPath $target -Value 'Unvollständige Übertragung'
if ((Test-MitteInstallation) -eq 0 -or (Test-Path $log)) { throw 'Beschädigtes Paket akzeptiert.' }
Copy-Item -LiteralPath $package.FullName -Destination $target -Force
if ((Test-MitteInstallation) -ne 0) { throw 'Installation fehlgeschlagen.' }
$program = (New-Object -ComObject WScript.Shell).CreateShortcut($menu).TargetPath
if (!(Test-Path -LiteralPath $program) -or !$program.StartsWith($env:LOCALAPPDATA)) {
  throw 'Erwartete eine Verknüpfung zur persönlichen Installation.'
}
if ((Get-Item $log).GetValue('') -ne ('"' + $program + '" -- "%1"')) {
  throw 'Direktlink zeigt nicht auf diese Installation.'
}
$file = [System.IO.BinaryReader]::new([System.IO.File]::OpenRead($program))
try {
  $file.BaseStream.Position = 60
  $file.BaseStream.Position = $file.ReadUInt32() + 4
  $expected = if ($chip -eq 'arm64') { 0xAA64 } else { 0x8664 }
  if ($file.ReadUInt16() -ne $expected) { throw 'Der Starter hat den falschen Prozessor gewählt.' }
} finally { $file.Dispose() }
$run = Start-Process -FilePath $program -ArgumentList '"--host-resolver-rules=MAP * ~NOTFOUND"' -PassThru
try {
  if (!$run.WaitForInputIdle(30000)) { throw 'Die App startet nicht.' }
  for ($i = 0; $i -lt 100; $i++) {
    $run.Refresh()
    if ($run.MainWindowHandle -ne 0) { break }
    Start-Sleep -Milliseconds 200
  }
  if ($run.MainWindowHandle -eq 0) { throw 'Kein Startfenster.' }
} finally {
  if (!$run.HasExited) { Stop-Process -Id $run.Id -Force }
  $run.WaitForExit()
}
$uninstaller = Join-Path (Split-Path -Parent $program) 'Uninstall Mitte.exe'
function Test-MitteUninstallation([string]$step) {
  $run = Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -PassThru
  if ($run.ExitCode -ne 0) {
    throw "Deinstallation $step mit Fehlercode $($run.ExitCode) beendet."
  }
  # The launcher can exit before the actual cleanup. Only observe, so that the
  # test does not remove leftover files or entries itself.
  $timer = [System.Diagnostics.Stopwatch]::StartNew()
  do {
    $leftovers = @(
      if (Test-Path -LiteralPath $program) { 'Programm' }
      if (Test-Path -LiteralPath $log) { 'Direktlink' }
      if (Test-Path -LiteralPath $menu) { 'Startmenü' }
    )
    if ($leftovers.Count -eq 0) {
      Write-Output "Deinstallation $step nach $($timer.ElapsedMilliseconds) ms vollständig."
      return
    }
    Start-Sleep -Milliseconds 250
  } while ($timer.Elapsed.TotalSeconds -lt 20)
  throw "Deinstallation $step unvollständig. Noch vorhanden sind $($leftovers -join ', ')."
}

$values = '{"symbol":"3","hinweise":false}'
Set-Content -LiteralPath $settings -Value $values -NoNewline -Encoding utf8
node (Join-Path $PSScriptRoot '..\desktop\tests\windows-switch.cjs')
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $program) -or (Test-Path -LiteralPath $selection) -or
    (Get-Content -LiteralPath $settings -Raw) -ne $values) {
  throw 'Das Update muss die App und die Symbolwahl erhalten.'
}
if ((Test-MitteInstallation) -ne 0 -or (Test-Path -LiteralPath $selection)) {
  throw 'Die Installation über die bestehende App muss die Symbolwahl behalten.'
}
# A locked program file must not leave behind a half uninstall.
$lock = [System.IO.File]::OpenRead($program)
try {
  Start-Process -FilePath $uninstaller -ArgumentList '/S' -Wait -WindowStyle Hidden
  foreach ($path in $program,$uninstaller,$log,$menu) {
    if (!(Test-Path -LiteralPath $path)) { throw "Trotz Sperre entfernt: $path" }
  }
} finally { $lock.Dispose() }
Test-MitteUninstallation 'nach dem Update'
if ((Test-MitteInstallation) -ne 0 -or !(Test-Path -LiteralPath $selection -PathType Leaf)) {
  throw 'Nach der Neuinstallation fehlt die Aufforderung zur Symbolwahl.'
}
if ((Get-Content -LiteralPath $settings -Raw) -ne $values) {
  throw 'Die Neuinstallation hat die bisherigen Einstellungen verändert.'
}
Test-MitteUninstallation 'nach der Neuinstallation'
Write-Output 'Installation, Startfenster, Verknüpfung, Direktlink, Update und Neuinstallation geprüft.'
