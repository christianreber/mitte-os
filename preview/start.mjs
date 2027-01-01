import { createGateway } from './gateway.mjs'
import { identity } from './identity.mjs'
import { testAccounts } from './accounts.mjs'

const key=process.env.PREVIEW_SSO_PUBLIC_KEY
const auth=key?await identity(key):null
const {preview}=await import('../tests/collaboration-preview.mjs')
const sso=auth?{...auth,account:await testAccounts(preview)}:null
const server=createGateway(process.env.PREVIEW_CODE_HASH,process.env.RENDER_EXTERNAL_HOSTNAME,4328,sso,Boolean(process.env.PREVIEW_DATA_DIR))
server.listen(Number(process.env.PORT), '0.0.0.0', () => console.log('Expo preview ready'))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close())
