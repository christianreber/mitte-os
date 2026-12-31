import { Menu } from '@base-ui/react/menu'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { Icon } from '@/components/icon'
import { countNew, endLabel, reactionEmojis, reactionNames } from '@/domain/chat'
import { contentWidth } from '@/theme/tokens'

import { Bubble, DaySeparator, EmptyChat, UnreadLine } from './bubble'
import { MessageDialog } from './message-dialog'
import type { DialogState } from './message-dialog'
import { Typing } from './typing'
import { canReport, isStored } from './types'
import type { ChatFeatures, ChatHandlers, ChatMessage, MessageListProps } from './types'
import { useHighlight } from './use-highlight'

type ActionProps = Pick<ChatHandlers, 'onReply' | 'onReact' | 'onCopy'> & {
  row: ChatMessage; features: ChatFeatures; account: number; onOpen: (view: DialogState['view']) => void
}

/** Appears on hover and focus. The menu itself comes from Base UI, which also handles the keyboard. */
function MessageActions({ row, features, account, onReply, onReact, onCopy, onOpen }: ActionProps) {
  const { message } = row
  const stored = isStored(row)
  return (
    <div className="message-actions">
      {stored && features.replies && (
        <button type="button" className="action" aria-label={`Auf Nachricht von ${message.von} antworten`} title="Antworten" onClick={() => onReply(message)}>
          <Icon name="reply" size={16} />
        </button>
      )}
      <Menu.Root modal={false}>
        <Menu.Trigger className="action" aria-label="Weitere Aktionen" title="Weitere Aktionen"><Icon name={stored && features.reactions ? 'react' : 'more'} size={16} /></Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner sideOffset={6} align={row.own ? 'end' : 'start'} className="menu-layer">
            <Menu.Popup className="menu">
              {stored && features.reactions && (
                <div className="menu-reactions">
                  {reactionEmojis.map(emoji => {
                    const active = !!row.reactions.find(([sign]) => sign === emoji)?.[1].includes(account)
                    return (
                      <Menu.CheckboxItem
                        key={emoji} checked={active} closeOnClick aria-label={reactionNames[emoji]} className="menu-reaction"
                        onCheckedChange={next => onReact(message, emoji, next)}
                      >{emoji}</Menu.CheckboxItem>
                    )
                  })}
                </div>
              )}
              <Menu.Item className="menu-item" onClick={() => onCopy(message)}><Icon name="copy" size={16} />Text kopieren</Menu.Item>
              <Menu.Item className="menu-item" onClick={() => onOpen('details')}><Icon name="info" size={16} />Details anzeigen</Menu.Item>
              {canReport(row, features) && (
                <Menu.Item className="menu-item" onClick={() => onOpen('report')}><Icon name="report" size={16} />Nachricht melden</Menu.Item>
              )}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  )
}

/** One section per day, so its label can stay at the top while the day is visible. */
function byDay(rows: ChatMessage[]): ChatMessage[][] {
  const days: ChatMessage[][] = []
  for (const row of rows) {
    if (row.newDay || !days.length) days.push([])
    days.at(-1)!.push(row)
  }
  return days
}
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const endDistance = 48

export function MessageList({ rows, name, group, features, typing, account, ...handlers }: MessageListProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const unreadLine = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const opened = useRef(false)
  /** Newest message at the time the reader left the end. `null` while the end is visible. */
  const [leftAt, setLeftAt] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const { highlighted, highlight } = useHighlight()
  const last = rows.at(-1)
  const lastId = last?.message.id
  const lastOwn = !!last?.own

  function follow(view: HTMLDivElement) {
    atEnd.current = view.scrollHeight - view.clientHeight - view.scrollTop < endDistance
    setLeftAt(before => (atEnd.current ? null : before ?? lastId ?? null))
  }
  // Images and polls load later, so follow the end for as long as the reader stays there.
  useEffect(() => {
    const view = scroller.current
    if (!view || !content.current) return
    const observer = new ResizeObserver(() => { if (atEnd.current) view.scrollTop = view.scrollHeight })
    observer.observe(content.current)
    observer.observe(view)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const view = scroller.current
    if (!view || !lastId) return
    if (!opened.current) {
      opened.current = true
      // Start reading at the first new message, if there is more than one screen of them.
      if (unreadLine.current) {
        view.scrollTop = unreadLine.current.offsetTop - endDistance
        atEnd.current = view.scrollHeight - view.clientHeight - view.scrollTop < endDistance
      }
    } else if (lastOwn) atEnd.current = true
    if (atEnd.current) view.scrollTop = view.scrollHeight
  }, [lastId, lastOwn])

  function jump(id: string) {
    const target = content.current?.querySelector<HTMLElement>(`[data-message="${CSS.escape(id)}"]`)
    if (!target) return
    atEnd.current = false
    target.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
    target.focus({ preventScroll: true })
    highlight(id)
  }
  function toEnd() {
    const view = scroller.current!
    view.scrollTo({ top: view.scrollHeight, behavior: reducedMotion() ? 'auto' : 'smooth' })
    view.focus({ preventScroll: true })
  }
  const fresh = countNew(rows, leftAt)
  return (
    <div className="message-area">
      <div ref={scroller} className="message-scroller" role="log" aria-label="Nachrichtenverlauf" tabIndex={0} onScroll={event => follow(event.currentTarget)}>
        <div ref={content} className="message-column" style={{ maxWidth: contentWidth }}>
          {!rows.length && <EmptyChat name={name} group={group} />}
          {byDay(rows).map(day => (
            <section key={day[0]!.message.id}>
              <div className="day"><DaySeparator time={day[0]!.message.zeit} /></div>
              {day.map(row => (
                <div key={row.message.id}>
                  {row.firstUnread && <div ref={unreadLine}><UnreadLine /></div>}
                  <div className={`message${row.own ? ' own' : ''}`} data-message={row.message.id} tabIndex={-1}>
                    <Bubble
                      row={row} group={group} account={account} highlighted={highlighted === row.message.id}
                      onJump={jump} onNames={() => setDialog({ row, view: 'details' })} {...handlers}
                    />
                    {!row.message.anruf && !row.hidden && (
                      <MessageActions row={row} features={features} account={account} onOpen={view => setDialog({ row, view })} {...handlers} />
                    )}
                  </div>
                </div>
              ))}
            </section>
          ))}
          <Typing names={typing} />
        </div>
      </div>
      {leftAt !== null && (
        <button type="button" className={`to-end${fresh ? ' fresh' : ''}`} onClick={toEnd}>
          <Icon name="down" size={16} color="currentColor" />{endLabel(fresh)}
        </button>
      )}
      <MessageDialog state={dialog} onClose={() => setDialog(null)} />
    </div>
  )
}
