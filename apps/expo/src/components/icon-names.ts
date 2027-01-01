import type { SymbolViewProps } from 'expo-symbols'

type SystemSymbols = Extract<SymbolViewProps['name'], object>

/** `web` is the id in the icon sprite of the web app, `path` replaces a missing one. The others are system symbols. */
export const icons = {
  search: { web: 'suche', ios: 'magnifyingglass', android: 'search' },
  home: { web: 'start', ios: 'house', android: 'home' },
  tasks: { web: 'aufgaben', ios: 'checkmark.circle', android: 'task_alt' },
  discussions: { web: 'diskussion', ios: 'bubble.left.and.bubble.right', android: 'forum' },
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
  copy: { web: 'liste', ios: 'doc.on.doc', android: 'content_copy' },
  image: { web: 'bild', ios: 'photo', android: 'image' },
  poll: { web: 'vergleich', ios: 'chart.bar', android: 'bar_chart' },
  document: { web: 'seite', ios: 'doc.text', android: 'description' },
  video: { web: 'vorschau', ios: 'play.rectangle', android: 'play_circle' },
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
  finance: { web: 'finanzen', ios: 'eurosign.circle', android: 'euro' },
  location: { web: 'ort', ios: 'mappin', android: 'place' },
  projects: { web: 'projekte', ios: 'folder', android: 'folder' },
  teams: { web: 'teams', ios: 'person.3', android: 'groups' },
  settings: { web: 'einstellungen', ios: 'gearshape', android: 'settings' },
  signOut: { web: 'aus', ios: 'rectangle.portrait.and.arrow.right', android: 'logout' },
  phone: { web: 'telefon', ios: 'phone', android: 'call' },
  bell: { web: 'glocke', ios: 'bell', android: 'notifications' },
  bookmark: { web: 'lesezeichen', ios: 'bookmark', android: 'bookmark' },
  edit: { web: 'stift', ios: 'pencil', android: 'edit' },
  clock: { web: 'verlauf', ios: 'clock', android: 'schedule' },
  help: { web: 'team', ios: 'hands.sparkles', android: 'volunteer_activism' },
  warning: { web: 'info', ios: 'exclamationmark.circle', android: 'error' }
} satisfies Record<string, { web: string; path?: string; ios: SystemSymbols['ios']; android: SystemSymbols['android'] }>

export type IconName = keyof typeof icons
export type IconProps = { name: IconName; size?: number; color?: string }
