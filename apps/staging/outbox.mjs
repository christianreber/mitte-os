import sharp from 'sharp'
import { notificationMail } from '../api/account-mails.mjs'
import { noticeMail } from '../api/notice-mail.mjs'
import { excerpt } from '../api/mail-content.mjs'
import { deliverRecap } from './recap.mjs'
import { selection, digestMail } from '../api/digest-mail.mjs'
import { instantMail } from '../api/personal.mjs'

// Use only the current profile photo. Do not create a public image address. For
// consecutive recipients, one downscaling per image is enough.
async function portrait(storage,path,cache) {
  if (!path || !storage) return
  if (cache.has(path)) return cache.get(path)
  try {
    const image=await sharp(await storage.lesen(path)).rotate().resize(88,88).jpeg({quality:82}).toBuffer()
    if (cache.size>=24) cache.delete(cache.keys().next().value)
    cache.set(path,image)
    return image
  } catch {
    // If an image is missing, the mail shows the initials.
    return undefined
  }
}

// Read the text and deletion status of all affected comments from the same
// state.
const areas={aufgabe:'aufgaben',frage:'fragen',wissen:'dokumente',feedback:'feedback'}
async function readComments(pool,targets) {
  const list=targets.map(target=>{
    const [path,search]=target.split('?'), [page,id]=path.split('/')
    return {ziel: target,bereich:areas[page],id,nr:Number(new URLSearchParams(search).get('kommentar'))}
  }).filter(z=>z.bereich && z.nr)
  if (!list.length) return new Map()
  const {rows}=await pool.query(`SELECT z.ziel, to_jsonb(e)->'geloescht' @> to_jsonb(z.nr) AS geloescht,
      coalesce(e.inhalt->'beitraege',e.inhalt->'kommentare')->(z.nr-1)->>'inhalt' AS inhalt
    FROM jsonb_to_recordset($1::jsonb) AS z(ziel text,bereich text,id uuid,nr int)
    JOIN mitte.eintrag e ON e.bereich=z.bereich AND e.id=z.id`,[JSON.stringify(list)])
  return new Map(rows.map(k=>[k.ziel,k]))
}

export async function deletedTargets(pool,targets) {
  const comments=await readComments(pool,targets)
  return new Set(targets.filter(target=>comments.get(target)?.geloescht))
}

// Read settings, read state, and names only at send time, because up to half an hour lies in between.
async function deliverCollection(pool,delivery,origin,h) {
  const {rows:[receiver]}=await pool.query(`SELECT COALESCE(persoenlich,'{}'::jsonb) AS persoenlich
    FROM mitte.konto WHERE id=$1 AND mail=$2 AND aktiv AND uid IS NOT NULL`,[h.konto,h.mail])
  if (!receiver) return 'gesperrt'
  const {sammlung: collection}=h.kontext
  const {rows}=await pool.query('SELECT id,name FROM mitte.konto WHERE aktiv AND uid IS NOT NULL AND id=ANY($1::int[])',
    [collection.ereignisse.map(e=>e.kontext.autor)])
  const {persoenlich: personal}=receiver, names=new Map(rows.map(k=>[k.id,k.name]))
  const isOpen=selection(collection,names,kind=>instantMail(kind,personal),personal||{})
  const comments=await readComments(pool,isOpen.ereignisse.map(e=>e.ziel))
  isOpen.ereignisse=isOpen.ereignisse.filter(e=>!comments.get(e.ziel)?.geloescht)
  if (!isOpen.ereignisse.length) return 'gesperrt'
  // Someone who corrects a comment should not be quoted with the earlier revision.
  for (const e of isOpen.ereignisse) {
    const content=comments.get(e.ziel)?.inhalt
    if (content) e.kontext={...e.kontext,...excerpt(content)}
  }
  // If only one news item remains, exactly that one gets the detailed template.
  if (isOpen.ereignisse.length===1 && !isOpen.weitere) return isOpen.ereignisse[0]
  const letter=digestMail(origin,isOpen,names)
  await delivery.senden(h.mail,letter.titel,letter.text,letter.html,{hinweis:true})
  return 'versandt'
}

