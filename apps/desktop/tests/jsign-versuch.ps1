# Nur für einen frischen GitHub-Rechner. Weder echte Zugangsdaten noch eine Veröffentlichung.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:GITHUB_REF -ne 'refs/heads/versuch-jsign') {
  throw 'Nur auf dem kurzlebigen Windows-Testrechner ausführen.'
}
$env:MITTE_JSIGN_TEST = (New-Item -ItemType Directory -Path (Join-Path $env:RUNNER_TEMP (New-Guid))).FullName
$env:MITTE_WINDOWS_HERAUSGEBER = 'Mitte Testsignatur'
$eintrag = $null
try {
  $datei = Join-Path $env:MITTE_JSIGN_TEST 'jsign.jar'
  Invoke-WebRequest 'https://github.com/ebourg/jsign/releases/download/7.7/jsign-7.7.jar' -OutFile $datei
  if ((Get-FileHash $datei -Algorithm SHA256).Hash -ne '61045bff112a523422fc0a8aa90b45c3606666608ad07b180809adc25dea4db1') {
    throw 'Unerwartete Prüfsumme von Jsign.'
  }
  if (-not (jar tf $datei | Select-String 'net/jsign/jca/CertumCloudSigningService.class')) {
    throw 'Der Dienst für Certum fehlt in Jsign.'
  }
  $env:MITTE_TESTPASSWORT = [Guid]::NewGuid().ToString('N')
  $schluessel = Join-Path $env:MITTE_JSIGN_TEST 'test.p12'
  $zertifikat = Join-Path $env:MITTE_JSIGN_TEST 'test.cer'
  keytool -genkeypair -alias versuch -keystore $schluessel -storetype PKCS12 -storepass:env MITTE_TESTPASSWORT `
    -keyalg RSA -keysize 3072 -dname "CN=$env:MITTE_WINDOWS_HERAUSGEBER" -validity 1 `
    -ext BC:critical=ca:false -ext KU:critical=digitalSignature -ext EKU=codeSigning
  keytool -exportcert -alias versuch -keystore $schluessel -storepass:env MITTE_TESTPASSWORT -file $zertifikat
  # Windows prüft das öffentliche Testzertifikat mit denselben Regeln wie bei der Freigabe.
  $eintrag = Import-Certificate -FilePath $zertifikat -CertStoreLocation Cert:\LocalMachine\Root
  $env:MITTE_WINDOWS_ZERTIFIKAT = $eintrag.Thumbprint
  node tests/jsign-versuch.cjs
  if ($LASTEXITCODE -ne 0) { throw "Paketprüfung abgebrochen mit Code $LASTEXITCODE." }
  if (-not (Test-Path -LiteralPath (Join-Path $env:MITTE_JSIGN_TEST 'abschluss') -PathType Leaf)) {
    throw 'Die vollständige Prüfung beider Pakete und Update-Listen fehlt.'
  }
} finally {
  $env:MITTE_TESTPASSWORT = $null
  if ($eintrag) { Remove-Item -LiteralPath $eintrag.PSPath -Force }
  Remove-Item -LiteralPath $env:MITTE_JSIGN_TEST -Recurse -Force
}
