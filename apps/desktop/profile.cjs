const {rmSync, lstatSync} = require('node:fs')
const {join} = require('node:path')

async function reset({sitzung: session, profil: profile, ordnerliste: folderList = [profile], defaultIcon}) {
  await session.closeAllConnections()
  await session.clearData()
  await session.clearAuthCache()
  await session.clearCache()
  await session.cookies.flushStore()
  for (const folder of folderList) {
    if (!lstatSync(folder, {throwIfNoEntry: false})?.isDirectory()) continue
    for (const name of ['einstellungen.json', 'einstellungen.json.neu', 'symbol-auswaehlen']) {
      rmSync(join(folder, name), {force: true})
    }
    // Only the unused partition may be removed at file level.
    const partitions = join(folder, 'Partitions')
    if (folder !== profile && lstatSync(partitions, {throwIfNoEntry: false})?.isDirectory()) {
      rmSync(join(partitions, 'mitte-os'), {recursive: true, force: true})
    }
  }
  await defaultIcon()
}

module.exports = {zuruecksetzen: reset}
