# requires -Version 7.0
param([Alias('Fingerabdruck')][string]$Thumbprint)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'SimplySign Desktop requires Windows.' }
if ($env:WIN_CSC_LINK -or $env:MITTE_SIGNATUR_ENDPUNKT -or $env:MITTE_SIGNATUR_KONTO -or $env:MITTE_SIGNATUR_PROFIL) {
  throw 'This session already has another signing source.'
}
if ($Thumbprint -and $Thumbprint -notmatch '^[0-9a-f]{40}$') {
  throw 'Enter the complete certificate thumbprint without spaces.'
}

$now = Get-Date
$hits = @(Get-ChildItem -LiteralPath 'Cert:\CurrentUser\My' -CodeSigningCert | Where-Object {
  $_.Issuer -match '\bCertum\b' -and $_.HasPrivateKey -and
  $_.NotBefore -le $now -and $_.NotAfter -gt $now -and
  (!$Thumbprint -or $_.Thumbprint -eq $Thumbprint)
})
if (!$hits.Count) {
  throw 'No matching Certum certificate found. Sign in to SimplySign Desktop and check certificate validity.'
}
if ($hits.Count -gt 1) {
  throw 'Multiple Certum certificates found. Specify -Thumbprint to select one from certmgr.msc.'
}
$certificate = $hits[0]
$name = $certificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
if (!$name -or ($env:MITTE_WINDOWS_HERAUSGEBER -and $env:MITTE_WINDOWS_HERAUSGEBER -cne $name)) {
  throw 'The publisher is missing or differs from the name configured for this session.'
}

# Only for the current PowerShell and its child processes. The key stays with SimplySign.
$env:MITTE_WINDOWS_HERAUSGEBER = $name
$env:MITTE_WINDOWS_ZERTIFIKAT = $certificate.Thumbprint
Write-Host "Selected Certum for $name. Valid until $($certificate.NotAfter.ToString('d'))."
