import { randomUUID } from 'expo-crypto'
import { Link, router, useLocalSearchParams } from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, View } from 'react-native'

import { AccountLayout, AccountPage } from '@/components/account-layout'
import { Anchor } from '@/components/anchor'
import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Comment } from '@/components/comment'
import { Composer } from '@/components/composer'
import { DiscussionTitle, DiscussionBody } from '@/components/discussion-editor-fields'
import { Field } from '@/components/form'
import { changeFilter, Chips, Empty, Row, Section } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { MorningIcon } from '@/components/morning-icon'
import { showError, showNotice } from '@/components/notice'
import { ListPage, Page } from '@/components/page'
import { ReportableHeader, ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { toUploads, withAttachments } from '@/data/attachments'
import { setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { useComment } from '@/data/use-comment'
import { save, useSelection, useWorkspace } from '@/data/workspace'
import { addComment } from '@/domain/submissions'
import { appendEdition, canCloseTicket, createTicket } from '@/domain/library'
import { fullDate, relativeTime } from '@/domain/time'
import type { Document, Feedback } from '@/domain/types'

import { morning, useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

type Area = 'dokumente' | 'feedback'
const missing = <MissingScreen text="Dieser Eintrag ist nicht mehr verfügbar." />

export function LibraryScreen() {
  const documents = useSelection(state => state.data.dokumente)
  const hidden = useSelection(state => state.profile.sperren)
  const entries = useMemo(() => (documents ?? []).flatMap(article => {
    const current = article.fassungen.at(-1)
    if (!current || hidden?.includes(['dokumente', article.id, -article.fassungen.length].join('/'))) return []
    return [{ ...current, article: article.id, comments: article.kommentare?.filter(item => !item.geloescht).length ?? 0 }]
  }).sort((a, b) => b.zeit - a.zeit), [documents, hidden])
  return <ListPage title="Dokumentation" data={entries} keyOf={item => item.article}
    actions={[{ label: 'Neuer Artikel', icon: 'add', onPress: () => router.push('/library/new') }]}
    empty={<Empty icon="knowledge" text="Noch keine Artikel." />}
    renderItem={({ item }) => <Row title={item.titel} subtitle={item.person + ' · ' + relativeTime(item.zeit)} href={'/library/' + item.article}
      leading={<MorningIcon name="book" color={morning.muted} />} trailing={<View style={styles.line}>
        {item.comments > 0 && <><MorningIcon name="discussions" size={15} color={morning.muted} /><T variant="small" muted>{item.comments}</T></>}
        <MorningIcon name="next" size={14} color={morning.muted} />
      </View>} />} />
}

function FeedbackTabs({ closed = false }: { closed?: boolean }) {
  return (
    <Chips label="Ticketstatus" value={closed ? 'closed' : 'open'} options={[{ value: 'open', label: 'Offen' }, { value: 'closed', label: 'Erledigt' }]}
      onChange={value => changeFilter(value === 'closed' ? '/support/closed' : '/support')} />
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
    <DiscussionBody label={ticket ? 'Beschreibung' : 'Artikeltext'} value={draft.body} disabled={busy} draftKey={key}
      change={body => set({ ...draft, body })} onPicking={setPicking} />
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
    <Composer draftKey={key} placeholder="Kommentar schreiben" sendLabel="Kommentieren" busy={busy} onSend={send}
      source={section === 'dokumente' ? { art: 'wissen', id: entry.id } : undefined} />
  </>
}

function ArticleAction({ href, label, icon }: { href: string; label: string; icon: 'history' | 'document' | 'discussions' }) {
  const { target } = useMorning()
  return <Link href={href} asChild>
    <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.line, { minHeight: target, flexWrap: 'nowrap' }])}>
      <MorningIcon name={icon} size={16} color={morning.muted} />
      <T variant="small" muted>{label}</T>
    </Pressable>
  </Link>
}

export function ArticleScreen() {
  const { id, view, comment } = useLocalSearchParams<{ id: string; view?: string; comment?: string }>()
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
        <View style={styles.bylineActions}>
          {!view && <ArticleAction label="Versionsverlauf" icon="history" href={base + '/history'} />}
          {latest && <ArticleAction label="Bearbeiten" icon="document" href={base + '/edit'} />}
        </View>
      </View>
    </ReportableHeader>
    {view && <Row title="Aktuelle Version" leading={<MorningIcon name="document" color={morning.accent} />} href={base} />}
    {(view === 'history' || version) && (
      <Section title="Versionsverlauf">
        {revisions.map((revision, index) => <Row key={revision.id} selected={number === index + 1} title={'Version ' + (index + 1)}
          leading={<Avatar morning name={revision.person} size={26} />}
          subtitle={revision.person + ' · ' + fullDate(revision.zeit)}
          trailing={index + 1 === revisions.length ? <T variant="small" color={morning.green}>Aktuell</T>
            : <MorningIcon name={number === index + 1 ? 'check' : 'next'} color={morning.muted} size={15} />}
          href={base + '/v' + (index + 1)} />).reverse()}
      </Section>
    )}
    <Markdown content={edition.inhalt} />
    {latest && <View style={styles.articleActions}>
      {!comment && view !== 'comments' && <ArticleAction icon="discussions"
        label={'Kommentare (' + (article.kommentare ?? []).filter(item => !item.geloescht).length + ')'} href={base + '/comments'} />}
      <EventSourcePanel source={{ art: 'wissen', id }} />
    </View>}
    {(view === 'comments' || !!comment) && <Thread section="dokumente" entry={article} />}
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
  bylineActions: { marginLeft: 'auto', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, alignItems: 'center' },
  articleActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.sm,
    marginTop: spacing.sm, paddingTop: spacing.md, borderTopColor: morning.line, borderTopWidth: 1 },
  ticketActions: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center', justifyContent: 'space-between' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }
})
