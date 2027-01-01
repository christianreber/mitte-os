import {randomUUID} from 'node:crypto'
import pg from 'pg'
import {openStore} from '../apps/development/store.mjs'

// A disposable, separate database in the existing socket-only test cluster.
export async function pilotDatabase(t) {
  const socket=process.env.MITTE_TEST_SOCKET
  if (!socket?.startsWith('/')) throw new Error('Expected an isolated PostgreSQL test socket')
  const port=Number(process.env.MITTE_TEST_PORT||5432),user=process.env.USER
  const database='mitte_development_'+randomUUID().replaceAll('-','')
  const client=new pg.Client({host:socket,port,user,database:'postgres'})
  await client.connect()
  await client.query('CREATE DATABASE '+database)
  t.after(async()=>{
    try { await client.query('DROP DATABASE '+database) }
    finally { await client.end() }
  })
  return ()=>openStore({socket,port,user,database,onDisconnect:error=>{throw error}})
}
