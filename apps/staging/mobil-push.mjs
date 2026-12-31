import {connect} from 'node:http2'
import {createPrivateKey,sign} from 'node:crypto'
import {z} from 'zod'
import {laden,sitzungPruefen,transaktion} from './daten.mjs'
import {fassung} from './einwilligung.mjs'
import {pruefe} from './regeln.mjs'
import lesestand from '../web/lesestand.js'

const eingabe=z.discriminatedUnion('active',[
  z.strictObject({active:z.literal(true),token:z.string().regex(/^(?:[0-9a-f]{2}){16,128}$/)}),
  z.strictObject({active:z.literal(false)})
])

// Der Sperrbildschirm erhält weder Namen noch Inhalte oder Mitgliedslinks.
// Die interne Nummer wird erst nach erneuter Anmeldung im Posteingang aufgelöst.
export const mitteilung=id=>({aps:{alert:{body:'Es gibt Neuigkeiten in MITTE.'},sound:'default'},hinweis:String(id)})

export function appleVersand({team,keyId,pem}) {
  for (const wert of [team,keyId]) pruefe(/^[A-Z0-9]{10}$/.test(wert))
  const key=createPrivateKey(pem.replaceAll('\\n','\n'))
  pruefe(key.asymmetricKeyDetails?.namedCurve==='prime256v1')
  let erstellt=0,beleg
  const kodieren=wert=>Buffer.from(JSON.stringify(wert)).toString('base64url')
  return async(token,id)=>{
    const jetzt=Math.floor(Date.now()/1000)
    if (!beleg || erstellt+3000<jetzt) {
      const inhalt=kodieren({alg:'ES256',kid:keyId})+'.'+kodieren({iss:team,iat:jetzt})
      beleg=inhalt+'.'+sign('sha256',Buffer.from(inhalt),{key,dsaEncoding:'ieee-p1363'}).toString('base64url')
      erstellt=jetzt
    }
    const verbindung=connect('https://api.push.apple.com')
    try {
      return await new Promise((resolve,reject)=>{
        verbindung.once('error',reject)
        const anfrage=verbindung.request({':method':'POST',':path':'/3/device/'+token,
          authorization:'bearer '+beleg,'apns-topic':'de.mitte.os.iphone','apns-push-type':'alert',
          'apns-priority':'10','apns-expiration':String(jetzt+3600),'apns-collapse-id':'hinweis-'+id},
          {signal:AbortSignal.timeout(8000)})
        let status,inhalt=''
        anfrage.once('error',reject)
        anfrage.once('response',kopf=>{status=kopf[':status']})
        anfrage.setEncoding('utf8')
        anfrage.on('data',teil=>{inhalt+=teil})
        anfrage.once('end',()=>{
          if (status===200) return resolve('angenommen')
          if (status===410 || (status===400 && /"(BadDeviceToken|DeviceTokenNotForTopic)"/.test(inhalt))) return resolve('entfernen')
          console.warn('APNs hat die Zustellung abgelehnt. HTTP-Status',status)
          reject(new Error('Apple hat die Mitteilung nicht angenommen.'))
        })
        anfrage.end(JSON.stringify(mitteilung(id)))
      })
    } finally { verbindung.destroy() }
  }
}

