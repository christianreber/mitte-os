const { createHash } = require('node:crypto')
const { getConfig } = require('expo/config')
const { getDefaultConfig } = require('expo/metro-config')

// Metro embeds the public Expo config, but the release notes live outside its
// module graph. Never pair a cached changelog with a new renderer.
const config = getDefaultConfig(__dirname)
const { exp } = getConfig(__dirname, { isPublicConfig: true })
config.cacheVersion += '-' + createHash('sha256').update(JSON.stringify(exp.extra.updates)).digest('hex')

module.exports = config
