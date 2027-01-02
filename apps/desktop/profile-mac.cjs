const {execFileSync} = require('node:child_process')
const {statSync} = require('node:fs')
const {join, dirname} = require('node:path')

const feature = 'de.mitte.aktualisierung'

// The file in the bundle stays unchanged when the Finder icon is changed.
// Only the ZIP for the automatic switch carries the additional attribute.
function installation(program, version) {
  const file = join(dirname(program), '..', 'Info.plist')
  const {ino, birthtimeNs} = statSync(file, {bigint: true})
  return {kennung: ino + '-' + birthtimeNs, version, datei: file}
}

function newlyInstalled(state, previous) {
  if (state.kennung === previous?.kennung) return false
  if (previous?.version === state.version) return true
  try {
    return execFileSync('/usr/bin/xattr', ['-p', feature, state.datei], {encoding: 'utf8', stdio: 'pipe'}).trim() !== state.version
  } catch {
    return true
  }
}

// Even when switching from MITTE OS, no earlier profile may become active
// again after a reset. Test profiles stay strictly confined to themselves.
function profileFolder(base, profile) {
  const folder = [join(base, 'Mitte'), join(base, 'MITTE OS')]
  return folder.includes(profile) ? folder : [profile]
}

module.exports = {merkmal: feature, installation, newlyInstalled, profileFolder}
