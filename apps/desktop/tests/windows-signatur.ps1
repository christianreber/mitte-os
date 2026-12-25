#requires -Version 7.0
$ErrorActionPreference = 'Stop'
$auswahl = Join-Path $PSScriptRoot '../../windows/certum-vorbereiten.ps1'
$pruefung = Join-Path $PSScriptRoot '../../windows/signaturen-pruefen.ps1'

# Nur in diesem Testprozess. Weder den Zertifikatsspeicher noch echte Dateien lesen.
function Testzertifikate {
  param([string]$LiteralPath, [switch]$CodeSigningCert)
  if (!$CodeSigningCert -or $LiteralPath -ne 'Cert:\CurrentUser\My') { throw 'Falscher Zertifikatsspeicher' }
  $vorrat
}
function Testsignatur {
  param([string]$LiteralPath)
  [void]$gelesen.Add($LiteralPath)
  [pscustomobject]@{Status = 'Valid'; TimeStamperCertificate = $true; SignerCertificate = $signierer}
}
Set-Alias -Name Get-ChildItem -Value Testzertifikate -Scope Script
Set-Alias -Name Get-AuthenticodeSignature -Value Testsignatur -Scope Script
function Testfehler([scriptblock]$Aktion, [string]$Muster) {
  try { & $Aktion } catch {
    if ($_.Exception.Message -match $Muster) { return }
    throw
  }
  throw "Fehler erwartet für $Muster"
}
function Testzertifikat([string]$Zeichen) {
  $daten = [pscustomobject]@{
    Issuer = 'CN=Certum Test'; Thumbprint = $Zeichen * 40; HasPrivateKey = $true
    NotBefore = (Get-Date).AddDays(-1); NotAfter = (Get-Date).AddDays(1)
  }
  Add-Member -InputObject $daten -MemberType ScriptMethod -Name GetNameInfo -Value { 'Testverlag' }
  $daten
}

$alt = Testzertifikat '1'
$alt.NotAfter = (Get-Date).AddHours(-1)
$ohne = Testzertifikat '2'
$ohne.HasPrivateKey = $false
$fremd = Testzertifikat '3'
$fremd.Issuer = 'CN=Teststelle'
$vorrat = @($alt, $ohne, $fremd)
Testfehler { & $auswahl } 'Kein passendes'
$signierer = Testzertifikat 'A'
$vorrat += $signierer
& $auswahl
if ($env:MITTE_WINDOWS_ZERTIFIKAT -ne $signierer.Thumbprint -or
    $env:MITTE_WINDOWS_HERAUSGEBER -cne 'Testverlag') { throw 'Falsche Zertifikatsauswahl' }
$zweites = Testzertifikat 'B'
$vorrat += $zweites
Testfehler { & $auswahl } 'Mehrere'
Testfehler { & $auswahl -Fingerabdruck $alt.Thumbprint } 'Kein passendes'
Testfehler { & $auswahl -Fingerabdruck 'ungültig' } 'Fingerabdruck'
& $auswahl -Fingerabdruck $zweites.Thumbprint

$gelesen = [System.Collections.Generic.HashSet[string]]::new()
Testfehler { & $pruefung $PSScriptRoot '1.2.3.4' 'Testverlag' } 'Unerwartetes Signaturzertifikat'
$gelesen.Clear()
$signierer = $zweites
Testfehler { & $pruefung $PSScriptRoot '1.2.3.4' 'Fremder Verlag' } 'Unerwarteter Herausgeber'
$gelesen.Clear()
& $pruefung $PSScriptRoot '1.2.3.4' 'Testverlag'
if ($gelesen.Count -ne 5) { throw 'Starter, beide Apps und beide Installer prüfen.' }
