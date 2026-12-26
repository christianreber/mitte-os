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
$profil = Join-Path ([Environment]::GetFolderPath('ApplicationData')) 'Mitte'
if ((Test-Path $protokoll) -or (Test-Path $menue) -or (Test-Path -LiteralPath $profil)) {
  throw 'Mitte ist schon eingerichtet.'
}
$einstellungen = Join-Path $profil 'einstellungen.json'
$auswahl = Join-Path $profil 'symbol-auswaehlen'
$chip = if ($env:RUNNER_ARCH -eq 'ARM64') { 'arm64' } else { 'x64' }
$version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json).mitteVersion
$paket = Get-Item -LiteralPath (Join-Path $pakete "$chip\Mitte-$version-$chip.exe")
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
$datei = [System.IO.BinaryReader]::new([System.IO.File]::OpenRead($programm))
try {
  $datei.BaseStream.Position = 60
  $datei.BaseStream.Position = $datei.ReadUInt32() + 4
  $erwartet = if ($chip -eq 'arm64') { 0xAA64 } else { 0x8664 }
  if ($datei.ReadUInt16() -ne $erwartet) { throw 'Der Starter hat den falschen Prozessor gewählt.' }
} finally { $datei.Dispose() }
$lauf = Start-Process -FilePath $programm -ArgumentList '"--host-resolver-rules=MAP * ~NOTFOUND"' -PassThru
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
function Teste-MitteDeinstallation([string]$schritt) {
  $lauf = Start-Process -FilePath $entfernen -ArgumentList '/S' -Wait -PassThru
  if ($lauf.ExitCode -ne 0) {
    throw "Deinstallation $schritt mit Fehlercode $($lauf.ExitCode) beendet."
  }
  # Der Starter kann vor der eigentlichen Bereinigung enden. Nur beobachten,
  # damit der Test übrig gebliebene Dateien oder Einträge nicht selbst entfernt.
  $uhr = [System.Diagnostics.Stopwatch]::StartNew()
  do {
    $reste = @(
      if (Test-Path -LiteralPath $programm) { 'Programm' }
      if (Test-Path -LiteralPath $protokoll) { 'Direktlink' }
      if (Test-Path -LiteralPath $menue) { 'Startmenü' }
    )
    if ($reste.Count -eq 0) {
      Write-Output "Deinstallation $schritt nach $($uhr.ElapsedMilliseconds) ms vollständig."
      return
    }
    Start-Sleep -Milliseconds 250
  } while ($uhr.Elapsed.TotalSeconds -lt 20)
  throw "Deinstallation $schritt unvollständig. Noch vorhanden sind $($reste -join ', ')."
}

$werte = '{"symbol":"3","hinweise":false}'
Set-Content -LiteralPath $einstellungen -Value $werte -NoNewline -Encoding utf8
node (Join-Path $PSScriptRoot '..\desktop\tests\windows-wechsel.cjs')
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $programm) -or (Test-Path -LiteralPath $auswahl) -or
    (Get-Content -LiteralPath $einstellungen -Raw) -ne $werte) {
  throw 'Das Update muss die App und die Symbolwahl erhalten.'
}
if ((Teste-MitteInstallation) -ne 0 -or (Test-Path -LiteralPath $auswahl)) {
  throw 'Die Installation über die bestehende App muss die Symbolwahl behalten.'
}
# Eine gesperrte Programmdatei darf keine halbe Deinstallation hinterlassen.
$sperre = [System.IO.File]::OpenRead($programm)
try {
  Start-Process -FilePath $entfernen -ArgumentList '/S' -Wait -WindowStyle Hidden
  foreach ($pfad in $programm,$entfernen,$protokoll,$menue) {
    if (!(Test-Path -LiteralPath $pfad)) { throw "Trotz Sperre entfernt: $pfad" }
  }
} finally { $sperre.Dispose() }
Teste-MitteDeinstallation 'nach dem Update'
if ((Teste-MitteInstallation) -ne 0 -or !(Test-Path -LiteralPath $auswahl -PathType Leaf)) {
  throw 'Nach der Neuinstallation fehlt die Aufforderung zur Symbolwahl.'
}
if ((Get-Content -LiteralPath $einstellungen -Raw) -ne $werte) {
  throw 'Die Neuinstallation hat die bisherigen Einstellungen verändert.'
}
Teste-MitteDeinstallation 'nach der Neuinstallation'
Write-Output 'Installation, Startfenster, Verknüpfung, Direktlink, Update und Neuinstallation geprüft.'
