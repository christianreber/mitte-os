import pg from 'pg'

const changeConnection=`INSERT INTO development_connections(owner,revision,expires) VALUES($1,1,$2)
  ON CONFLICT(owner) DO UPDATE SET revision=development_connections.revision+1,expires=$2,updated=now()
  RETURNING owner`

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
        session_id uuid REFERENCES development_sessions(id) ON DELETE CASCADE,
        PRIMARY KEY (actor,operation)
      );
      ALTER TABLE development_operations ALTER COLUMN session_id DROP NOT NULL;
      ALTER TABLE development_operations ADD COLUMN IF NOT EXISTS created timestamptz NOT NULL DEFAULT now();
      CREATE TABLE IF NOT EXISTS development_connections (
        owner uuid PRIMARY KEY, revision integer NOT NULL CHECK (revision>0),
        expires timestamptz, updated timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS development_previews (
        session_id uuid PRIMARY KEY REFERENCES development_sessions(id) ON DELETE CASCADE,
        checksum text NOT NULL, mobile text NOT NULL, desktop text NOT NULL
      );
      CREATE TABLE IF NOT EXISTS development_channel (
        singleton boolean PRIMARY KEY CHECK (singleton), data jsonb NOT NULL
      );
      INSERT INTO development_channel VALUES(true,'{"revision":0,"history":[]}'::jsonb) ON CONFLICT DO NOTHING`)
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
    async connection(actor) {
      return (await client.query('SELECT revision,expires FROM development_connections WHERE owner=$1',[actor])).rows[0]
    },
    // The test provider has no secrets. A revision identifies a particular
    // permission, never a credential. A retry cannot reopen a revoked grant.
    async setConnection({actor,id,fingerprint},expires) {
      await client.query(`WITH changed AS (${changeConnection})
        INSERT INTO development_operations(actor,operation,fingerprint) SELECT owner,$3,$4 FROM changed`,
        [actor,expires,id,fingerprint])
    },
    async revokeAbsent(actors) {
      await client.query(`UPDATE development_connections SET revision=revision+1,expires=NULL,updated=now()
        WHERE expires IS NOT NULL AND NOT (owner=ANY($1::uuid[]))`,[actors])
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
    async building() {
      const result=await client.query("SELECT data FROM development_sessions WHERE data#>>'{build,status}'='building'")
      return result.rows.map(row=>row.data)
    },
    async invalidShares(actors) {
      const result=await client.query(`SELECT data FROM development_sessions
        WHERE jsonb_array_length(data->'sharedWith')>0 AND
          (NOT (owner=ANY($1::uuid[])) OR NOT (data->'sharedWith' <@ to_jsonb($1::uuid[])))`,[actors])
      return result.rows.map(row=>row.data)
    },
    async image(id,device) {
      return (await client.query(`SELECT checksum, CASE WHEN $2='mobile' THEN mobile ELSE desktop END AS image
        FROM development_previews WHERE session_id=$1`,[id,device])).rows[0]
    },
    async channel() {
      return (await client.query('SELECT data FROM development_channel WHERE singleton')).rows[0].data
    },
    async resetChannel(channel) {
      await client.query('UPDATE development_channel SET data=$1 WHERE singleton',[channel])
    },
    async save(session,operation,{channel,images,connectUntil}={}) {
      session.updatedAt=new Date().toISOString()
      // A first send may explicitly grant the scripted model. Roll it back
      // with the queued session if either the insert or the retry key fails.
      if (connectUntil) return client.query(`WITH changed AS (${changeConnection}),
        saved AS (INSERT INTO development_sessions(id,owner,data) SELECT $5,owner,$6 FROM changed RETURNING id,owner)
        INSERT INTO development_operations(actor,operation,fingerprint,session_id) SELECT owner,$3,$4,id FROM saved`,
        [operation.actor,connectUntil,operation.id,operation.fingerprint,session.id,session])
      const args=[session.id,session.owner,session]
      // Commit the state and retry key together, including on the very first write.
      const upsert=`INSERT INTO development_sessions(id,owner,data) VALUES($1,$2,$3)
        ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated=now()`
      // Screenshots are never loaded during polling. Publish the pair and
      // the ready state together, or neither if validation or storage fails.
      if (images) return client.query(`WITH saved AS (${upsert} RETURNING id)
        INSERT INTO development_previews(session_id,checksum,mobile,desktop) SELECT id,$4,$5,$6 FROM saved`,
        [...args,images.checksum,images.mobile,images.desktop])
      if (!operation) return client.query(upsert,args)
      return client.query(`WITH saved AS (${upsert} RETURNING id),
        release AS (UPDATE development_channel SET data=$7::jsonb WHERE singleton AND $7::jsonb IS NOT NULL)
        INSERT INTO development_operations(actor,operation,fingerprint,session_id) SELECT $4,$5,$6,id FROM saved`,
        [...args,operation.actor,operation.id,operation.fingerprint,channel??null])
    },
    async expire() {
      await client.query(`DELETE FROM development_sessions WHERE created < now()-interval '24 hours'
        AND data->>'status' NOT IN ('queued','running','stopping')
        AND data#>>'{build,status}' IS DISTINCT FROM 'building'`)
      await client.query(`DELETE FROM development_operations WHERE session_id IS NULL AND created < now()-interval '24 hours'`)
      await client.query(`DELETE FROM development_connections WHERE updated < now()-interval '24 hours'
        AND NOT EXISTS(SELECT 1 FROM development_sessions WHERE owner=development_connections.owner)`)
    },
    close:()=>client.end()
  }
}
