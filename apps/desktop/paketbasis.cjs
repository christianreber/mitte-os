// Gemeinsame Oberfläche, Sitzungen und Sicherheitsvorgaben für beide Desktop-Pakete.
const dateien = ['hauptprozess.cjs', 'adressen.cjs', 'aktualisierung.cjs', 'arbeitsbereich.cjs',
  'arbeitsbereich.css', 'bruecke.cjs', 'menue.cjs', 'profil.cjs', 'nachrichten.cjs', 'fenstergroesse.cjs',
  'suche.cjs', 'suche-bruecke.cjs', 'suche.*', 'fenster.*',
  'anruffenster.cjs', 'farben.cjs', 'freigabe.*', 'freigabebruecke.cjs']
const electronFuses = {
  runAsNode: false, enableCookieEncryption: true, enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true,
  enableEmbeddedAsarIntegrityValidation: true, grantFileProtocolExtraPrivileges: false
}
module.exports = {dateien: [...dateien, 'webziele.mjs'], electronFuses}
