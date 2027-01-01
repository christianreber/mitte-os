// Use the same publication filter as the website. Only public text enters the client bundle.
const { publicUpdates } = require('../web/release-notes.js')

module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...config.extra,
    updates: publicUpdates().versionen.map(version => ({
      number: version.nummer,
      date: version.tag,
      current: version.aktuell,
      items: version.eintraege.map(entry => entry.text)
    }))
  }
})
