import { useLocalSearchParams } from 'expo-router'
import { useLayoutEffect, useRef, useState } from 'react'

import { Icon } from '@/components/icon'
import { showError } from '@/components/notice'
import { ReportButton } from '@/components/report-button'
import { historySize, historyStart, historyStep } from '@/domain/history'
import { useMorning } from '@/theme/morning'

import { Bubble, DaySeparator, UnreadLine } from './bubble'
import type { ChatMessage, MessageListProps } from './types'

type Popup = { id: string; anchor: HTMLButtonElement; Menu: typeof import('../menus.web').MessageMenu }
type Anchor = { node: HTMLElement; top: number }
/** Opened through a link, a quote or as the first unread message. Only the first two are marked. */
type Target = { index: number; id?: string; focus?: true }

// Keep the first visible message start (or a message spanning the whole viewport).
function readingPosition(view: HTMLDivElement): Anchor | null {
  const bounds = view.getBoundingClientRect()
  const rows = view.querySelectorAll<HTMLElement>('[data-row]')
  for (let i = 0; i < rows.length; i++) {
    const node = rows[i]!
    const box = node.getBoundingClientRect()
    if (box.top >= bounds.top || box.bottom >= bounds.bottom) return { node, top: box.top - bounds.top }
  }
  return null
}

export function MessageList(props: MessageListProps) {
  const { message } = useLocalSearchParams<{ message?: string }>()
  return <History key={message} {...props} linked={message} />
}

