import { useLocalSearchParams } from 'expo-router'
import { Menu } from '@base-ui/react/menu'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { ReportButton } from '@/components/report-button'
import { useWorkspace } from '@/data/workspace'
import { Icon } from '@/components/icon'
import { reactionEmojis, reactionNames } from '@/domain/chat'
import { contentWidth } from '@/theme/tokens'

import { Bubble, DaySeparator, UnreadLine } from './bubble'
import type { ChatFeatures, ChatHandlers, ChatMessage, MessageListProps } from './types'

type ActionProps = Pick<ChatHandlers, 'onReply' | 'onReact' | 'onCopy'> & { row: ChatMessage; features: ChatFeatures; account: number; onReport: () => void }

/** Appears on hover and focus. The menu itself comes from Base UI, which also handles the keyboard. */
function MessageActions({ onReport, row, features, account, onReply, onReact, onCopy }: ActionProps) {
  const { profile } = useWorkspace()
  const { message } = row
  const stored = row.delivery !== 'sending' && row.delivery !== 'failed'
  return (
    <div className="message-actions">
      {stored && features.replies && (
        <button type="button" className="action" aria-label={`Auf Nachricht von ${message.von} antworten`} title="Antworten" onClick={() => onReply(message)}>
          <Icon name="reply" size={16} />
        </button>
      )}
      <Menu.Root modal={false}>
        <Menu.Trigger className="action" aria-label="Weitere Aktionen" title="Weitere Aktionen"><Icon name={features.reactions ? 'react' : 'more'} size={16} /></Menu.Trigger>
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
              {profile.sperren && !row.own && stored && <Menu.Item className="menu-item" onClick={onReport}>Nachricht melden</Menu.Item>}
              <Menu.Item className="menu-item" onClick={() => onCopy(message)}><Icon name="copy" size={16} />Text kopieren</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </div>
  )
}

export function MessageList({ rows, group, features, typing, account, ...handlers }: MessageListProps) {
  const { message } = useLocalSearchParams<{ message?: string }>()
  const [report, setReport] = useState<string>()
  const target = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  const last = rows.at(-1)
  const lastId = last?.message.id
  const lastOwn = !!last?.own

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
    if (!view) return
    if (lastOwn) atEnd.current = true
    if (atEnd.current) view.scrollTop = view.scrollHeight
  }, [lastId, lastOwn])
  useLayoutEffect(() => {
    if (!target.current || !message) return
    atEnd.current = false
    target.current.scrollIntoView({ block: 'center' })
  }, [message])

  return (
    <div
      ref={scroller} className="message-scroller" role="log" aria-label="Nachrichtenverlauf" tabIndex={0}
      onScroll={({ currentTarget: view }) => { atEnd.current = view.scrollHeight - view.clientHeight - view.scrollTop < 48 }}
    >
      <div ref={content} className="message-column" style={{ maxWidth: contentWidth }}>
        {rows.map(row => (
          <div key={row.message.id} ref={message === row.message.id ? target : undefined} className={message === row.message.id ? 'linked-message' : undefined}>
            {row.newDay && <DaySeparator time={row.message.zeit} />}
            {row.firstUnread && <UnreadLine />}
            <div className={`message${row.own ? ' own' : ''}`}>
              <Bubble row={row} group={group} account={account} {...handlers} />
              {!row.message.anruf && <MessageActions onReport={() => setReport(row.message.id)} row={row} features={features} account={account} {...handlers} />}
            </div>
            {report === row.message.id && <ReportButton section="nachrichten" id={report} author={row.message.von} onClose={() => setReport(undefined)} />}
          </div>
        ))}
        <div className="typing" aria-live="polite">{typing}</div>
      </div>
    </div>
  )
}
