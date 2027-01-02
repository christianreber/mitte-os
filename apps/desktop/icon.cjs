const {join, dirname} = require('node:path')
const {existsSync, readFileSync} = require('node:fs')
const {execFile} = require('node:child_process')

// After quitting, the Dock uses the Finder icon of the installed app.
function finderIcon(program, number, chosen = false) {
  const folder = dirname(program)
  const existing = existsSync(join(folder, '..', '..', 'Icon\r'))
  const defaults = number === '6'
  if (defaults ? !existing || !chosen : existing && !chosen) return Promise.resolve()
  const image = defaults ? null : readFileSync(join(__dirname, 'media', number + '.png'))
  return new Promise((ok, error) => {
    const helpers = execFile(join(folder, 'Mitte-Symbol'), [defaults ? 'standard' : 'setzen'],
      {timeout: 8000}, err => err ? error(err) : ok())
    helpers.stdin.on('error', error)
    helpers.stdin.end(image)
  })
}

module.exports = {finderIcon}
