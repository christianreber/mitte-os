# Die Prüfung verändert nur ein leeres Profil einer kurzlebigen Windows-Prüfmaschine.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
  throw 'Diesen Installationstest nur auf einem frischen Windows-Prüfrechner von GitHub ausführen.'
}
$pakete = Join-Path $PSScriptRoot '..\desktop\ausgabe\windows'
$test = New-Item -ItemType Directory -Path (Join-Path $env:RUNNER_TEMP 'Mitte-Test')
$starter = Join-Path $test.FullName 'Mitte-Installieren.exe'
$protokoll = 'HKCU:\Software\Classes\mitte\shell\open\command'
$menue = Join-Path ([Environment]::GetFolderPath('Programs')) 'Mitte.lnk'
if ((Test-Path $protokoll) -or (Test-Path $menue)) { throw 'Mitte ist schon eingerichtet.' }
$chip = if ($env:RUNNER_ARCH -eq 'ARM64') { 'arm64' } else { 'x64' }
$paket = Get-Item -Path (Join-Path $pakete "$chip\Mitte-*-$chip.exe")
$ziel = Join-Path $test.FullName $paket.Name
Copy-Item -LiteralPath (Join-Path $pakete 'Mitte-Installieren.exe') -Destination $starter

function Teste-MitteInstallation {
  $lauf = Start-Process -FilePath $starter -ArgumentList '/S' -Wait -PassThru
  return $lauf.ExitCode
}

# Zuerst eine fehlerhafte Datei anbieten. Sie darf weder ausgeführt noch installiert werden.
Set-Content -LiteralPath $ziel -Value 'Unvollständige Übertragung'
if ((Teste-MitteInstallation) -eq 0 -or (Test-Path $protokoll)) { throw 'Beschädigtes Paket akzeptiert.' }
Copy-Item -LiteralPath $paket.FullName -Destination $ziel -Force
if ((Teste-MitteInstallation) -ne 0) { throw 'Installation fehlgeschlagen.' }
$programm = (New-Object -ComObject WScript.Shell).CreateShortcut($menue).TargetPath
if (!(Test-Path -LiteralPath $programm) -or !$programm.StartsWith($env:LOCALAPPDATA)) {
  throw 'Erwartete eine Verknüpfung zur persönlichen Installation.'
}
if ((Get-Item $protokoll).GetValue('') -ne ('"' + $programm + '" -- "%1"')) {
  throw 'Direktlink zeigt nicht auf diese Installation.'
}
$profil = Join-Path $test.FullName 'Profil'
$lauf = Start-Process -FilePath $programm -ArgumentList @("--user-data-dir=""$profil""", '"--host-resolver-rules=MAP * ~NOTFOUND"') -PassThru
try {
  if (!$lauf.WaitForInputIdle(30000)) { throw 'Die App startet nicht.' }
  for ($i = 0; $i -lt 100; $i++) {
    $lauf.Refresh()
    if ($lauf.MainWindowHandle -ne 0) { break }
    Start-Sleep -Milliseconds 200
  }
  if ($lauf.MainWindowHandle -eq 0) { throw 'Kein Startfenster.' }
} finally {
  if (!$lauf.HasExited) { Stop-Process -Id $lauf.Id -Force }
  $lauf.WaitForExit()
}
$entfernen = Join-Path (Split-Path -Parent $programm) 'Uninstall Mitte.exe'
Start-Process -FilePath $entfernen -ArgumentList '/S' -Wait
if ((Test-Path $programm) -or (Test-Path $protokoll) -or (Test-Path $menue)) {
  throw 'Die Deinstallation ist unvollständig.'
}
Write-Output 'Installation, Startfenster, Verknüpfung, Direktlink und Deinstallation geprüft.'
