import { contactChange, contactFields, contactMatches } from './contact.mjs'
import { randomBytes } from 'node:crypto'
import sharp from 'sharp'

// Registration and account use the same size limit for photos.
export async function profileForm(req) {
  const type=req.headers['content-type']||''
  const parts=[]
  let size=0
  for await (const part of req) {
    size+=part.length
    if (size>11*1024*1024) throw Object.assign(new RangeError(),{status:413})
    parts.push(part)
  }
  try {
    const fields=await new Response(Buffer.concat(parts),{headers:{'content-type':type}}).formData()
    for (const [field,value] of fields) if (field!=='foto' && typeof value!=='string') throw new TypeError()
    return fields
  } catch {
    throw Object.assign(new Error('Formular ungültig'),{status:400})
  }
}

export function profileFields(fields,esc) {
  return `<div class="profilfelder">
    <label class="fotowahl" for="profilbild">
      <span class="fotokreis"><img alt="" hidden><span>+</span></span>
      <span><strong>Profilbild auswählen</strong><span>JPEG, PNG oder WebP · bis 10 MB</span></span>
      <input id="profilbild" name="foto" type="file" accept="image/jpeg,image/png,image/webp" data-1p-ignore required>
    </label>
    <label for="wohnort">Ort</label>
    <input id="wohnort" name="ort" autocomplete="address-level2" placeholder="Stadt oder Region" data-grenze="60" required value="${esc(fields.ort||'')}">
    <label for="beitrag">Wo möchtest du unterstützen? <span>Optional</span></label>
    <textarea id="beitrag" name="beitrag" rows="2" data-grenze="300" data-1p-ignore placeholder="Zum Beispiel bei der Recherche oder beim Testen">${esc(fields.beitrag||'')}</textarea>
    <p>Bild, Ort und dein Beitrag sind für alle Mitglieder sichtbar. Dein Foto erscheint auch in E-Mails zu deinen Beiträgen.</p>
  </div><script src="/os/profile-image.js" defer></script>`
}

export async function checkProfile({ort: place,beitrag: post='',foto: photo}) {
  if (typeof place!=='string' || !place.trim() || place.length>60) return {fehler:'Bitte gib deine Stadt oder Region an.'}
  if (typeof post==='string') post=post.replaceAll('\r\n','\n')
  if (typeof post!=='string' || post.length>300) return {fehler:'Dein Beitrag darf höchstens 300 Zeichen lang sein.'}
  const image=await checkPhoto(photo)
  return image.fehler?image:{ort:place.trim(),beitrag:post.trim(),puffer:image.puffer}
}

const allowed=['ort','foto','alterOrt','altesFoto','beitrag','alterBeitrag',...contactFields.flatMap(k=>[k,'bisher-'+k])]

// Only compare changed fields. A new photo and a new location may cross each other.
export async function profileChange(req) {
  const fields=await profileForm(req)
  const {ort: place,foto: photo,alterOrt: oldPlace,altesFoto: oldPhoto,beitrag: post,alterBeitrag: oldPost}=Object.fromEntries(fields)
  const names=[...fields.keys()]
  if (names.some(k=>/^webseite/.test(k) && !contactFields.includes(k))) return {fehler:'Du kannst höchstens zwei weitere Websites angeben.'}
  const contact=contactChange(Object.fromEntries(fields))
  if (contact.fehler) return contact
  if (new Set(names).size!==names.length || names.some(k=>!allowed.includes(k)) ||
      (place===undefined && post===undefined && !photo && !contact.neu)) return {fehler:'Bitte prüfe deine Profilangaben.'}
  if (place!==undefined && (!place.trim() || place.length>60 || typeof oldPlace!=='string')) {
    return {fehler:'Gib eine Stadt oder Region mit höchstens 60 Zeichen an.'}
  }
  const change={ort:place?.trim(),alterOrt: oldPlace,kontakt:contact.neu && contact}
  if (post!==undefined) {
    const input=post.replaceAll('\r\n','\n')
    if (input.length>300 || typeof oldPost!=='string') return {fehler:'Bitte prüfe deinen Beitrag. Es sind bis zu 300 Zeichen möglich.'}
    change.beitrag=input.trim()
    change.alterBeitrag=oldPost.replaceAll('\r\n','\n')
  }
  if (photo!==undefined) {
    if (typeof oldPhoto!=='string') return {fehler:'Bitte lade das Profil neu.'}
    const image=await checkPhoto(photo)
    if (image.fehler) return image
    change.altesFoto=oldPhoto
    change.foto={id:randomBytes(8).toString('hex'),format:'image/jpeg',puffer:image.puffer}
  }
  return change
}

export function profileMatches(previous,change) {
  return (change.ort===undefined || change.alterOrt===(previous.ort||'')) &&
    (change.beitrag===undefined || change.alterBeitrag===(previous.beitrag||'')) &&
    (!change.foto || change.altesFoto===(previous.foto||'')) &&
    (!change.kontakt || contactMatches(previous.kontakt,change.kontakt))
}

export async function checkPhoto(photo) {
  if (!photo?.size || photo.size>10*1024*1024) return {fehler:'Bitte wähle ein Profilbild mit höchstens 10 MB aus.'}
  try {
    const image=sharp(Buffer.from(await photo.arrayBuffer()),{limitInputPixels:50000000})
    const {format}=await image.metadata()
    if (!['jpeg','png','webp'].includes(format)) return {fehler:'Bitte wähle ein JPEG-, PNG- oder WebP-Bild.'}
    // Uniform format without metadata or original file names.
    const buffer=await image.rotate().resize(256,256).flatten({background:'#faf7ef'}).jpeg({quality:86}).toBuffer()
    return {puffer: buffer}
  } catch {
    return {fehler:'Das Profilbild konnte nicht gelesen werden. Bitte wähle ein anderes Bild.'}
  }
}
