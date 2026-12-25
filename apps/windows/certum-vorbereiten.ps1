#requires -Version 7.0
param([string]$Fingerabdruck)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Für SimplySign Desktop wird hier Windows benötigt.' }
if ($env:WIN_CSC_LINK -or $env:MITTE_SIGNATUR_ENDPUNKT -or $env:MITTE_SIGNATUR_KONTO -or $env:MITTE_SIGNATUR_PROFIL) {
  throw 'In dieser Sitzung ist bereits eine andere Signaturquelle eingerichtet.'
}
if ($Fingerabdruck -and $Fingerabdruck -notmatch '^[0-9a-f]{40}$') {
  throw 'Bitte den vollständigen Fingerabdruck des Zertifikats ohne Leerzeichen angeben.'
}

$jetzt = Get-Date
$treffer = @(Get-ChildItem -LiteralPath 'Cert:\CurrentUser\My' -CodeSigningCert | Where-Object {
  $_.Issuer -match '\bCertum\b' -and $_.HasPrivateKey -and
  $_.NotBefore -le $jetzt -and $_.NotAfter -gt $jetzt -and
  (!$Fingerabdruck -or $_.Thumbprint -eq $Fingerabdruck)
})
if (!$treffer.Count) {
  throw 'Kein passendes Certum-Zertifikat gefunden. In SimplySign Desktop anmelden und die Gültigkeit prüfen.'
}
if ($treffer.Count -gt 1) {
  throw 'Mehrere Certum-Zertifikate gefunden. Mit -Fingerabdruck das gewünschte Zertifikat aus certmgr.msc auswählen.'
}
$zertifikat = $treffer[0]
$name = $zertifikat.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
if (!$name -or ($env:MITTE_WINDOWS_HERAUSGEBER -and $env:MITTE_WINDOWS_HERAUSGEBER -cne $name)) {
  throw 'Der Herausgeber fehlt oder weicht von dem in dieser Sitzung eingestellten Namen ab.'
}

# Nur für die aktuelle PowerShell und ihre Kindprozesse. Der Schlüssel bleibt bei SimplySign.
$env:MITTE_WINDOWS_HERAUSGEBER = $name
$env:MITTE_WINDOWS_ZERTIFIKAT = $zertifikat.Thumbprint
Write-Host "Certum ausgewählt für $name. Gültig bis $($zertifikat.NotAfter.ToString('d'))."
