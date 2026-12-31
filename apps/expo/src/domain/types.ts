/**
 * Shapes delivered by `/api/stand`. The German field names are the stored
 * wire format shared with the web app, the MCP server and the database.
 */
export type Section = 'teams' | 'projekte' | 'aufgaben' | 'fragen' | 'dokumente' | 'nachrichten' | 'feedback'
export const sections: Section[] = ['teams', 'projekte', 'aufgaben', 'fragen', 'dokumente', 'nachrichten', 'feedback']

export type Poll = {
  optionen: string[]
  mehrfach: boolean
  ohneNamen: boolean
  frist: number | null
  zentral?: boolean
  titel?: string
}

export type Votes = { anzahl?: number; zustimmung?: string[]; ablehnung?: string[] }

export type Comment = {
  person: string
  inhalt: string
  zeit: number
  bearbeitet?: true
  geloescht?: true
  umfrage?: Poll
}

export type Reply = Comment & Votes & { antwortAuf?: number }

export type HistoryStep = {
  person: string
  zeit: number
  abgeschlossen?: boolean
  ergebnis?: string
  grund?: string
}

export type Discussion = Votes & {
  id: string
  titel: string
  grund: string
  projekt: string
  person: string
  zeit: number
  entwurf: ''
  verlauf: HistoryStep[]
  beitraege: Reply[]
  bearbeitet?: true
  vorstellung?: true
  umfrage?: Poll
}

export type TaskStatus = 'offen' | 'arbeit' | 'fertig' | 'abgelehnt'
export type TaskPriority = 'hoch' | 'normal' | 'niedrig'

export type Task = {
  id: string
  nummer: number
  titel: string
  inhalt: string
  person: string
  erstelltVon: string
  projekt: string
  prioritaet: TaskPriority
  status: TaskStatus
  release?: string
  fertig: boolean
  hilfe?: { faehigkeiten: string; aufwand: string; kontakt: string; einstieg: boolean; zeit: number }
  frage?: string
  kommentare: Comment[]
  umfrage?: Poll
}

export type Message = {
  id: string
  an: string | string[]
  von: string
  zeit: number
  inhalt: string
  gelesen: string[]
  /** Set by the service. A guest answers in a conversation it is no member of, `an` then lists everyone. */
  bot?: 'gast' | 'mitglied'
  umfrage?: Poll
  anruf?: 'verpasst'
  /** Only written when the server supports chat replies. */
  antwortAuf?: string
}

export type Release = { id: string; version: string; titel: string; ziel: string; status: string; datum: string }
export type Project = {
  id: string
  titel: string
  ziel: string
  person: string
  symbol?: string
  team: string
  phase: number
  releases?: Release[]
}
export type Team = { id: string; name: string; mitglieder: string[] }
export type Document = { id: string; fassungen: { id: string; titel: string; inhalt: string; person: string; zeit: number }[] }
export type Feedback = { id: string; titel: string; person: string; zeit: number; inhalt: string; erledigt: boolean }

export type Member = {
  konto: number
  name: string
  status: string
  ort?: string
  beitrag?: string
  foto?: string
  kontakt?: Record<string, string>
  /** Adapter of an automatic account, for example `devin`. */
  bot?: string
  /** Karma from merged pull requests of a bot. Missing without any and on older servers. */
  prKarma?: { punkte: number; anzahl: number }
}

export type BotStatus = 'wartet' | 'arbeitet' | 'rueckfrage' | 'pausiert' | 'fertig' | 'fehler' | 'beendet'
/** Belongs either to the accounts of a private conversation or to a discussion. */
export type BotSession = {
  bot: number
  kreis: number[] | null
  diskussion: string | null
  aktiv: boolean
  status: BotStatus
  adresse: string | null
  links: string[]
}

export type Entries = {
  teams: Team
  projekte: Project
  aufgaben: Task
  fragen: Discussion
  dokumente: Document
  nachrichten: Message
  feedback: Feedback
}
export type Entry = Entries[Section]
export type WorkspaceData = { [S in Section]: Entries[S][] } & { konten: Member[] }

export type Profile = {
  id: number
  name: string
  mail: string
  verwaltung: boolean
  /** Set by servers that support replies, reactions and typing in the chat. */
  chat?: boolean
  staging?: boolean
  /** Entries under review as `section/id/number`. Missing when the service offers no reports. */
  sperren?: string[]
  /** Names of all bots, including blocked ones. */
  botnamen?: string[]
  /** Accounts of the bots whose provider is set up. */
  botsBereit?: number[]
  botsitzungen?: BotSession[]
  hinweise?: { id: string | number; art: string; ziel: string }[]
  persoenlich?: { stand?: number; gruppen?: Record<string, number>; gelesen?: Record<string, number> }
}

export type Snapshot = {
  daten: WorkspaceData
  fassungen: Record<string, number>
  version: number
  profil: Profile
}
/** With `basis`, unchanged entries arrive as bare ids. */
export type DeltaSnapshot = Omit<Snapshot, 'daten'> & {
  basis?: number
  daten: { [S in Section]: (Entries[S] | string)[] } & { konten: Member[] }
}
