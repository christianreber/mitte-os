const {suchanfrage: searchQuery,suchrang: searchRank,suchfolge: searchSequence,fundstelle: matchPosition}=(()=>{
  // "König" and "Koenig" are equal in search. Other accents, as in "René", are dropped.
  const transliteration={ä:'ae',ö:'oe',ü:'ue',ß:'ss'}
  const separator=/[\s\-/·\u2010-\u2014]+/g
  function searchForm(value) {
    const small=String(value??'').toLowerCase().replace(/[\u2010\u2011]/g,'-')
    if (!/[^\0-\x7f]/.test(small)) return small
    return small.normalize('NFC').replace(/[äöüß]/g,z=>transliteration[z]).normalize('NFD').replace(/\p{M}/gu,'')
  }
  // "MIT-100" stays an ID. "mit 100 Euro" stays normal text.
  const searchSequence=value=>searchForm(value).replace(/\bmit-(?=\d)/g,'mit').replace(separator,' ').trim()
  const isWordChar=sign=>/[\p{L}\p{N}]/u.test(sign||'')

  // Word forms ("Finanzierung" ↔ "finanzieren") and umlaut changes ("Passwort" ↔
  // "Passwörter") supplement direct matches at a lower rank. Whole words are compared, not
  // word parts.
  const stripUmlauts=value=>value.replace(/ae/g,'a').replace(/oe/g,'o').replace(/(?<![aeq])ue/g,'u')
  const extensions=[['ungen',3,'ung'],['ung',3],['ern',4],['en',3],['er',3],['es',3],['em',3],['et',4],['e',3],['n',4],['s',4]]
  // These words look like the stem of another word, such as "seit" and "Seite" or "mein" and "Meinung".
  const withoutWordForms=new Set(('mein meine meinem meinen meiner meines dein deine deinem deinen deiner deines '+
    'sein seine seinem seinen seiner seines ein eine einem einen einer eines ander andere anderem anderen anderer anderes '+
    'sich seit schon los unter unten ueber wegen wurde wurden wuerde wuerden internet reis').split(' '))
  // With short stems, "er" is often part of the name or profession ("Müller",
  // "Bürger").
  const shortPlural=new Set('amt bild buch dach dorf fach feld geld glas grab haus holz kind land lied loch rad rand rat wald wort'.split(' '))
  function wordForms(word) {
    const forms=[{stamm:word,ende:''}]
    const participle=/^(.+ier)t(?:e[nmrs]?)?$/.exec(word), onA=/^(.+m)as?$/.exec(word)
    if (participle) forms.push({stamm:participle[1],ende:'iert'})
    if (onA && onA[1].length>2) forms.push({stamm:onA[1],ende:'a'})
    for (const [end,min,kind=end] of extensions) {
      if (!word.endsWith(end) || word.length-end.length<min) continue
      const stem=word.slice(0,-end.length)
      if (end==='er' || end==='ern') {
        const baseForm=stripUmlauts(stem)
        if (baseForm.length<=4 && !shortPlural.has(baseForm)) continue
      }
      forms.push({stamm: stem,ende:kind})
    }
    return forms
  }
  // At the end of a compound ("Teamsitzung"), only a sufficiently long stem counts.
  const sameStem=(a,b)=>a===b || stripUmlauts(a).length>5 && b.endsWith(a)
  function sameForm(a,b) {
    // "Prüfung" belongs to "prüfen", but "Bildung" not to "Bild" and "Zeitung" not to "Zeiten".
    if ((a.ende==='ung')!==(b.ende==='ung')) {
      const verb=a.ende==='ung'?b.ende:a.ende
      return ['en','n','et','iert'].includes(verb) && a.stamm!=='zeit' && sameStem(a.stamm,b.stamm)
    }
    if (sameStem(a.stamm,b.stamm)) return true
    // An umlaut is added along with an ending. With the same ending, they are two words, such as "zählen" and
    // "zahlen".
    if (a.ende===b.ende) return false
    const [withoutA,withoutB]=[a,b].map(form=>stripUmlauts(form.stamm))
    const more=(a.stamm.length-withoutA.length)-(b.stamm.length-withoutB.length)
    return !!more && ['e','er','en','ern'].includes((more>0?a:b).ende) && sameStem(withoutA,withoutB)
  }
  // The pattern finds places where a form of the word may be. Then the whole word decides.
  function searchPart(word) {
    // Search long pasted strings only literally. Do not build a search pattern for them.
    if (word.length>80) return {}
    const fixed=withoutWordForms.has(word) || !/^[\p{L}\p{N}]+$/u.test(word), forms=wordForms(word), known=new Map()
    const stem=fixed?word:forms.reduce((short,form)=>form.stamm.length<short.length?form.stamm:short,word)
    const pattern=stem.replace(/[^\p{L}\p{N}]/gu,'\\$&').replace(/ae|oe|ue|[aou]/g,vowel=>vowel[0]+'e?')
    function matches(other) {
      if (!known.has(other)) known.set(other,other===word || !fixed && !withoutWordForms.has(other) &&
        wordForms(other).some(b=>forms.some(a=>sameForm(a,b))))
      return known.get(other)
    }
    return {muster: pattern,passt: matches}
  }
  // A typed hyphen holds things together: "E-Mail" does not search for "e" and "mail".
  function searchTerms(value) {
    // Also treat "MIT 100" and "E Mail" in the input as one term.
    const input=searchForm(value).replace(/\bmit\s+(\d{2,})\b/g,'mit$1').replace(/\be\s+mail\b/g,'e-mail')
    return input.split(/\s+/).map(searchSequence).filter(Boolean).map(sequence=>{
      const parts=sequence.split(' ').map(searchPart)
      const identifier=/^mit\d+$/.test(sequence)
      return {folge: sequence,kennung: identifier,gebunden:parts.length>1 || identifier,kompakt:sequence.replaceAll(' ',''),teile: parts,verbunden:new Map()}
    })
  }
  function directPlace(content,{folge: sequence,gebunden: bound,kennung: identifier},from=0) {
    let place=content.indexOf(sequence,from)
    while (place>=0 && (bound && isWordChar(content[place-1]) || identifier && isWordChar(content[place+sequence.length]))) {
      place=content.indexOf(sequence,place+1)
    }
    return place
  }
  // Only checks words at matching places, so that long texts are not split up completely.
  function inflectedPlace(content,{teile: parts,kennung: identifier},from=0) {
    if (identifier || parts.some(part=>!part.muster)) return
    const [first,...further]=parts
    if (further.some(part=>content.search(part.muster)<0)) return
    const pattern=new RegExp(first.muster,'g')
    pattern.lastIndex=from
    for (let finding;finding=pattern.exec(content);) {
      let sender=finding.index, until=pattern.lastIndex
      while (sender>from && isWordChar(content[sender-1])) sender--
      while (isWordChar(content[until])) until++
      if (first.passt(content.slice(sender,until))) {
        let end=until
        const follows=further.every(part=>{
          const word=/^ [\p{L}\p{N}]+/u.exec(content.slice(end,end+80))?.[0]
          end+=word?.length||0
          return word && part.passt(word.slice(1))
        })
        if (follows) return [sender,end]
      }
      pattern.lastIndex=until
    }
  }
  // "Email" and "E-Mail" are equal, also in "E-Mail-Adresse".
  function joinedWords(content,raw,{kompakt: compact,gebunden: bound,verbunden: connected,kennung: identifier}) {
    if (identifier || compact.length<4) return false
    const wanted={folge:compact,gebunden:true}
    if (bound && directPlace(content,wanted)>=0) return true
    if (!/[-\u2010\u2011]/.test(raw)) return false
    raw=raw.replace(/[\u2010\u2011]/g,'-')
    for (let i=raw.indexOf('-');i>=0;) {
      let from=i, until=i+1
      while (from && /\S/.test(raw[from-1])) from--
      while (until<raw.length && /\S/.test(raw[until])) until++
      const word=raw.slice(from,until)
      if (!connected.has(word)) connected.set(word,directPlace(searchSequence(word.replaceAll('-','')),wanted)>=0)
      if (connected.get(word)) return true
      i=raw.indexOf('-',until)
    }
    return false
  }
  const occursIn=(content,raw,term)=>directPlace(content,term)>=0 || !!inflectedPlace(content,term) ||
    joinedWords(content,raw||'',term)

  // Formatting can be in the middle of a term. Only process possible Markdown texts.
  function searchQuery(value,excerpts=new Map(),short=t=>posts.kurz(t,' ')) {
    const terms=searchTerms(value)
    const search=terms.map(b=>b.folge).join(' ')
    const sequence={folge:search,teile:terms.flatMap(b=>b.teile),gebunden:terms[0]?.gebunden,kennung:terms.at(-1)?.kennung}
    function readText(text) {
      if (!text || !/[*_~`[\\&<]/.test(text)) return text||''
      if (!excerpts.has(text)) excerpts.set(text,short(text))
      return excerpts.get(text)
    }
    function rate(title,texts,shortcut) {
      const readable=texts.map(readText)
      const everything=readable.map(searchSequence).join('\n')
      const direct=terms.every(b=>directPlace(everything,b)>=0)
      if (!direct) {
        // Link addresses remain searchable but do not produce an excerpt
        // on their own.
        const visible=readable.join('\n')
        if (!terms.every(b=>occursIn(everything,visible,b))) {
          if (!readable.some((t,i)=>t!==(texts[i]||''))) return
          const raw=texts.join('\n'), content=searchSequence(raw)
          if (!terms.every(b=>occursIn(everything,visible,b) || occursIn(content,raw,b))) return
        }
      }
      const name=searchSequence(title)
      const inTitle=terms.every(b=>direct ? directPlace(name,b)>=0 : occursIn(name,title,b))
      const shortcutMatches=!!shortcut && searchSequence(shortcut)===search
      const exact=name===search || shortcutMatches
      const place=inTitle?name:everything
      const position=directPlace(place,sequence)
      const together=terms.length===1 || position>=0 || !direct && !!inflectedPlace(place,sequence)
      return {direkt: direct,kuerzelPasst: shortcutMatches,genau: exact,imTitel: inTitle,zusammen: together,anfang:inTitle && position===0,
        mitAuszug:!exact && !inTitle,begriffe: terms,folge: sequence,lesbar: readable}
    }
    return {suche: search,rate}
  }

  // Direct matches before word forms, then title before text and phrases before single
  // words.
  function searchRank(a,b) {
    return b.kuerzelPasst-a.kuerzelPasst || b.direkt-a.direkt || b.genau-a.genau || b.imTitel-a.imTitel ||
      b.anfang-a.anfang || b.zusammen-a.zusammen
  }

  // Shows the text passage when title and type alone do not explain the match.
  function matchPosition({titel: title,art: kind,mitAuszug: withExcerpt,lesbar: readable,begriffe: terms,folge: sequence,direkt: direct},onlyText=false) {
    if (!withExcerpt) return ''
    const visible=searchSequence(title+' '+kind)
    const wanted=terms.filter(b=>direct ? directPlace(visible,b)<0 : !occursIn(visible,title+' '+kind,b))
    if (!wanted.length) return ''
    let source='', max=0, start=-1
    for (const short of readable) {
      if (!short) continue
      const content=searchSequence(short)
      const index=directPlace(content,sequence)
      if (index>=0) {
        source=short
        start=index
        break
      }
      const inflected=!direct && terms.length>1 && inflectedPlace(content,sequence)
      if (inflected) {
        source=short
        start=inflected[0]
        break
      }
      const points=wanted.reduce((sum,b)=>sum+(directPlace(content,b)>=0?101:occursIn(content,short,b)?100:0),0)
      if (points>max) {
        source=short
        max=points
      }
    }
    if (!source) return ''
    // A standalone combining character can disappear entirely during normalization.
    const parts=source.split(/\s+/).map(word=>({wort: word,form:searchSequence(word)})).filter(t=>t.form)
    const content=parts.map(t=>t.form).join(' ')
    let length=0
    for (const part of parts) {
      part.von=length
      length+=part.form.length+1
    }
    function partAt(place) {
      let from=0, until=parts.length-1
      while (from<until) {
        const mitte=Math.ceil((from+until)/2)
        if (parts[mitte].von<=place) from=mitte
        else until=mitte-1
      }
      return from
    }
    // Returns the numbers of the words that contain a term.
    function match(term,direct) {
      const numbers=[]
      // A single letter next to other terms should not highlight almost every word.
      const wholeWord=term.folge.length===1 && terms.length>1
      for (let from=0;from<content.length;) {
        let area
        if (direct) {
          const sender=directPlace(content,term,from)
          if (sender>=0) area=[sender,sender+term.folge.length]
        } else area=inflectedPlace(content,term,from)
        if (!area) break
        const [sender,until]=area
        if (!direct || !wholeWord || !isWordChar(content[sender-1]) && !isWordChar(content[until])) {
          for (let i=partAt(sender);i<=partAt(until-1);i++) numbers.push(i)
        }
        from=until
      }
      if (!direct) parts.forEach((t,i)=>{ if (joinedWords(t.form,t.wort,term)) numbers.push(i) })
      return numbers
    }
    const first=direct=>wanted.flatMap(b=>match(b,direct)).reduce((a,b)=>Math.min(a,b),Infinity)
    let position=start>=0?partAt(start):first(true)
    if (position===Infinity) position=first(false)
    if (position===Infinity) return ''
    const marked=new Set(terms.flatMap(b=>[...match(b,true),...match(b,false)]))
    let startIndex=position, leadTime=0
    while (startIndex>0 && (leadTime+=parts[startIndex-1].wort.length+1)<=24) startIndex--
    if (onlyText) return (startIndex?'… ':'')+parts.slice(startIndex,position+24).map(t=>t.wort).join(' ')
    const before=parts.slice(startIndex,position).map(t=>text(t.wort)).join(' ')
    return (startIndex?'… ':'')+(before?`<span class="vorlauf">${before} </span>`:'')+
      parts.slice(position,position+24).map(({wort: word},i)=>marked.has(position+i)?`<mark>${text(word)}</mark>`:text(word)).join(' ')
  }
  return {suchanfrage: searchQuery,suchrang: searchRank,suchfolge: searchSequence,fundstelle: matchPosition}
})()

if (typeof module!=='undefined') module.exports={suchanfrage: searchQuery,suchrang: searchRank,suchfolge: searchSequence,fundstelle: matchPosition}
