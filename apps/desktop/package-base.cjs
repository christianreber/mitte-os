// Shared interface, sessions, and security settings for both desktop packages.
const files = ['main.cjs', 'addresses.cjs', 'update.cjs', 'workspace.cjs',
  'workspace.css', 'bridge.cjs', 'menu.cjs', 'profile.cjs', 'messages.cjs', 'window-size.cjs',
  'search.cjs', 'search-bridge.cjs', 'search.*', 'window.*',
  'call-window.cjs', 'screen-share.*', 'screen-share-bridge.cjs']
const electronFuses = {
  runAsNode: false, enableCookieEncryption: true, enableNodeOptionsEnvironmentVariable: false,
  enableNodeCliInspectArguments: false, onlyLoadAppFromAsar: true,
  enableEmbeddedAsarIntegrityValidation: true, grantFileProtocolExtraPrivileges: false
}
module.exports = {dateien: [...files, 'web-targets.mjs'], electronFuses}