async function deliver(pool,delivery,origin,storage,h,cache) {
  if (!h.mail || !delivery.erlaubt(h.mail)) return 'gesperrt'
  if (h.art==='tagesrueckblick' || h.art==='wochenrueckblick') {
    return deliverRecap(pool,delivery,origin,h,path=>portrait(storage,path,cache))
  }
  if (h.kontext?.sammlung) {
    const remainder=await deliverCollection(pool,delivery,origin,h)
    if (typeof remainder==='string') return remainder
    h={...h,...remainder}
  }
  const context=h.kontext
  let letter,photo
  if (context) {
    const {rows:[person]}=await pool.query(`SELECT k.name,b.pfad FROM mitte.konto k
      LEFT JOIN mitte.eintrag p ON p.bereich='profil' AND p.autor=k.id
      LEFT JOIN mitte.bild b ON b.bereich=p.bereich AND b.eintrag=p.id AND b.id=p.inhalt->>'foto'
      WHERE k.aktiv AND k.uid IS NOT NULL AND k.id=$1`,[context.autor])
    if (!person) return 'gesperrt'
    photo=await portrait(storage,person.pfad,cache)
    // For direct messages, the queue contains only the IDs. Check
    // recipient and preview afresh on a retry too.
    const direct=h.art==='direkt'
    const {rows:[receiver]}=await pool.query(`SELECT k.name,COALESCE(k.persoenlich->'mail','{}'::jsonb) AS einstellungen,k.persoenlich->'stumm' AS stumm,
      e.weitere IS NOT NULL AS gruppe,CASE WHEN k.mailvorschau IS NOT FALSE THEN e.inhalt->>'inhalt' END AS inhalt
      FROM mitte.konto k LEFT JOIN mitte.eintrag e ON e.bereich='nachrichten' AND e.id=$3
        AND (e.empfang=k.id OR k.id=ANY(e.weitere)) AND e.autor=$4
      WHERE k.id=$1 AND k.mail=$2 AND k.aktiv AND k.uid IS NOT NULL AND ($3::uuid IS NULL OR e.id IS NOT NULL)`,
      [h.konto,h.mail,direct?context.nachricht:null,context.autor])
    if (!receiver || (direct && !context.nachricht)) return 'gesperrt'
    if (!instantMail(h.art,{mail:receiver.einstellungen})) return 'gesperrt'
    if (h.art==='antwort' && h.ziel.startsWith('frage/') && receiver.stumm?.includes(h.ziel.slice(6).split('?')[0])) return 'gesperrt'
    const data={...context,name:person.name,foto: photo}
    if ((await deletedTargets(pool,[context.sammelziel??h.ziel])).size) {
      // A digest mail still announces earlier mentions but no longer quotes the deleted text.
      if (!(context.anzahl>1)) return 'gesperrt'
      delete data.text
      delete data.anhang
    }
    if (direct) Object.assign(data,{gruppe:receiver.gruppe},receiver.inhalt?excerpt(receiver.inhalt):
      {text:'Du hast eine neue Nachricht. Öffne dein Gespräch in MITTE OS, um sie zu lesen.'})
    letter=noticeMail(origin,{...h,empfaenger:receiver.name},data)
  } else {
    // Jobs saved before the switch have no context.
    letter=notificationMail(origin,h.art,h.ziel)
  }
  await delivery.senden(h.mail,letter.titel,letter.text,letter.html,{hinweis:true,foto: photo})
  return 'versandt'
}

// The change and its send job are saved together. A restart must
// not lose jobs already saved.
export function outbox(pool,delivery,origin,storage) {
  let run,again
  async function clear() {
    const cache=new Map()
    do {
      again=false
      const {rows}=await pool.query(`UPDATE mitte.hinweis h SET versuche=versuche+1, ab=now()+interval '3 minutes'
        WHERE id=(SELECT id FROM mitte.hinweis WHERE status='offen' AND ab<=now()
          ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING h.*,(SELECT mail FROM mitte.konto WHERE id=h.konto AND aktiv AND uid IS NOT NULL) AS mail`)
      const h=rows[0]
      if (!h) continue
      again=true
      let status
      try {
        status=await deliver(pool,delivery,origin,storage,h,cache)
      } catch {
        status=h.kontext?.wochenvorschau || h.versuche>=5?'fehlgeschlagen':'offen'
        console.error('E-Mail-Versuch fehlgeschlagen',h.id,h.versuche)
      }
      await pool.query(`UPDATE mitte.hinweis SET status=$2,ab=now()+interval '30 seconds'*versuche,
        kontext=CASE WHEN $2='offen' THEN kontext END
        WHERE id=$1 AND versuche=$3`,[h.id,status,h.versuche])
    } while (again)
  }
  function trigger() {
    again=true
    run??=clear().catch(()=>console.error('Postausgang nicht erreichbar')).finally(()=>{run=null})
    return run
  }
  trigger.warten=()=>run
  return trigger
}
