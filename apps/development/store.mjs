import pg from 'pg'

// A single scheduler owns this private pilot database. Never fall back to the
// application pool, DATABASE_URL, a network connection or an implicit database.
export async function openStore({socket,port,user,database='mitte_development',onDisconnect}) {
  if (!socket?.startsWith('/') || !Number.isInteger(port) || !user ||
      !/^mitte_development(?:_[0-9a-f]{32})?$/.test(database)) throw new Error('Expected an isolated development database')
  const client=new pg.Client({host:socket,port,user,database,statement_timeout:5000,connectionTimeoutMillis:5000})
  client.on('error',onDisconnect)
  await client.connect()
  try {
    const {rows:[info]}=await client.query(`SELECT current_database() AS name, current_setting('listen_addresses') AS listen,
      pg_try_advisory_lock(588310) AS locked, to_regnamespace('mitte') AS application`)
    if (info.name!==database || info.listen || info.application || !info.locked) throw new Error('Expected an exclusive local development database')
    await client.query(`
      CREATE TABLE IF NOT EXISTS development_sessions (
        id uuid PRIMARY KEY, owner uuid NOT NULL, created timestamptz NOT NULL DEFAULT now(),
        updated timestamptz NOT NULL DEFAULT now(), data jsonb NOT NULL
      );
      CREATE TABLE IF NOT EXISTS development_operations (
        actor uuid NOT NULL, operation uuid NOT NULL, fingerprint text NOT NULL,
        session_id uuid NOT NULL REFERENCES development_sessions(id) ON DELETE CASCADE,
        PRIMARY KEY (actor,operation)
      )`)
  } catch (error) {
    await client.end()
    throw error
  }
  return {
    async read(id) {
      return (await client.query('SELECT data FROM development_sessions WHERE id=$1',[id])).rows[0]?.data
    },
    async operation(actor,id) {
      return (await client.query('SELECT * FROM development_operations WHERE actor=$1 AND operation=$2',[actor,id])).rows[0]
    },
    async list(actor) {
      const result=await client.query(`SELECT data FROM development_sessions
        WHERE owner=$1::uuid OR (data->'sharedWith') ? $2 ORDER BY updated DESC`,[actor,actor])
      return result.rows.map(row=>row.data)
    },
    async active() {
      const result=await client.query("SELECT data FROM development_sessions WHERE data->>'status' IN ('queued','running','stopping')")
      return result.rows.map(row=>row.data)
    },
    async save(session,operation) {
      session.updatedAt=new Date().toISOString()
      const args=[session.id,session.owner,session]
      // Commit the state and retry key together, including on the very first write.
      const upsert=`INSERT INTO development_sessions(id,owner,data) VALUES($1,$2,$3)
        ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=now()`
      if (!operation) return client.query(upsert,args)
      return client.query(`WITH saved AS (${upsert} RETURNING id)
        INSERT INTO development_operations(actor,operation,fingerprint,session_id) SELECT $4,$5,$6,id FROM saved`,
        [...args,operation.actor,operation.id,operation.fingerprint])
    },
    async expire() {
      await client.query(`DELETE FROM development_sessions WHERE created < now()-interval '24 hours'
        AND data->>'status' NOT IN ('queued','running','stopping')`)
    },
    close:()=>client.end()
  }
}
