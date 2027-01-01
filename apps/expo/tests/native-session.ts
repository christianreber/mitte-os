// The session tests supply foreground events in place of a mobile OS.
export const Platform = { OS: 'ios' }
let listener: ((state: string) => void) | undefined
export const AppState = {
  currentState: 'active',
  addEventListener(_type: string, handler: typeof listener) {
    listener = handler
    return { remove() { listener = undefined } }
  },
  change(state: string) {
    AppState.currentState = state
    listener?.(state)
  }
}
