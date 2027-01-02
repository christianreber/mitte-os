// The text field keeps the original text for saving, drafts and older clients. The visible
// sections remember their boundaries within it, even with renamed @ targets.
const writingView = (() => {
  const attachment=new RegExp('(?<!\\\\)'+fileTypes.verweis.source)
  function sections(source,markdown) {
    const parts=[]
    let from=0,position=0,fence=''
    function part(until,style='',edge=0,title,address) {
      if (until<=from) return
      const content=title??source.slice(from+edge,until-edge)
      parts.push({von: from,bis: until,stil: style,rand: edge,inhalt: content,adresse: address,start:position,ende:position+content.length})
      position+=content.length
      from=until
    }
    const pattern=new RegExp(attachment.source+/|(?<![\\!])\[((?:\\.|[^\]\\\n])+)\]\(((?:\\.|[^\s()\\]|\([^\s()]*\))+)\)|(?<!\\)(?<zeichen>\*\*|__|\*|_)(?!\s)([^*_\n]+?)(?<!\s)\k<zeichen>|`+[^`\n]*`+|https?:\/\/[^\s<>]+/.source,'g')
    let offset=0
    for (const line of source.split('\n')) {
      const startIndex=offset
      offset+=line.length+1
      const marker=/^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
      if (fence) {
        if (marker?.startsWith(fence)) fence=''
        continue
      }
      if (marker) { fence=marker; continue }
      if (/^(?: {4}|\t)/.test(line)) continue
      const block=/^ {0,3}(#{1,6}|>) +(?=\S)/.exec(line)
      if (block) {
        part(startIndex)
        part(startIndex+block[0].length,'absatzmarke',0,'\u200b')
      }
      const first=parts.length
      const list=/^ {0,3}([-+*]|\d{1,9}[.)])(?= )/.exec(line)
      if (list) {
        part(startIndex+list[0].length-list[1].length)
        part(startIndex+list[0].length,'punkt',0,list[1].length===1?'•':list[1])
      }
      for (const finding of line.matchAll(pattern)) {
        const [whole,description,medium,identifier,label,url,sign]=finding
        const start=startIndex+finding.index,end=start+whole.length
        if (start<from) continue
        if (whole.startsWith('`')) {
          const edge=whole.match(/^`+/)[0].length
          if (whole.length<=edge*2 || !whole.endsWith('`'.repeat(edge))) continue
          part(start)
          part(end,'code',edge)
        } else if (medium) {
          // Two invisible text positions around the object give the browser
          // real cursor positions. In Markdown the media item stays a single
          // unit.
          part(start)
          part(end,medium,0,'\u2060\ufffc\u2060',identifier)
          parts.at(-1).beschreibung=description || fileTypes.arten[medium].titel
        } else if (sign) {
          if (sign.startsWith('_') && /\w/.test(line[finding.index-1]||'')) continue
          part(start)
          part(end,sign.length===2?'strong':'em',sign.length)
        } else if (url && markdown.validateLink(url)) {
          const name=markdown.utils.unescapeAll(label)
          const target=name.startsWith('@') && references.display(url,name)
          part(start)
          part(end,target?'erwaehnung':'link',1,target?.titel||name,url)
        } else if (!url) {
          part(start)
          part(end,'adresse')
        }
      }
      if (block) {
        part(offset-1)
        const className=block[1]==='>'?'schreibzitat':'titel'+block[1].length
        for (let i=first;i<parts.length;i++) parts[i].block=className
        if (className==='schreibzitat') parts[first-1].block='zitatbeginn'
      }
    }
    part(source.length)
    return parts
  }

  function connect(field,markdown,showImage) {
    const view=document.createElement('div')
    view.className='schreibansicht'
    view.setAttribute('contenteditable','plaintext-only')
    view.setAttribute('role','textbox')
    view.setAttribute('aria-multiline','true')
    view.setAttribute('aria-label',field.getAttribute('aria-label')||field.placeholder||'Text')
    if (field.required) view.setAttribute('aria-required','true')
    if (field.hasAttribute('aria-describedby')) view.setAttribute('aria-describedby',field.getAttribute('aria-describedby'))
    field.after(view)
    const toggle=field.closest('.schreibfeld').querySelector('[data-format=markdown]')
    let parts=[],raw=false,before=field.value,composition=false,lineBreak=false
    const back=[],prior=[]
    let continueWriting
    const active=()=>!view.hidden && !field.hidden

    function viewPosition(node,offset) {
      const r=document.createRange()
      r.selectNodeContents(view)
      r.setEnd(node,offset)
      const pos=r.toString().length
      const medium=parts.find(t=>t.beschreibung && t.start<pos && t.ende>pos)
      if (!medium) return pos
      return pos===medium.start+1?medium.start:medium.ende
    }
    function selection() {
      const s=getSelection()
      if (!view.contains(s.anchorNode) || !view.contains(s.focusNode)) return null
      const a=viewPosition(s.anchorNode,s.anchorOffset),b=viewPosition(s.focusNode,s.focusOffset)
      return {start:Math.min(a,b),ende:Math.max(a,b),richtung:a>b?'backward':'forward'}
    }
    function original(pos,page) {
      const t=parts.find(t=>t.ende>pos)
      if (!t) return before.length
      if (t.beschreibung) return pos<=t.start+1?t.von:t.bis
      if (pos===t.start) return t.von
      if (t.stil==='erwaehnung') return page==='links'?t.von:t.bis
      return t.von+t.rand+pos-t.start
    }
    function withMedium(s) {
      return s && s.start<s.ende && parts.some(t=>t.beschreibung && t.start<s.ende && t.ende>s.start)
    }
    function remember() {
      const s=active() && selection()
      if (!s) return
      const a=original(s.start,'links')
      field.setSelectionRange(a,s.start===s.ende?a:original(s.ende,'rechts'),s.richtung)
    }
    function point(pos) {
      const medium=parts.findIndex(t=>t.beschreibung && (pos===t.von || pos===t.bis))
      if (medium>=0) {
        const edge=view.childNodes[medium]
        return pos===parts[medium].von?[edge.firstChild,0]:[edge.lastChild,1]
      }
      const i=parts.findIndex(t=>pos<=t.bis)
      if (i<0) return [view,view.childNodes.length]
      const t=parts[i],element=view.childNodes[i]
      if (t.beschreibung) return [element.firstChild,0]
      if (pos===t.bis) return [element.firstChild,t.inhalt.length]
      if (pos===t.von) return [view,i]
      return [element.firstChild,Math.max(0,Math.min(t.inhalt.length,pos-t.von-t.rand))]
    }
    // An empty selection at the end of a section does not always have a measurable
    // position. Measure the character itself without changing selection or input focus.
    function charPosition(index) {
      const i=parts.findIndex(t=>index<t.bis)
      const node=view.childNodes[i]?.firstChild
      if (node?.nodeType!==Node.TEXT_NODE) return
      const offset=index-parts[i].von-parts[i].rand
      if (node.data[offset]!==field.value[index]) return
      const area=document.createRange()
      area.setStart(node,offset)
      area.setEnd(node,offset+1)
      return area.getBoundingClientRect()
    }
    function focus(options) {
      if (!active()) return field.focus(options)
      const a=point(field.selectionStart),b=point(field.selectionEnd),backwards=field.selectionDirection==='backward'
      view.focus(options)
      const s=getSelection()
      if (backwards) s.setBaseAndExtent(...b,...a)
      else s.setBaseAndExtent(...a,...b)
      if (s.isCollapsed && s.rangeCount) {
        if (field.selectionEnd===field.value.length && view.lastChild?.nodeName==='BR') {
          view.scrollTop=view.scrollHeight
          return
        }
        const place=s.getRangeAt(0).getBoundingClientRect(),frame=view.getBoundingClientRect()
        if (place.height && place.bottom>frame.bottom) view.scrollTop+=place.bottom-frame.bottom+5
        if (place.height && place.top<frame.top) view.scrollTop-=frame.top-place.top+5
      }
    }
    function draw(focusValue=false) {
      const hadFocus=focusValue || [field,view].includes(document.activeElement)
      parts=raw?[]:sections(field.value,markdown)
      const visible=parts.some(t=>t.stil)
      field.classList.toggle('mit-schreibansicht',visible)
      view.hidden=!visible || field.hidden
      toggle.setAttribute('aria-pressed',String(raw))
      if (visible) {
        const content=document.createDocumentFragment()
        const media=[...view.querySelectorAll('.schreibmedium')]
        for (const t of parts) {
          if (t.beschreibung) {
            const {titel:kind,dokument: doc}=fileTypes.arten[t.stil]
            let el=media.find(e=>e.dataset.medium===t.stil+':'+t.adresse && e.dataset.name===t.beschreibung)
            if (!el) {
              el=document.createElement('span')
              el.className='schreibmedium'
              el.dataset.medium=t.stil+':'+t.adresse
              el.dataset.name=t.beschreibung
              el.contentEditable='false'
              el.append(t.inhalt[1])
              if (doc) {
                el.insertAdjacentHTML('beforeend',documentPreview.block(t.stil,t.adresse,t.beschreibung))
                showImage(el.firstElementChild)
              } else {
                const video=t.stil==='video'
                const image=document.createElement(video?'video':'img')
                image.dataset.bild=t.adresse
                image.draggable=false
                if (video) {
                  image.controls=image.playsInline=true
                  image.preload='metadata'
                  image.setAttribute('aria-label',t.beschreibung)
                  el.append(image)
                } else {
                  const view=document.createElement('button')
                  view.type='button'
                  view.dataset.ansehen=t.adresse
                  view.title='Bild vergrößern'
                  view.setAttribute('aria-label',view.title+' · '+t.beschreibung)
                  image.alt=t.beschreibung
                  view.append(image)
                  el.append(view)
                }
                image.addEventListener(video?'loadedmetadata':'load',()=>{
                  if (document.activeElement===view && view.contains(image) &&
                      field.selectionEnd===field.value.length && field.selectionStart===field.selectionEnd) {
                    view.scrollTop=view.scrollHeight
                  }
                },{once:true})
                showImage(image)
              }
              const remove=document.createElement('button')
              remove.type='button'
              remove.dataset.entfernen=t.adresse
              remove.title=kind+' entfernen'
              remove.setAttribute('aria-label',remove.title+' · '+t.beschreibung)
              remove.innerHTML=icon('schliessen',16)
              el.append(remove)
            } else media.splice(media.indexOf(el),1)
            const edge=document.createElement('span')
            edge.className='medienzeile'
            edge.append(t.inhalt[0],el,t.inhalt[2])
            content.append(edge)
            continue
          }
          const el=document.createElement(['strong','em','code'].includes(t.stil)?t.stil:'span')
          if (t.stil) el.className=t.stil
          if (t.block) el.classList.add('schreibblock',t.block)
          if (t.adresse) el.title=t.adresse
          el.textContent=t.inhalt
          content.append(el)
        }
        // The last blank line needs a real target for the cursor. The br
        // changes neither textContent nor the character positions in
        // Markdown.
        if (field.value.endsWith('\n')) content.append(document.createElement('br'))
        view.replaceChildren(content)
      } else view.replaceChildren()
      if (hadFocus && !field.hidden && (visible || document.activeElement!==field)) focus({preventScroll:true})
    }

    // If the selection cuts into a link or emphasis, the remaining piece still
    // needs both Markdown delimiters. Whitespace stays outside.
    function remainder(t,content) {
      const core=content.trim()
      if (!core) return content
      const sign=before.slice(t.von,t.von+t.rand)
      const marked=t.stil==='link'
        ? '['+core.replace(/[\\[\]]/g,'\\$&')+']('+t.adresse+')'
        : sign+core+sign
      return content.replace(core,()=>marked)
    }

    // Only replace the edited range. Unknown Markdown syntax, targets and
    // attachments outside the selection are preserved character for character.
    function replace(start,end,value) {
      let a=original(start,'links'),b=original(end,'rechts'),position
      const t=parts.find(t=>t.start<=start && t.ende>=end && t.rand && t.stil!=='erwaehnung')
      // When typing over the placeholder, further letters stay bold or italic. Spaces go
      // after the closing asterisks until the next word.
      const inside=continueWriting
      continueWriting=null
      if (inside && start===end && start===inside.stelle && value && !value.includes('\n')) {
        const extra=inside.abstand+value
        const distance=extra.match(/\s*$/)[0]
        a=inside.position
        const sign=before.slice(a,a+inside.rand)
        b=a+sign.length+inside.abstand.length
        value=extra.trimEnd()+sign+distance
        continueWriting={...inside,position:a+extra.trimEnd().length,stelle:start+extra.length-inside.abstand.length,abstand: distance}
      } else if (t && start!==end && (value || start!==t.start || end!==t.ende)) {
        a=t.von+t.rand+start-t.start
        b=t.von+t.rand+end-t.start
        if (value && end===t.ende && ['strong','em'].includes(t.stil) && !value.includes('\n')) {
          continueWriting={position:a+value.length,stelle:start+value.length,rand:t.rand,abstand:''}
        }
      } else if (start===end) b=a
      else if (!t) {
        const edge=pos=>parts.find(t=>t.rand && t.stil!=='erwaehnung' && t.start<pos && pos<t.ende)
        const links=edge(start),right=edge(end)
        if (links) {
          a=links.von
          value=remainder(links,links.inhalt.slice(0,start-links.start))+value
        }
        if (right) {
          position=a+value.length
          value+=remainder(right,right.inhalt.slice(end-right.start))
          b=right.bis
        }
      }
      field.setRangeText(value,a,b,'end')
      if (position!==undefined) field.setSelectionRange(position,position)
      field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    function alteration() {
      const old=parts.map(t=>t.inhalt).join(''),fresh=view.textContent
      let a=0,b=old.length,c=fresh.length
      const limit=selection()?.ende??c
      while (a<b && a<limit && old[a]===fresh[a]) a++
      while (b>a && c>a && old[b-1]===fresh[c-1]) {b--;c--}
      if (a===b && a===c) return draw()
      replace(a,b,fresh.slice(a,c))
    }
    function undo(repeat) {
      const batch=repeat?prior:back,entry=batch.pop()
      if (!entry) return
      const target=repeat?back:prior
      target.push({wert:field.value,position:field.selectionEnd,mitMedien:parts.some(t=>t.beschreibung)})
      continueWriting=null
      before=field.value=entry.wert
      field.setSelectionRange(entry.position,entry.position)
      field.dispatchEvent(new Event('input',{bubbles:true}))
    }
    field.addEventListener('keydown',e=>{
      if (raw || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase()!=='z') return
      // After removing the last image, the plain text field can be active again.
      if (e.shiftKey?prior.length:back.at(-1)?.mitMedien) {
        e.preventDefault()
        undo(e.shiftKey)
      }
    })
    view.addEventListener('keydown',e=>{
      if (e.isComposing) return
      if (['Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) continueWriting=null
      lineBreak=e.shiftKey && e.key==='Enter'
      remember()
      if (e.target!==view) return
      if (!e.metaKey && !e.ctrlKey && !e.altKey && ['ArrowLeft','ArrowRight'].includes(e.key)) {
        const s=selection()
        if (s && (s.start===s.ende || e.shiftKey)) {
          const links=e.key==='ArrowLeft',pos=s.richtung==='backward'?s.start:s.ende
          const t=parts.find(t=>t.beschreibung && (t.start===pos || t.ende===pos))
          if (t) {
            // Over the block in one step. Moving away from the block, the
            // browser takes over the next letter or line break.
            const jump=links?pos===t.ende:pos===t.start
            if (jump) e.preventDefault()
            const place=point(links?t.von:t.bis)
            if (e.shiftKey) getSelection().extend(...place)
            else getSelection().collapse(...place)
            remember()
            return
          }
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='z') {
        e.preventDefault()
        undo(e.shiftKey)
      }
    })
    view.addEventListener('pointerdown',e=>{
      continueWriting=null
      const medium=e.target.closest('.schreibmedium')
      if (medium && !e.target.closest('video')) e.preventDefault()
      if (e.button!==0 || e.shiftKey || e.target.closest('button,video')) return
      for (const el of view.querySelectorAll('.schreibmedium')) {
        const place=el.getBoundingClientRect()
        if (e.clientY<place.top || e.clientY>place.bottom) continue
        if (e.clientX>place.left+2 && e.clientX<place.right-2) continue
        if (e.clientX<place.left-7 || e.clientX>place.right+7) continue
        const t=parts[[...view.childNodes].indexOf(el.parentNode)]
        const pos=e.clientX<=place.left+2?t.von:t.bis
        e.preventDefault()
        field.setSelectionRange(pos,pos)
        return focus({preventScroll:true})
      }
    })
    for (const kind of ['keyup','pointerup','blur']) view.addEventListener(kind,remember)
    view.addEventListener('beforeinput',e=>{
      if (e.isComposing || !e.cancelable) return
      if (['historyUndo','historyRedo'].includes(e.inputType)) {
        e.preventDefault()
        return undo(e.inputType==='historyRedo')
      }
      const s=selection()
      if (!s) return
      if (e.inputType.startsWith('delete') && withMedium(s)) {
        e.preventDefault()
        return replace(s.start,s.ende,'')
      }
      if (s.start===s.ende && ['deleteContentBackward','deleteContentForward'].includes(e.inputType)) {
        const backwards=e.inputType==='deleteContentBackward'
        const medium=parts.find(t=>t.beschreibung && (backwards?t.ende:t.start)===s.start)
        if (medium) {
          e.preventDefault()
          return replace(medium.start,medium.ende,'')
        }
        const edge=parts.find(t=>t.beschreibung && (backwards?t.start:t.ende)===s.start)
        if (edge && before[backwards?edge.von-1:edge.bis]==='\n') {
          const a=s.start-(backwards?1:0)
          e.preventDefault()
          return replace(a,a+1,'')
        }
      }
      if (e.inputType==='insertLineBreak' || e.inputType==='insertParagraph') {
        e.preventDefault()
        const text=before.slice(0,original(s.start,'links')).split('\n').pop()
        const list=/^( {0,3})([-*+]|\d+[.)]) (.*)$/.exec(text)
        if (!list || lineBreak) return replace(s.start,s.ende,'\n')
        if (!list[3]) return replace(s.start-text.length,s.ende,'')
        const marker=list[2].length===1?list[2]:(parseInt(list[2],10)+1)+list[2].at(-1)
        return replace(s.start,s.ende,'\n'+list[1]+marker+' ')
      }
      if (e.inputType==='insertText' && e.data!=null) {
        e.preventDefault()
        replace(s.start,s.ende,e.data)
      }
    })
    // The clipboard gets the real reference. This also allows cutting and
    // pasting whole blocks within the post.
    for (const kind of ['copy','cut']) view.addEventListener(kind,e=>{
      const s=selection()
      if (!e.clipboardData || !withMedium(s)) return
      e.preventDefault()
      e.clipboardData.setData('text/plain',before.slice(original(s.start,'links'),original(s.ende,'rechts')))
      if (kind==='cut') replace(s.start,s.ende,'')
    })
    view.addEventListener('paste',e=>{
      e.preventDefault()
      const s=selection()
      if (s && !e.clipboardData.files.length) replace(s.start,s.ende,e.clipboardData.getData('text/plain'))
    })
    view.addEventListener('compositionstart',()=>composition=true)
    view.addEventListener('compositionend',()=>{composition=false;alteration()})
    view.addEventListener('input',e=>{
      e.stopPropagation()
      if (!composition) alteration()
    })
    field.addEventListener('input',()=>{
      if (before!==field.value) {
        if (active() || !raw) {
          back.push({wert:before,position:field.selectionStart+before.length-field.value.length,mitMedien:parts.some(t=>t.beschreibung)})
          if (back.length>80) back.shift()
          prior.length=0
        }
        before=field.value
      }
      draw()
      if (active() && document.activeElement===view) field.dispatchEvent(new CustomEvent('verweissuche'))
    })
    draw()
    function removeMedium(button) {
      // For media embedded multiple times, only replace the selected
      // occurrence.
      const element=button.closest('.schreibmedium')
      const part=parts[[...view.childNodes].indexOf(element.parentNode)]
      if (!part?.beschreibung || part.adresse!==button.dataset.entfernen) return
      replace(part.start,part.ende,'')
      focus()
    }
    function endFormat(name) {
      const matches=continueWriting && name===(continueWriting.rand===2?'fett':'kursiv')
      continueWriting=null
      return matches
    }
    return {ansicht: view,fokus: focus,draw,charPosition,endFormat,removeMedium,wechsel(){raw=!raw;draw(true)}}
  }
  function focus(field,options) {
    if (field?.editor) field.editor.fokus(options)
    else field?.focus(options)
  }
  return {verbinden: connect,focus}
})()