function History({ rows, group, features, typing, account, linked, ...handlers }: MessageListProps & { linked?: string }) {
  const { contentWidth } = useMorning()
  const [popup, setPopup] = useState<Popup>()
  const [report, setReport] = useState<string>()
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const anchor = useRef<Anchor | null>(null)
  const reading = useRef<Anchor | null>(null)
  const width = useRef(0)
  const last = rows.at(-1)
  const lastId = last?.message.id
  const lastOwn = !!last?.own
  const latest = Math.max(0, rows.length - historySize)
  const [target, setTarget] = useState<Target | undefined>(() => {
    const index = linked ? rows.findIndex(row => row.message.id === linked) : rows.findIndex(row => row.firstUnread)
    return index >= 0 && (linked || index < latest) ? { index, id: linked } : undefined
  })
  // An undefined offset follows new arrivals. Scrolling up freezes the visible slice.
  const [offset, setOffset] = useState(() => target === undefined ? undefined : historyStart(rows.length, target.index))
  const start = Math.min(offset ?? latest, latest)
  const visible = rows.slice(start, start + historySize)
  const selected = popup && visible.find(row => row.message.id === popup.id)
  const atEnd = useRef(target === undefined)
  const previous = useRef(lastId)

  async function openMenu(row: ChatMessage, button: HTMLButtonElement) {
    button.focus({ preventScroll: true })
    try {
      const { MessageMenu } = await import('../menus.web')
      // The member may already have left this message while loading the menu.
      if (document.activeElement === button) setPopup({ id: row.message.id, anchor: button, Menu: MessageMenu })
    } catch { showError('Das Menü konnte nicht geladen werden. Bitte versuche es erneut.') }
  }

  /** Show the original of a reply, even if it is further back than the visible messages. */
  function jump(id: string) {
    const index = rows.findIndex(row => row.message.id === id)
    if (index < 0) return
    anchor.current = reading.current = null
    atEnd.current = false
    setPopup(undefined)
    setOffset(index >= start && index < start + historySize ? start : historyStart(rows.length, index))
    setTarget({ index, id, focus: true })
  }

  function turnPage(older: boolean) {
    const edge = older ? content.current?.querySelector<HTMLElement>('[data-row]') : content.current?.querySelector<HTMLElement>('[data-row]:last-of-type')
    if (!edge || anchor.current) return
    anchor.current = { node: edge, top: edge.getBoundingClientRect().top }
    reading.current = null
    atEnd.current = false
    setPopup(undefined)
    setOffset(older ? Math.max(0, start - historyStep) : Math.min(latest, start + historyStep))
  }

  useLayoutEffect(() => {
    const view = scroller.current
    if (!view) return
    const saved = anchor.current
    if (saved) {
      view.scrollTop += saved.node.getBoundingClientRect().top - saved.top
      anchor.current = null
    }
    if (lastOwn && previous.current !== lastId) {
      atEnd.current = true
      setOffset(undefined)
    }
    previous.current = lastId
    if (atEnd.current) view.scrollTop = view.scrollHeight
  }, [start, lastId, lastOwn])

  // scrollIntoView can move the app shell as well as the history on WebKit.
  // Position only our scrollport, synchronously before the first paint.
  useLayoutEffect(() => {
    const view = scroller.current
    const row = content.current?.querySelector<HTMLElement>('[data-target]')
    if (!target || !view || !row) return
    const box = row.getBoundingClientRect()
    view.scrollTop += box.top - view.getBoundingClientRect().top - Math.max(0, (view.clientHeight - box.height) / 2)
    // The quote may have left the page with its keyboard focus.
    if (target.focus) row.focus({ preventScroll: true })
  }, [target])

  // Follow the latest messages through image loads and reflow. Further up, compensate
  // only for width changes, leaving pagination and intentional expansion in control.
  useLayoutEffect(() => {
    const view = scroller.current
    if (!view || !content.current) return
    const observer = new ResizeObserver(() => {
      const resized = width.current !== view.clientWidth
      width.current = view.clientWidth
      if (atEnd.current) {
        if (view.scrollHeight - view.clientHeight - view.scrollTop > 1) view.scrollTop = view.scrollHeight
      } else if (!anchor.current) {
        const saved = reading.current
        if (resized && saved?.node.isConnected) {
          view.scrollTop += saved.node.getBoundingClientRect().top - view.getBoundingClientRect().top - saved.top
        }
        reading.current = readingPosition(view)
      }
    })
    observer.observe(content.current)
    observer.observe(view)
    return () => observer.disconnect()
  }, [])

  function scroll(view: HTMLDivElement) {
    // The browser may clamp scrollTop to a shorter history before ResizeObserver runs.
    if (width.current && width.current !== view.clientWidth) return
    const below = view.scrollHeight - view.clientHeight - view.scrollTop
    atEnd.current = start === latest && below < 48
    reading.current = atEnd.current ? null : readingPosition(view)
    if (anchor.current || report || selected) return
    if (view.scrollTop < 48 && start > 0) turnPage(true)
    else if (below < 48 && start < latest) turnPage(false)
    else setOffset(atEnd.current ? undefined : start)
  }

  return (
    <div
      ref={scroller} className="message-scroller" role="log" aria-label="Nachrichtenverlauf" tabIndex={0}
      onScroll={event => scroll(event.currentTarget)}
    >
      <div ref={content} className="message-column" style={{ maxWidth: contentWidth }}>
        {start > 0 && <button className="history-page" disabled={!!report} onClick={() => turnPage(true)}>Ältere Nachrichten</button>}
        <div>
          {visible.map((row, i) => (
            <div key={row.message.id} data-row="" data-target={start + i === target?.index ? '' : undefined} tabIndex={-1}
              className={target?.id === row.message.id ? 'linked-message' : undefined}>
              {row.newDay && <DaySeparator time={row.message.zeit} />}
              {row.firstUnread && <UnreadLine />}
              <div className={row.own ? 'message own' : 'message'}>
                <Bubble row={row} group={group} account={account} onJump={report ? undefined : jump} {...handlers} />
                {!row.message.anruf && (
                  <div className="message-actions">
                    {features.replies && row.delivery !== 'sending' && row.delivery !== 'failed' && (
                      <button type="button" className="action" aria-label={`Auf Nachricht von ${row.message.von} antworten`} title="Antworten" onClick={() => handlers.onReply(row.message)}>
                        <Icon name="reply" size={16} />
                      </button>
                    )}
                    <button type="button" className="action" aria-label="Weitere Aktionen" title="Weitere Aktionen"
                      aria-haspopup="menu" aria-expanded={row === selected} data-popup-open={row === selected ? '' : undefined}
                      onClick={event => void openMenu(row, event.currentTarget)}>
                      <span aria-hidden="true" className="message-more">•••</span>
                    </button>
                  </div>
                )}
              </div>
              {report === row.message.id && <ReportButton section="nachrichten" id={report} author={row.message.von} onClose={() => setReport(undefined)} />}
            </div>
          ))}
        </div>
        {start < latest && <button className="history-page" disabled={!!report} onClick={() => turnPage(false)}>Neuere Nachrichten</button>}
        <div className="typing" aria-live="polite">{typing}</div>
      </div>
      {popup && selected && <popup.Menu key={popup.id} row={selected} anchor={popup.anchor} features={features} account={account}
        onReport={() => setReport(popup.id)} onClose={() => setPopup(undefined)} {...handlers} />}
    </div>
  )
}
