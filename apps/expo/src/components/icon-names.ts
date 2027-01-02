import type { SymbolViewProps } from 'expo-symbols'

type SystemSymbols = Extract<SymbolViewProps['name'], object>

/** `web` is the id in the icon sprite of the web app, `path` paints directly, including in menus mounted on demand. The others are system symbols. */
export const icons = {
  search: { web: 'suche', ios: 'magnifyingglass', android: 'search' },
  home: { web: 'start', ios: 'house', android: 'home' },
  tasks: { web: 'aufgaben', ios: 'checkmark.circle', android: 'task_alt' },
  discussions: { web: 'diskussion', ios: 'bubble.left.and.bubble.right', android: 'forum' },
  chat: { web: 'chat', ios: 'bubble.left', android: 'chat_bubble_outline' },
  messages: { web: 'post', ios: 'envelope', android: 'mail' },
  members: { web: 'team', ios: 'person.2', android: 'group' },
  more: { web: 'liste', ios: 'ellipsis', android: 'more_horiz' },
  account: { web: 'person', ios: 'person.crop.circle', android: 'account_circle' },
  add: { web: 'plus', ios: 'plus', android: 'add' },
  close: { web: 'schliessen', ios: 'xmark', android: 'close' },
  check: { web: 'haken', ios: 'checkmark', android: 'check' },
  up: { web: 'hoch', ios: 'arrow.up', android: 'arrow_upward' },
  down: { web: 'runter', ios: 'arrow.down', android: 'arrow_downward' },
  next: { web: 'rechts', ios: 'chevron.right', android: 'chevron_right' },
  send: { web: 'pfeil', ios: 'arrow.up', android: 'arrow_upward' },
  reply: { web: '', path: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v4', ios: 'arrowshape.turn.up.left', android: 'reply' },
  react: { web: 'zustimmung', ios: 'face.smiling', android: 'add_reaction' },
  copy: { web: '', path: 'M11 8h6q4 0 4 4v5q0 4-4 4h-6q-4 0-4-4v-5q0-4 4-4ZM3 15V7q0-4 4-4h6q3 0 3 2', ios: 'doc.on.doc', android: 'content_copy' },
  image: { web: 'bild', ios: 'photo', android: 'image' },
  poll: { web: 'vergleich', ios: 'chart.bar', android: 'bar_chart' },
  document: { web: '', path: 'M8 17H16M8 13H12M13 2.5V3C13 5.83 13 7.24 13.88 8.12C14.76 9 16.17 9 19 9H19.5M20 10.66V14C20 17.77 20 19.66 18.83 20.83C17.66 22 15.77 22 12 22C8.23 22 6.34 22 5.17 20.83C4 19.66 4 17.77 4 14V9.46C4 6.21 4 4.59 4.89 3.49C5.07 3.27 5.27 3.07 5.49 2.89C6.59 2 8.21 2 11.46 2C12.16 2 12.51 2 12.84 2.11C12.9 2.14 12.97 2.17 13.03 2.2C13.34 2.34 13.59 2.59 14.09 3.09L18.83 7.83C19.41 8.41 19.7 8.7 19.85 9.06C20 9.43 20 9.84 20 10.66Z', ios: 'doc.text', android: 'description' },
  video: { web: 'vorschau', ios: 'play.rectangle', android: 'play_circle' },
  download: { web: 'herunterladen', ios: 'arrow.down.to.line', android: 'download' },
  link: { web: 'link', ios: 'arrow.up.right.square', android: 'open_in_new' },
  calendar: { web: 'kalender', ios: 'calendar', android: 'calendar_today' },
  decision: { web: 'entscheidung', ios: 'signpost.right', android: 'signpost' },
  knowledge: { web: 'buch', ios: 'book', android: 'menu_book' },
  interface: { web: 'maske', ios: 'rectangle.split.2x1', android: 'web' },
  code: { web: 'code', ios: 'chevron.left.forwardslash.chevron.right', android: 'code' },
  idea: { web: 'produkt', ios: 'lightbulb', android: 'lightbulb' },
  research: { web: 'forschung', ios: 'magnifyingglass', android: 'science' },
  database: { web: 'daten', ios: 'cylinder', android: 'storage' },
  cloud: { web: 'wolke', ios: 'cloud', android: 'cloud' },
  security: { web: 'zugang', ios: 'lock', android: 'lock' },
  lock: { web: 'schloss', ios: 'lock', android: 'lock' },
  finance: { web: 'finanzen', ios: 'eurosign.circle', android: 'euro' },
  location: { web: 'ort', ios: 'mappin', android: 'place' },
  projects: { web: 'projekte', ios: 'folder', android: 'folder' },
  teams: { web: 'teams', ios: 'person.3', android: 'groups' },
  settings: { web: 'einstellungen', ios: 'gearshape', android: 'settings' },
  signOut: { web: 'aus', ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  phone: { web: 'telefon', ios: 'phone', android: 'call' },
  bell: { web: 'glocke', ios: 'bell', android: 'notifications' },
  bookmark: { web: 'lesezeichen', ios: 'bookmark', android: 'bookmark' },
  // Keep the entire glyph in the menu's first paint, even before WebKit resolves SVG references.
  trash: { web: 'loeschen', path: 'M18.85 16.37L19.5 6H4.5L5.15 16.37C5.32 19.04 5.4 20.37 6.26 21.19C7.13 22 8.47 22 11.14 22H12.86C15.53 22 16.87 22 17.74 21.19C18.6 20.37 18.68 19.04 18.85 16.37ZM16 6H21M16 6L15.38 4.34C15 3.34 14.81 2.83 14.44 2.5C14.32 2.4 14.19 2.31 14.05 2.23C13.61 2 13.07 2 12 2C10.93 2 10.39 2 9.95 2.23C9.81 2.31 9.68 2.4 9.56 2.5C9.19 2.83 9 3.34 8.62 4.34L8 6M16 6H8M3 6H8M9.5 11V17M14.5 11V17', ios: 'trash', android: 'delete' },
  edit: { web: 'stift', path: 'M15.21 5.98L16.62 4.58C17.39 3.81 18.65 3.81 19.42 4.58C20.19 5.35 20.19 6.61 19.42 7.38L18.02 8.79M15.21 5.98L6.98 14.22C5.93 15.26 5.41 15.78 5.06 16.42C4.7 17.06 4.34 18.56 4 20C5.44 19.66 6.94 19.3 7.58 18.94C8.22 18.59 8.74 18.07 9.78 17.02L18.02 8.79M15.21 5.98L18.02 8.79M11 20H17', ios: 'pencil', android: 'edit' },
  clock: { web: 'verlauf', ios: 'clock', android: 'schedule' },
  help: { web: 'team', ios: 'hands.sparkles', android: 'volunteer_activism' },
  warning: { web: 'info', path: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 16v-4M12 8.25h.12', ios: 'exclamationmark.circle', android: 'error' }
} satisfies Record<string, { web: string; path?: string; ios: SystemSymbols['ios']; android: SystemSymbols['android'] }>

export type IconName = keyof typeof icons
export type IconProps = { name: IconName; size?: number; color?: string }
