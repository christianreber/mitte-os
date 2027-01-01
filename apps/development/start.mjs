import {execFileSync} from 'node:child_process'
import {createManager} from './sessions.mjs'
import {openStore} from './store.mjs'
import {managerServer,readInvites} from './server.mjs'
import {runWorker,stopWorker} from './worker/index.mjs'

const {DEVELOPMENT_PG_SOCKET:socket,DEVELOPMENT_PG_PORT:port,DEVELOPMENT_INVITES:path,
  DEVELOPMENT_MANAGER_TOKEN:token,DEVELOPMENT_MANAGER_PORT:listen,USER:user}=process.env
if (!path?.startsWith('/') || !(Number(listen)>0) || !/^[\w-]{32,128}$/.test(token??'')) {
  throw new Error('Expected development pilot configuration')
}
const baseCommit=execFileSync('git',['rev-parse','--verify','HEAD^{commit}'],{encoding:'utf8'}).trim()
let server,manager
async function shutdown() {
  server?.close()
  await manager?.close()
}
const store=await openStore({socket,port:Number(port),user,database:process.env.DEVELOPMENT_TEST_DATABASE,onDisconnect:()=>{process.exitCode=1; void shutdown()}})
manager=await createManager({store,runWorker,stopWorker,baseCommit,invites:readInvites(path)})
server=managerServer(manager,token)
server.listen(Number(listen),'127.0.0.1',()=>console.log('Development session manager ready'))
for (const signal of ['SIGINT','SIGTERM']) process.once(signal,shutdown)
