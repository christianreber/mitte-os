import { createGateway } from './gateway.mjs'
import { identity } from './identity.mjs'
import { testAccounts } from './accounts.mjs'
import { screens } from './sign-in.mjs'

const auth=await identity(process.env.PREVIEW_SSO_PUBLIC_KEY)
const {preview}=await import('../tests/collaboration-preview.mjs')
const sso={...auth,account:await testAccounts(preview)}
const server=createGateway(sso,process.env.RENDER_EXTERNAL_HOSTNAME,4328,screens)
server.listen(Number(process.env.PORT), '0.0.0.0', () => console.log('Expo preview ready'))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close())
