import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { Avatar } from './avatar'
import { Icon } from './icon'
import { ProjectSymbol } from './project-symbol'
import type { ReferenceProps } from './reference-list'

export function ReferenceList({ id, matches, active, mark, choose }: ReferenceProps) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = box.current!
    const viewport = window.visualViewport
    function place() {
      const field = document.activeElement
      const selection = window.getSelection()
      if (!field || !selection?.rangeCount || !field.contains(selection.anchorNode)) return
      const caret = selection.getRangeAt(0).getBoundingClientRect()
      const anchor = caret.height ? caret : field.getBoundingClientRect()
      const top = viewport?.offsetTop ?? 0
      const height = viewport?.height ?? innerHeight
      const width = viewport?.width ?? innerWidth
      const above = anchor.top - top - 12, below = top + height - anchor.bottom - 12
      const up = below < Math.min(list.scrollHeight, 330) && above > below
      list.style.maxHeight = Math.max(0, Math.min(330, up ? above : below)) + 'px'
      list.style.top = (up ? anchor.top - list.offsetHeight - 5 : anchor.bottom + 5) + 'px'
      list.style.left = Math.max(8, Math.min(width - list.offsetWidth - 8, anchor.left)) + 'px'
    }
    place()
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    viewport?.addEventListener('resize', place)
    return () => {
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
      viewport?.removeEventListener('resize', place)
    }
  }, [matches, active])
  return createPortal(
    <div ref={box} id={id} role="listbox" aria-label="Mitglieder und Seiten" className="choice-menu reference-list"
      onMouseDown={event => event.preventDefault()}>
      {['Mitglieder', 'Seiten'].map((group, i) => {
        const entries = matches.filter(entry => (entry.icon === 'account') === (i === 0))
        return !!entries.length && <div key={group} role="group" aria-label={group}>
          <div className="reference-group" aria-hidden>{group}</div>
          {entries.map(entry => {
            const index = matches.indexOf(entry)
            return <div key={entry.href} role="option" aria-selected={index === active} id={id + '-' + index}
              onPointerMove={event => { if (event.pointerType === 'mouse' && active !== index) mark(index) }}
              onClick={() => choose(index)}>
              <span aria-hidden>{entry.icon === 'account' ? <Avatar name={entry.title} size={22} morning />
                : entry.icon === 'projects' ? <ProjectSymbol value={entry.symbol} size={16} /> : <Icon name={entry.icon} size={16} />}</span>
              <span className="reference-name">{entry.title}</span>
              {entry.detail && <small>{entry.detail}</small>}
            </div>
          })}
        </div>
      })}
    </div>, document.body)
}