export function mobilPush(pool,senden) {
  async function anmelden(profil,daten) {
    const {active,token}=eingabe.parse(daten)
    await transaktion(pool,async db=>{
      await sitzungPruefen(db,profil)
      const {rows:[geraet]}=await db.query('SELECT sitzung FROM mitte.mobil_geraet WHERE zugriff=$1 FOR UPDATE',[profil.mobil.zugriff])
      pruefe(geraet,401)
      if (!active) return db.query('DELETE FROM mitte.mobil_push WHERE sitzung=$1',[geraet.sitzung])
      // Nach Kontowechsel darf derselbe Apple-Token keine alten Hinweise erhalten.
      await db.query('DELETE FROM mitte.mobil_push WHERE token=$1 AND sitzung<>$2',[token,geraet.sitzung])
      await db.query(`INSERT INTO mitte.mobil_push(sitzung,token,zuletzt)
        SELECT $1,$2,coalesce(max(id),0) FROM mitte.hinweis WHERE konto=$3
        ON CONFLICT(sitzung) DO UPDATE SET token=excluded.token,ab=now(),versuche=0
        WHERE mobil_push.token<>excluded.token`,[geraet.sitzung,token,profil.id])
    })
  }
  async function aktiv(profil) {
    const r=await pool.query(`SELECT 1 FROM mitte.mobil_push p JOIN mitte.mobil_geraet g USING(sitzung)
      WHERE g.zugriff=$1`,[profil.mobil.zugriff])
    return r.rowCount===1
  }
  async function zustellen() {
    // Kurze Reservierung über mehrere Prozesse hinweg. Kein DB-Lock beim Aufruf von Apple.
    const {rows}=await pool.query(`WITH naechste AS (
      SELECT p.sitzung,k.id AS konto,k.persoenlich,h.id,h.art,h.ziel FROM mitte.mobil_push p
      JOIN mitte.mobil_geraet g USING(sitzung) JOIN mitte.sitzung s ON s.kennung=g.sitzung
      JOIN mitte.konto k ON k.id=s.konto
      CROSS JOIN LATERAL (SELECT id,art,ziel FROM mitte.hinweis WHERE konto=k.id AND id>p.zuletzt
        AND status<>'gesperrt' AND zeit>now()-interval '1 hour' AND art NOT IN ('tagesrueckblick','wochenrueckblick')
        ORDER BY id LIMIT 1) h
      WHERE p.ab<=now() AND g.ursprung='https://mitte.de' AND NOT s.testbetrieb AND s.bis>now()
        AND k.aktiv AND k.generation=g.generation AND k.teilnahme->'meinungen'->-1 @> $1::jsonb
      ORDER BY p.ab LIMIT 12 FOR UPDATE OF p SKIP LOCKED)
      UPDATE mitte.mobil_push p SET ab=now()+interval '60 seconds'
        FROM naechste n WHERE n.sitzung=p.sitzung RETURNING p.token,p.ab::text AS reserviert,n.*`,[{aktiv:true,fassung}])
    // Gleicher Einzel- und Gruppenlesestand wie auf dem Desktop, pro Konto nur einmal.
    const eingang=new Map()
    async function neu(h) {
      if (h.art!=='direkt') return lesestand.istNeuHinweis(h,h)
      if (!eingang.has(h.konto)) eingang.set(h.konto,laden(pool,{id:h.konto},null,undefined,true))
      const {post}=await eingang.get(h.konto)
      return post.some(m=>h.ziel==='nachrichten?nachricht='+m.id)
    }
    await Promise.all(rows.map(async h=>{
      // Die exakte Reservierung schützt auch eine Neuanmeldung mit demselben Token.
      const werte=[h.sitzung,h.token,h.reserviert]
      const bedingung='sitzung=$1 AND token=$2 AND ab=$3'
      let status
      try {
        if (await neu(h)) status=await senden(h.token,h.id)
        else status='ueberspringen'
      } catch {
        await pool.query(`UPDATE mitte.mobil_push SET versuche=versuche+1,
          ab=now()+least(600,10*power(2,least(6,versuche)))*interval '1 second'
          WHERE ${bedingung}`,werte)
        return
      }
      // Bei verloren gegangener DB-Antwort nur die idempotente Bestätigung wiederholen.
      const bestaetigen=()=>status==='entfernen'
        ?pool.query('DELETE FROM mitte.mobil_push WHERE '+bedingung,werte)
        :pool.query('UPDATE mitte.mobil_push SET zuletzt=greatest(zuletzt,$4),ab=now(),versuche=0 WHERE '+bedingung,[...werte,h.id])
      await bestaetigen().catch(bestaetigen)
    }))
  }
  return {anmelden,aktiv,zustellen}
}
