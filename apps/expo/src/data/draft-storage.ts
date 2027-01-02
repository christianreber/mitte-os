const key = 'mitte.expo.writing.v1'

function read() {
  try { return window.sessionStorage.getItem(key) } catch { return null }
}

// Separate tabs can work on different versions. Do not copy drafts to localStorage.
export const draftStorage = {
  async read() { return read() },
  write(raw: string | null) {
    try {
      if (raw) window.sessionStorage.setItem(key, raw)
      else window.sessionStorage.removeItem(key)
    } catch {
      try { window.sessionStorage.removeItem(key) } catch { /* Storage is disabled. */ }
    }
  },
  onHide(flush: () => void, shouldWarn: (raw: string | null) => boolean) {
    if (typeof document === 'undefined') return () => {}
    const hide = () => { if (document.hidden) flush() }
    const unload = (event: BeforeUnloadEvent) => {
      flush()
      if (!shouldWarn(read())) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', unload)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('beforeunload', unload)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', flush)
    }
  }
}
