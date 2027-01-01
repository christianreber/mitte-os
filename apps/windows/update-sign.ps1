# requires -Version 7.3
using namespace System.Security.Cryptography
param([Alias('Einrichten')][switch]$Initialize)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'The Windows key store is required.' }
$name = 'Mitte.Windows.Beta.1'
$file = Join-Path $PSScriptRoot 'update-public-key.txt'
$provider = [CngProvider]::MicrosoftSoftwareKeyStorageProvider
if ($Initialize -and !(Test-Path -LiteralPath $file) -and ![CngKey]::Exists($name, $provider)) {
  $parameters = [CngKeyCreationParameters]::new()
  $parameters.Provider = $provider
  $parameters.KeyUsage = [CngKeyUsages]::Signing
  $parameters.ExportPolicy = [CngExportPolicies]::None
  [CngKey]::Create([CngAlgorithm]::ECDsaP256, $name, $parameters).Dispose()
}
if (![CngKey]::Exists($name, $provider)) { throw 'The MITTE update key is missing from this Windows account.' }
$key = [CngKey]::Open($name, $provider)
$signer = [ECDsaCng]::new($key)
try {
  $public = [Convert]::ToBase64String($signer.ExportSubjectPublicKeyInfo())
  if ($Initialize -and !(Test-Path -LiteralPath $file)) {
    Set-Content -LiteralPath $file -Value $public -Encoding ascii
  }
  if ((Get-Content -LiteralPath $file -Raw).Trim() -cne $public) {
    throw 'The public key belongs to a different signing machine.'
  }
  if ($Initialize) { return }
  $data = [Console]::In.ReadToEnd()
  if (!$data -or $data.Length -gt 8192 -or ($data | ConvertFrom-Json).kanal -cne 'mitte-windows-beta-v1') {
    throw 'The Windows release list is missing.'
  }
  $signature = $signer.SignData([Text.Encoding]::UTF8.GetBytes($data), [HashAlgorithmName]::SHA256,
    [DSASignatureFormat]::Rfc3279DerSequence)
  [Convert]::ToBase64String($signature)
} finally {
  $signer.Dispose()
  $key.Dispose()
}
