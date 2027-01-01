import { randomUUID } from 'expo-crypto'
import { router, useLocalSearchParams } from 'expo-router'
import { useRef, useState } from 'react'
import { Platform, StyleSheet, View } from 'react-native'

import { AccountLayout, AccountPage } from '@/components/account-layout'
import { Anchor } from '@/components/anchor'
import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Comment } from '@/components/comment'
import { Composer } from '@/components/composer'
import { DiscussionTitle, DiscussionBody } from '@/components/discussion-editor-fields'
import { DocumentLayout, useDocuments } from '@/components/document-rail'
import { EditorImages } from '@/components/editor-images'
import { Field } from '@/components/form'
import { Chips, Empty, Row, Section } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { MorningIcon } from '@/components/morning-icon'
import { showError, showNotice } from '@/components/notice'
import { ListPage, Page } from '@/components/page'
import { ReportableHeader, ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { toUploads, withAttachments } from '@/data/attachments'
import { setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { useComment } from '@/data/use-comment'
import { save, useWorkspace } from '@/data/workspace'
import { addComment } from '@/domain/submissions'
import { appendEdition, canCloseTicket, createTicket } from '@/domain/library'
import { fullDate, relativeTime } from '@/domain/time'
import type { Document, Feedback } from '@/domain/types'

import { morning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

type Area = 'dokumente' | 'feedback'
const missing = <MissingScreen text="Dieser Eintrag ist nicht mehr verfügbar." />

export function LibraryScreen() {
  const [query, setQuery] = useState('')
  const entries = useDocuments(query)
  return <ListPage title="Dokumentation" data={entries} keyOf={item => item.article}
    actions={[{ label: 'Neuer Artikel', icon: 'add', onPress: () => router.push('/library/new') }]}
    top={<Field label="Artikel suchen" value={query} onChangeText={setQuery} />}
    empty={<Empty icon="knowledge" text={query ? 'Keine passenden Artikel.' : 'Noch keine Artikel.'} />}
    renderItem={({ item }) => <Row title={item.titel} subtitle={item.person + ' · ' + relativeTime(item.zeit)} href={'/library/' + item.article}
      leading={<MorningIcon name="book" color={morning.muted} />} trailing={<View style={styles.line}>
        {item.comments > 0 && <><MorningIcon name="discussions" size={15} color={morning.muted} /><T variant="small" muted>{item.comments}</T></>}
        <MorningIcon name="next" size={14} color={morning.muted} />
      </View>} />} />
}

function FeedbackTabs({ closed = false }: { closed?: boolean }) {
  return (
    <Chips label="Ticketstatus" value={closed ? 'closed' : 'open'} options={[{ value: 'open', label: 'Offen' }, { value: 'closed', label: 'Erledigt' }]}
      onChange={value => router.replace(value === 'closed' ? '/support/closed' : '/support')} />
  )
}

export function FeedbackScreen({ closed = false }: { closed?: boolean }) {
  const { data } = useWorkspace()
  const last = (item: Feedback) => item.kommentare.findLast(entry => !entry.geloescht)?.zeit ?? item.zeit
  const entries = data.feedback.filter(ticket => ticket.erledigt === closed).sort((a, b) => last(b) - last(a))
  return (
    <AccountLayout>
      <ListPage title="Feedback" data={entries} keyOf={ticket => ticket.id}
        actions={[{ label: 'Neues Feedback', icon: 'add', onPress: () => router.push('/support/new') }]}
        top={<FeedbackTabs closed={closed} />}
        empty={<Empty icon="check" text={closed ? 'Keine abgeschlossenen Tickets.' : 'Keine offenen Tickets.'} />}
        renderItem={({ item }) => <Row title={item.titel} href={'/support/' + item.id}
          trailing={<MorningIcon name="next" size={14} color={morning.muted} />}
          subtitle={(item.art === 'fehler' ? 'Fehler' : 'Funktionswunsch') + ' · ' + relativeTime(last(item))} />} />
    </AccountLayout>
  )
}

type Draft = { id: string; version: string; base?: string; title: string; body: string; kind: Feedback['art'] }
export function EntryEditor({ ticket = false, id }: { ticket?: boolean; id?: string }) {
  const { profile, data } = useWorkspace()
  const { report } = useLocalSearchParams<{ report?: string }>()
  const reporting = ticket && report === 'screen'
  const key = [profile.id, reporting ? 'screen-report' : ticket ? 'ticket' : 'article', id ?? 'new'].join('/')
  const latest = data.dokumente.find(article => article.id === id)?.fassungen.at(-1)
  const [ids] = useState(() => ({ id: randomUUID(), version: randomUUID() }))
  const [draft, set, clear] = useFormDraft<Draft>(key, {
    ...ids, base: latest?.id, kind: 'fehler',
    title: reporting ? 'Anzeigefehler (' + Platform.OS + ')' : latest?.titel ?? '', body: latest?.inhalt ?? ''
  })
  const { images } = useDraft(key)
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const locked = useRef(false)
  if (id && !latest) return missing
  const conflict = latest?.id !== draft.base && latest?.id !== draft.version
  const title = draft.title.trim()
  const body = withAttachments(draft.body, images)
  const target = id && !conflict ? id : draft.id
  function discard() {
    clear()
    setDraft(key, { images: [] })
  }
  async function submit() {
    if (locked.current || picking || !title || !body) return
    const name = conflict && title === latest?.titel ? title + ' (Kopie)' : title
    if (name.length > 160) return showError('Bitte kürze den Titel der Kopie.')
    locked.current = true
    setBusy(true)
    try {
      const fields = { titel: name, inhalt: body, zeit: Date.now(), person: profile.name }
      const options = { images: toUploads(images) }
      const result = ticket
        ? await save('feedback', target, current => createTicket(current, {
            id: target, ...fields, art: draft.kind, erledigt: false, kommentare: []
          }), options)
        : await save('dokumente', target, current => appendEdition(current, target, conflict ? undefined : draft.base, { ...fields, id: draft.version }), options)
      if (!result.ok) return showError(result.message)
      discard()
      router.replace((ticket ? '/support/' : '/library/') + target)
    } finally { locked.current = false; setBusy(false) }
  }
  const EditorPage = ticket ? AccountPage : Page
  return <EditorPage title={ticket ? 'Feedback' : id ? 'Artikel bearbeiten' : 'Neuer Artikel'}>
    {conflict && <T role="alert">Es gibt eine neue Version. Dein Original bleibt erhalten. Du kannst deinen Entwurf als Kopie speichern.</T>}
    {ticket ? <>
      <FeedbackTabs />
      <T variant="heading" role="heading" aria-level={2}>{draft.kind === 'fehler' ? 'Fehler melden' : 'Funktion vorschlagen'}</T>
      <Chips label="Art des Feedbacks" value={draft.kind}
        options={[{ value: 'fehler', label: 'Fehler' }, { value: 'wunsch', label: 'Funktion vorschlagen' }]} onChange={kind => set({ ...draft, kind })} />
      <Field label="Titel" value={draft.title} maxLength={160} editable={!busy} onChangeText={title => set({ ...draft, title })} />
    </> : <DiscussionTitle label="Titel" value={draft.title} disabled={busy} change={title => set({ ...draft, title })} />}
    {reporting && <T muted>Was hast du vor dem Fehler gemacht? Bitte lass persönliche Daten und private Inhalte weg.</T>}
    {ticket ? <>
      <Field label="Beschreibung" value={draft.body} maxLength={100000} multiline editable={!busy} onChangeText={body => set({ ...draft, body })} />
      <EditorImages draftKey={key} disabled={busy} onPicking={setPicking} />
    </> : <DiscussionBody label="Artikeltext" value={draft.body} disabled={busy} draftKey={key}
      change={body => set({ ...draft, body })} onPicking={setPicking} />}
    <T muted>Für alle Mitglieder sichtbar</T>
    <View style={ticket && styles.ticketActions}>
      <Button label={ticket ? 'Ticket erstellen' : conflict ? 'Als Kopie speichern' : 'Speichern'} icon={ticket ? 'send' : undefined}
        busy={busy} disabled={picking || !title || !body} onPress={submit} />
      <Button label="Entwurf verwerfen" disabled={busy || picking} variant="plain" onPress={() => {
        discard()
        router.replace(ticket ? '/support' : id ? '/library/' + id : '/library')
      }} />
    </View>
  </EditorPage>
}

function Thread({ section, entry }: { section: Area; entry: Feedback | Document }) {
  const { profile } = useWorkspace()
  const { comment } = useLocalSearchParams<{ comment?: string }>()
  const key = [profile.id, section, entry.id, 'comments'].join('/')
  const { busy, send } = useComment(key, entry.kommentare?.length ?? 0, ({ content, now, images, offset }) => {
    const next = { person: profile.name, zeit: now, inhalt: content }
    return save(section, entry.id, current => addComment(current, next, offset), { images })
  })
  return <>
    <T variant="heading">Kommentare</T>
    {(entry.kommentare ?? []).map((item, index) => (
      <Anchor key={index} active={Number(comment) === index + 1}>
        {profile.sperren?.includes([section, entry.id, index + 1].join('/')) ? <T muted>Kommentar in Prüfung.</T> :
          <Comment comment={item} report={{ section, id: entry.id, index: index + 1 }} />}
      </Anchor>
    ))}
    <Composer draftKey={key} placeholder="Kommentar schreiben" sendLabel="Kommentieren" busy={busy} onSend={send} />
  </>
}

export function ArticleScreen() {
  const { id, view, comment } = useLocalSearchParams<{ id: string; view?: string; comment?: string }>()
  return <DocumentLayout id={id}>
    <ArticleContent id={id} view={view} comment={comment} />
  </DocumentLayout>
}

function ArticleContent({ id, view, comment }: { id: string; view?: string; comment?: string }) {
  const { data, profile } = useWorkspace()
  const article = data.dokumente.find(doc => doc.id === id)
  if (!article) return missing
  if (view === 'edit') return <EntryEditor key={id} id={id} />
  const revisions = article.fassungen
  const version = view?.match(/^v(\d+)$/)?.[1]
  const number = version ? Number(version) : revisions.length
  const edition = revisions[number - 1]
  if (!edition) return missing
  if (profile.sperren?.includes(['dokumente', id, -number].join('/'))) return <Page title="Dokumentation"><T>Artikel in Prüfung.</T></Page>
  const base = '/library/' + id
  const latest = number === revisions.length
  return <Page title={edition.titel}>
    <ReportableHeader label="Artikeloptionen" report={{ section: 'dokumente', id, author: edition.person, index: -number }}>
      <View style={styles.line}>
        <Avatar morning name={edition.person} size={28} />
        <T variant="small">{edition.person}</T>
        <T muted variant="small">{fullDate(edition.zeit)} · Version {number}</T>
      </View>
    </ReportableHeader>
    {view && <Row title="Aktuelle Version" leading={<MorningIcon name="document" color={morning.accent} />} href={base} />}
    {view === 'history' || version ? (
      <Section title="Versionsverlauf">
        {revisions.map((revision, index) => <Row key={revision.id} selected={number === index + 1} title={'Version ' + (index + 1)}
          leading={<Avatar morning name={revision.person} size={26} />}
          subtitle={revision.person + ' · ' + fullDate(revision.zeit)}
          trailing={index + 1 === revisions.length ? <T variant="small" color={morning.green}>Aktuell</T>
            : <MorningIcon name={number === index + 1 ? 'check' : 'next'} color={morning.muted} size={15} />}
          href={base + '/v' + (index + 1)} />).reverse()}
      </Section>
    ) : <Row title="Versionsverlauf" leading={<MorningIcon name="history" size={16} color={morning.muted} />} href={base + '/history'} />}
    <Markdown content={edition.inhalt} />
    {latest && <Row title="Bearbeiten" leading={<MorningIcon name="document" size={16} color={morning.muted} />} href={base + '/edit'} />}
    {latest && <EventSourcePanel source={{ art: 'wissen', id }} />}
    {view === 'comments' || comment ? <Thread section="dokumente" entry={article} />
      : latest && <Row leading={<MorningIcon name="discussions" size={16} color={morning.muted} />} title={'Kommentare (' + (article.kommentare ?? []).filter(item => !item.geloescht).length + ')'} href={base + '/comments'} />}
  </Page>
}

export function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { data, profile } = useWorkspace()
  const [busy, setBusy] = useState(false)
  const entry = data.feedback.find(item => item.id === id)
  if (!entry) return missing
  async function toggle(ticket: Feedback) {
    setBusy(true)
    const result = await save('feedback', ticket.id, current => current && canCloseTicket(current, profile)
      ? { ...current, erledigt: !ticket.erledigt } : null)
    setBusy(false)
    if (!result.ok) return showError(result.message)
    showNotice(ticket.erledigt ? 'Ticket wieder geöffnet.' : 'Ticket abgeschlossen.')
  }
  return <AccountPage title={entry.titel}>
    <T muted>{entry.person} · {entry.erledigt ? 'Abgeschlossen' : 'Offen'} · Für alle Mitglieder sichtbar</T>
    {!profile.sperren?.includes('feedback/' + id + '/0') && <Markdown content={entry.inhalt} />}
    {canCloseTicket(entry, profile) && <Button variant="secondary" label={entry.erledigt ? 'Wieder öffnen' : 'Abschließen'} busy={busy} onPress={() => toggle(entry)} />}
    <ReportButton section="feedback" id={entry.id} author={entry.person} />
    <Thread section="feedback" entry={entry} />
  </AccountPage>
}

const styles = StyleSheet.create({
  ticketActions: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center', justifyContent: 'space-between' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }
})
