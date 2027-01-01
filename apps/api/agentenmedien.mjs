import { formatPasst } from './medien.mjs'

// Nur diese vier Dateien aus der privaten VM übernehmen, keine fremden URLs,
// Skripte oder vom Agenten gewählten Pfade. Ausgaben der Befehle sind begrenzt.
const formate={
  'vorher.png':['image/png',512*1024],
  'nachher.png':['image/png',512*1024],
  'vorher.mp4':['video/mp4',2*1024*1024],
  'nachher.mp4':['video/mp4',2*1024*1024]
}
export const medienPruefen=`set -eu
if [ -d mitte-aufnahme ] && [ ! -L mitte-aufnahme ]; then
  cd mitte-aufnahme
  for datei in ${Object.keys(formate).join(' ')}; do
    if [ -f "$datei" ] && [ ! -L "$datei" ]; then stat --printf='%n %s\\n' -- "$datei"; fi
  done
fi`

export async function agentenmedien(befehl) {
  const medien={}
  let unvollstaendig=false
  try {
    const liste=(await befehl(medienPruefen)).trim()
    if (!liste) return {}
    const dateien=new Map(liste.split('\n').map(zeile=>zeile.split(' ')))
    for (const [name,[format,grenze]] of Object.entries(formate)) {
      if (!dateien.has(name)) continue
      const groesse=Number(dateien.get(name))
      if (!Number.isSafeInteger(groesse) || groesse<1 || groesse>grenze) {
        unvollstaendig=true
        continue
      }
      const teile=[]
      for (let i=0;i*131072<groesse;i++) {
        const ausgabe=await befehl(`dd if=mitte-aufnahme/${name} bs=131072 skip=${i} count=1 status=none | base64 -w 0`)
        const teil=Buffer.from(ausgabe,'base64')
        if (teil.length!==Math.min(groesse-i*131072,131072)) throw new Error()
        teile.push(teil)
      }
      const datei=Buffer.concat(teile)
      if (await formatPasst(format,datei)) medien[name]=datei.toString('base64')
      else unvollstaendig=true
    }
  } catch { unvollstaendig=true }
  return {...Object.keys(medien).length>0 && {medien,vorschau:true},...unvollstaendig && {medienfehler:true}}
}
