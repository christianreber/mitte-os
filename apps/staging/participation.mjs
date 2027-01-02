import {checkSession,transaction} from './data.mjs'
import {assertThat} from './rules.mjs'
import {z} from 'zod'
import {revision,wording,effective,checkAccess} from './consent.mjs'
export {revision,wording}
export function participationFields() {
  return `<label class="teilnahme-wahl"><input type="checkbox" name="regeln" value="${revision}" required>
    <span>Ich akzeptiere die <a target="_blank" rel="noopener" href="/teilnahme/">Teilnahmeregeln</a>. Die <a href="/datenschutz/" target="_blank" rel="noopener">Datenschutzhinweise</a> habe ich gelesen.</span></label>
    <label class="teilnahme-wahl"><input type="checkbox" name="meinungen" value="${revision}" required>
    <span>${wording} Für den Arbeitsbereich ist diese Einwilligung erforderlich. Du kannst sie jederzeit unter „Sicherheit“ oder per E-Mail widerrufen. Danach bleiben Kontosicherheit, Kontolöschung und Abmeldung zugänglich.</span></label>`
}

const entry=active=>({fassung: revision,aktiv: active,zeit:new Date().toISOString()})
export function onSignIn(fields) {
  return {regeln:{fassung: revision,zeit:new Date().toISOString()},meinungen:fields.meinungen===revision?[entry(true)]:[]}
}

export function changeParticipation(pool,profile,input) {
  return transaction(pool,async db=>{
    assertThat(!profile.freigabe,403)
    await db.query('SELECT version FROM mitte.stand FOR UPDATE')
    await checkSession(db,profile)
    if (input?.aktion==='widerruf-geprueft') {
      assertThat(profile.verwaltung,403)
      await checkAccess(db,profile)
      const w=z.strictObject({aktion:z.literal('widerruf-geprueft'),konto:z.int().positive(),zeit:z.iso.datetime(),bestaetigt:z.literal(true)}).parse(input)
      const r=await db.query(`UPDATE mitte.konto SET teilnahme=teilnahme-'offen' WHERE id=$1 AND teilnahme->>'offen'=$2`,[w.konto,w.zeit])
      assertThat(r.rowCount,409)
      await db.query('UPDATE mitte.stand SET version=version+1')
      return {erledigt:true}
    }
    const f=z.strictObject({fassung:z.literal(revision),aktiv:z.boolean(),bisher:z.string().nullable()}).parse(input)
    const {rows:[k]}=await db.query('SELECT teilnahme FROM mitte.konto WHERE id=$1 FOR UPDATE',[profile.id])
    const previous=k.teilnahme?.meinungen??[]
    assertThat((previous.at(-1)?.zeit??null)===f.bisher && (f.aktiv?!effective(previous.at(-1)):previous.at(-1)?.aktiv===true),409)
    const fresh=entry(f.aktiv)
    const participation={...k.teilnahme,meinungen:[...previous,fresh]}
    // A later consent does not settle the check of earlier content.
    if (!fresh.aktiv) participation.offen=fresh.zeit
    await db.query('UPDATE mitte.konto SET teilnahme=$2 WHERE id=$1',[profile.id,participation])
    await db.query('UPDATE mitte.stand SET version=version+1')
    return fresh
  })
}
