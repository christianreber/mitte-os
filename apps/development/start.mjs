import {execFileSync} from 'node:child_process'
import {createManager} from './sessions.mjs'
import {openStore} from './store.mjs'
import {managerServer,readInvites} from './server.mjs'
import {liveInvites} from './access.mjs'
import {buildPreview} from './build/index.mjs'

const {DEVELOPMENT_PG_SOCKET:socket,DEVELOPMENT_PG_PORT:port,DEVELOPMENT_INVITES:path,
  DEVELOPMENT_ACCESS_URL:origin,DEVELOPMENT_ACCESS_TOKEN:accessToken,
  DEVELOPMENT_MANAGER_TOKEN:token,DEVELOPMENT_MANAGER_PORT:listen,USER:user}=process.env
if (token===accessToken || !path?.startsWith('/') || !(Number(listen)>0) || !/^[\w-]{32,128}$/.test(token??'')) {
  throw new Error('Expected development pilot configuration')
}
const invites=liveInvites(readInvites(path),{origin,token:accessToken})
delete process.env.DEVELOPMENT_MANAGER_TOKEN
delete process.env.DEVELOPMENT_ACCESS_TOKEN
const {runWorker,stopWorker}=await import('./worker/index.mjs')
const baseCommit=execFileSync('git',['rev-parse','--verify','HEAD^{commit}'],{encoding:'utf8'}).trim()
const branch=execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim()
let server,manager
async function shutdown() {
  server?.close()
  await manager?.close()
}
const store=await openStore({socket,port:Number(port),user,database:process.env.DEVELOPMENT_TEST_DATABASE,onDisconnect:()=>{process.exitCode=1; void shutdown()}})
manager=await createManager({store,runWorker,stopWorker,baseCommit,invites,buildPreview,branch})
server=managerServer(manager,token)
server.listen(Number(listen),'127.0.0.1',()=>console.log('Development session manager ready'))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,shutdown)
