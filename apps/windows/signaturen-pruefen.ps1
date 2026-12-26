param(
  [Parameter(Mandatory)][string]$Ordner,
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][string]$Herausgeber
)
$ErrorActionPreference = 'Stop'
$dateien = @(
  'Mitte-Installieren.exe'
  'x64\win-unpacked\Mitte.exe'
  'arm64\win-arm64-unpacked\Mitte.exe'
  "x64\Mitte-$Version-x64.exe"
  "arm64\Mitte-$Version-arm64.exe"
)
foreach ($datei in $dateien) {
  $signatur = Get-AuthenticodeSignature -LiteralPath (Join-Path $Ordner $datei)
  if ($signatur.Status -ne 'Valid' -or !$signatur.TimeStamperCertificate) {
    throw "Signatur oder Zeitstempel fehlt oder ist ungueltig: $datei"
  }
  $name = $signatur.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
  if ($name -cne $Herausgeber) { throw "Unerwarteter Herausgeber: $datei" }
  if ($env:MITTE_WINDOWS_ZERTIFIKAT -and $signatur.SignerCertificate.Thumbprint -ne $env:MITTE_WINDOWS_ZERTIFIKAT) {
    throw "Unerwartetes Signaturzertifikat: $datei"
  }
}
