// Erzeugt beide Töne im Browser. Ohne vorherigen Klick auf der Seite bleibt der Browser stumm.
const klingelton=(()=>{
  function note(kontext,ziel,hoehe,beginn,dauer,laut) {
    const ton=kontext.createOscillator(),pegel=kontext.createGain()
    ton.frequency.value=hoehe
    pegel.gain.setValueAtTime(0,beginn)
    pegel.gain.linearRampToValueAtTime(laut,beginn+.02)
    pegel.gain.setValueAtTime(laut,beginn+dauer-.08)
    pegel.gain.linearRampToValueAtTime(0,beginn+dauer)
    ton.connect(pegel).connect(ziel)
    ton.start(beginn)
    ton.stop(beginn+dauer)
  }
  // Alles im Voraus planen, weil Browser wiederholte Aufrufe im Hintergrund bremsen.
  function planen(kontext,eingehend) {
    const jetzt=kontext.currentTime+.05
    for (let t=0;t<45;t+=eingehend?3:5) {
      if (eingehend) [659,784,988,784].forEach((hoehe,i)=>note(kontext,kontext.destination,hoehe,jetzt+t+i*.2,.28,.09))
      else note(kontext,kontext.destination,425,jetzt+t,1,.03)
    }
  }
  // Liefert die Funktion zum Beenden. Bei mehreren Tabs klingelt nur einer.
  return function starten(eingehend) {
    let kontext,freigeben
    const ende=new Promise(resolve=>{freigeben=resolve})
    let beendet=false
    try {
      kontext=new AudioContext()
      kontext.resume().then(async()=>{
        if (beendet) return
        if (!eingehend || !navigator.locks) return planen(kontext,eingehend)
        await navigator.locks.request('mitte-klingelton',{ifAvailable:true},schloss=>{
          if (!schloss || beendet) return
          planen(kontext,true)
          return ende
        })
      }).catch(()=>{})
    } catch { /* Ohne Tonausgabe bleibt der sichtbare Hinweis. */ }
    return ()=>{
      if (beendet) return
      beendet=true
      freigeben()
      kontext?.close().catch(()=>{})
    }
  }
})()
