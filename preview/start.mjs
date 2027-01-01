import { createGateway } from './gateway.mjs'

const server = createGateway(process.env.PREVIEW_CODE_HASH, process.env.RENDER_EXTERNAL_HOSTNAME)
// Only expose the gateway after the disposable database has been populated.
await import('../tests/collaboration-preview.mjs')
server.listen(Number(process.env.PORT), '0.0.0.0', () => console.log('Expo-Vorschau bereit'))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
