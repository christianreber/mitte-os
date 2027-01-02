// Optional contact details in the profile. Both services check and store them by the same rules.
const networks={
  instagram:{titel:'Instagram',host:/^(?:www\.|m\.)?instagram\.com$/,name:/^(?!\.+$)[a-z0-9._]{1,30}$/i,basis:'https://www.instagram.com/'},
  x:{titel:'X',host:/^(?:www\.|mobile\.)?(?:x|twitter)\.com$/,name:/^[a-z0-9_]{1,15}$/i,basis:'https://x.com/'},
  linkedin:{titel:'LinkedIn',host:/^(?:[a-z]{2,3}\.)?linkedin\.com$/,name:/^[\p{L}\p{N}_-]{1,100}$/u,
    basis:'https://www.linkedin.com/',bereiche:['in','company','school']},
  crunchbase:{titel:'Crunchbase',host:/^(?:www\.)?crunchbase\.com$/,name:/^[\p{L}\p{N}_-]{1,100}$/u,
    basis:'https://www.crunchbase.com/',bereiche:['person','organization']},
  github:{titel:'GitHub',host:/^(?:www\.)?github\.com$/,name:/^[a-z0-9][a-z0-9-]{0,38}$/i,basis:'https://github.com/'}
}
export const contactFields=[...Object.keys(networks),'telefon','kontaktmail','webseite1','webseite2']

// Without a scheme, https applies. Other schemes such as "javascript:" and addresses with credentials are
// excluded.
function address(input) {
  const target=URL.parse(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(input)?input:'https://'+input)
  return target && ['http:','https:'].includes(target.protocol) && !target.username && !target.password &&
    /^[^.]+(?:\.[^.]+)*\.[a-z][a-z0-9-]+$/.test(target.hostname) ? target : null
}

// A name like "@kim" becomes the full address. The same spelling without a query string is always stored.
function networkAddress({host,name,basis: base,bereiche: areas},input) {
  let parts
  if (input.includes('/')) {
    const target=address(input)
    if (!target || target.port || !host.test(target.hostname)) return null
    try { parts=target.pathname.split('/').filter(Boolean).map(decodeURIComponent) } catch { return null }
  } else {
    if (host.test(input.toLowerCase())) return null
    parts=[...(areas?[areas[0]]:[]),input]
  }
  const area=areas?parts.shift():''
  const identifier=parts[0]?.replace(/^@/,'')
  // Posts and other subpages are not a profile.
  if ((areas && !areas.includes(area)) || parts.length!==1 || !name.test(identifier)) return null
  return base+(area && area+'/')+encodeURIComponent(identifier)
}

function checkContact(field,input) {
  const value=input.trim()
  if (!value) return {wert: value}
  if (Object.hasOwn(networks,field)) {
    const network=networks[field]
    // A single letter can take up to twelve characters in the stored web address. The decoded
    // profile name is still subject to the network's own limit.
    const target=value.length<=2048 && networkAddress(network,value)
    return target?{wert:target}:{fehler:`Gib bei ${network.titel} deinen Profilnamen oder den Link zu deinem Profil auf ${new URL(network.basis).hostname.replace('www.','')} an.`}
  }
  if (field==='telefon') {
    const digits=value.replace(/\D/g,'').length
    return value.length<=30 && /^\+?[\d ()/.-]+$/.test(value) && digits>=5 && digits<=15
      ?{wert: value}:{fehler:'Gib eine Telefonnummer mit 5 bis 15 Ziffern an, zum Beispiel +49 30 1234567.'}
  }
  if (field==='kontaktmail') return value.length<=254 && /^[^\s@<>"(),:;\\[\]]+@[^\s@<>"(),:;\\[\]/?#%&]+\.[^\s@<>"(),:;\\[\]/?#%&.]+$/.test(value)
    ?{wert: value}:{fehler:'Gib eine gültige E-Mail-Adresse für den Kontakt an.'}
  const target=value.length<=200 && address(value)
  return target && target.href.length<=200?{wert:target.href}:{fehler:'Gib für jede Website einen Link mit http:// oder https:// und höchstens 200 Zeichen an.'}
}

// Every changed field comes with its previous value. Missing fields stay unchanged, empty ones are removed.
export function contactChange(fields) {
  const fresh={}
  const previous={}
  for (const field of contactFields) {
    if (fields[field]===undefined) continue
    const old=fields['bisher-'+field]
    if (typeof fields[field]!=='string' || typeof old!=='string') return {fehler:'Bitte lade das Profil neu.'}
    const {wert: value,fehler: error}=checkContact(field,fields[field])
    if (error) return {fehler: error}
    fresh[field]=value
    previous[field]=old
  }
  return Object.keys(fresh).length?{neu: fresh,bisher: previous}:{}
}

export const contactMatches=(contact,{neu: fresh,bisher: previous})=>Object.keys(fresh).every(field=>previous[field]===(contact?.[field]||''))

export const supplementContact=(contact,fresh)=>Object.fromEntries(
  Object.entries({...contact,...fresh}).filter(([,value])=>value))
