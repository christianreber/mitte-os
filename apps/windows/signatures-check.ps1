param(
  [Parameter(Mandatory)][Alias('Ordner')][string]$Folder,
  [Parameter(Mandatory)][string]$Version,
  [Parameter(Mandatory)][Alias('Herausgeber')][string]$Publisher
)
$ErrorActionPreference = 'Stop'
$files = @(
  'Mitte-Installieren.exe'
  'x64\win-unpacked\Mitte.exe'
  'arm64\win-arm64-unpacked\Mitte.exe'
  "x64\Mitte-$Version-x64.exe"
  "arm64\Mitte-$Version-arm64.exe"
)
foreach ($file in $files) {
  $signature = Get-AuthenticodeSignature -LiteralPath (Join-Path $Folder $file)
  if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate) {
    throw "Missing or invalid signature or timestamp for $file"
  }
  $name = $signature.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
  if ($name -cne $Publisher) { throw "Unexpected publisher for $file" }
  if ($env:MITTE_WINDOWS_ZERTIFIKAT -and $signature.SignerCertificate.Thumbprint -ne $env:MITTE_WINDOWS_ZERTIFIKAT) {
    throw "Unexpected signing certificate for $file"
  }
}
