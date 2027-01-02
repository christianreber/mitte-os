import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import type { ChoiceProps } from './choice'
import { MorningIcon } from './morning-icon'

// The top layer escapes scrolling toolbars and the editor's clipped columns.
// Anchor to the visible viewport, including when a touch keyboard is open.
function positionMenu(button: HTMLButtonElement, menu: HTMLDivElement) {
  const viewport = window.visualViewport
  const place = () => {
    const rect = button.getBoundingClientRect()
    const left = (viewport?.offsetLeft ?? 0) + 12
    const top = (viewport?.offsetTop ?? 0) + 12
    const width = (viewport?.width ?? window.innerWidth) - 24
    const height = (viewport?.height ?? window.innerHeight) - 24
    const below = top + height - rect.bottom - 5
    const above = rect.top - top - 5
    menu.style.minWidth = Math.min(width, Math.max(rect.width, 182)) + 'px'
    menu.style.maxWidth = Math.min(width, 340) + 'px'
    menu.style.maxHeight = Math.min(410, height * 0.68, Math.max(above, below)) + 'px'
    menu.style.left = Math.max(left, Math.min(rect.left, left + width - menu.offsetWidth)) + 'px'
    const y = below >= menu.offsetHeight ? rect.bottom + 5 : rect.top - 5 - menu.offsetHeight
    menu.style.top = Math.max(top, Math.min(y, top + height - menu.offsetHeight)) + 'px'
  }

  menu.showPopover?.()
  place()
  const observer = new ResizeObserver(place)
  observer.observe(button)
  observer.observe(menu)
  viewport?.addEventListener('resize', place)
  viewport?.addEventListener('scroll', place)
  window.addEventListener('resize', place)
  return () => {
    observer.disconnect()
    viewport?.removeEventListener('resize', place)
    viewport?.removeEventListener('scroll', place)
    window.removeEventListener('resize', place)
  }
}

export function Choice({ label, options, value, onChange, icon, shortcut, disabled, compact = false }: ChoiceProps & { compact?: boolean }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const search = useRef({ prefix: '', time: 0 })
  const [active, setActive] = useState<number | null>(null)
  const selected = Math.max(0, options.findIndex(item => item.value === value))
  const open = active !== null && !disabled && options.length > 0
  const index = Math.min(active ?? selected, options.length - 1)

  useLayoutEffect(() => {
    if (!open) return
    const trigger = button.current!
    const list = menu.current!
    const cleanup = positionMenu(trigger, list)
    const dismiss = (event: Event) => {
      if (!event.composedPath().includes(list) && !event.composedPath().includes(trigger)) setActive(null)
    }
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('scroll', dismiss, true)
    return () => {
      cleanup()
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('scroll', dismiss, true)
    }
  }, [open])

  useLayoutEffect(() => {
    const list = menu.current
    const item = list?.children[index] as HTMLElement | undefined
    if (!list || !item) return
    const bottom = item.offsetTop + item.offsetHeight
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 5
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 5
  }, [open, index])

  function commit(next: string) {
    setActive(null)
    button.current?.focus({ preventScroll: true })
    if (next !== value) onChange(next)
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return
    if (key === 'Escape' && open) setActive(null)
    else if (key === 'Enter' || key === ' ') {
      if (open) commit(options[index]!.value)
      else setActive(selected)
    } else if (key === 'ArrowDown') setActive(Math.min(index + 1, options.length - 1))
    else if (key === 'ArrowUp') setActive(Math.max(index - 1, 0))
    else if (key === 'Home') setActive(0)
    else if (key === 'End') setActive(options.length - 1)
    else if (key.length === 1) {
      const now = event.timeStamp
      const previous = search.current
      const letter = key.toLocaleLowerCase('de')
      const prefix = now - previous.time < 600 && previous.prefix !== letter ? previous.prefix + letter : letter
      search.current = { prefix, time: now }
      for (let i = 0; i < options.length; i++) {
        const next = (index + i + (prefix.length === 1 ? 1 : 0)) % options.length
        if (options[next]!.label.toLocaleLowerCase('de').startsWith(prefix)) {
          setActive(next)
          break
        }
      }
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  const picker = (
    <>
      <button ref={button} id={id} type="button" className="choice-trigger" disabled={disabled || !options.length}
        role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? id + '-list' : undefined} aria-activedescendant={open ? id + '-' + index : undefined}
        onKeyDown={navigate} onBlur={() => setActive(null)} onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          setActive(open ? null : selected)
        }}>
        {icon ?? (compact && <MorningIcon name="list" size={16} color="currentColor" />)}
        <span>{options[selected]?.label}</span>
        <MorningIcon name="down" size={16} color="currentColor" />
      </button>
      {open && (
        <div ref={menu} className="choice-menu" popover="manual" role="listbox" id={id + '-list'}
          aria-label={label} onMouseDown={event => event.preventDefault()}>
          {options.map((item, i) => (
            <div key={item.value} role="option" aria-selected={i === selected} data-active={index === i || undefined}
              id={id + '-' + i} onClick={() => commit(item.value)}
              onPointerMove={event => { if (event.pointerType === 'mouse') setActive(i) }}>
              <span>{item.label}</span>
              <MorningIcon name="check" size={16} color="currentColor" />
            </div>
          ))}
        </div>
      )}
    </>
  )
  if (shortcut) return <div className="choice-split">{shortcut}{picker}</div>
  return compact || icon ? picker : <div className="choice"><label htmlFor={id}>{label}</label>{picker}</div>
}
