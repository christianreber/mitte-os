import type { DragEvent } from 'react'
import { useState } from 'react'

import type { DropProps } from './project-drag'

let source: Pick<DropProps, 'project' | 'kind' | 'id'> | undefined

export function ProjectDrag({ project, kind, id, parent, onMove, children }: DropProps) {
  const [mark, setMark] = useState('')
  function destination() {
    if (!source || source.project !== project || source.id === id || source.kind === 'section') return
    if (source.kind === kind && parent) return { target: parent, before: id }
    if ((kind === 'section' && source.kind === 'thread') || (kind === 'thread' && source.kind === 'chat')) return { target: id }
  }
  function over(event: DragEvent) {
    const to = destination()
    if (!to) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    setMark(to.before ? 'before' : 'inside')
  }
  return (
    <div draggable={kind !== 'section'} className={'project-drop ' + mark}
      onDragStart={event => {
        source = { project, kind, id }
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('text/plain', id)
      }}
      onDragOver={over} onDragLeave={() => setMark('')} onDragEnd={() => { source = undefined; setMark('') }}
      onDrop={event => {
        event.preventDefault()
        const to = destination()
        if (to && source && source.kind !== 'section') onMove(source.kind, source.id, to.target, to.before)
        source = undefined
        setMark('')
      }}>{children}</div>
  )
}
