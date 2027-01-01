import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputKeyPressEvent } from 'react-native'

import { Icon } from '@/components/icon'
import { Chips, Row } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { T } from '@/components/text'
import { WorkspaceHeader } from '@/components/workspace-header'
import type { useDevelopment } from '@/data/development'
import { useFormDraft } from '@/data/drafts'
import { noteActivity } from '@/data/polling'
import { proposedLabel, suggestedVariant, taskCommand, type Development, type Detail, type Variant } from '@/domain/development'
import { geist, morning, useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { Deployments } from './development-delivery'
import { Commit, Connection, Settings, Status } from './development-shared'

type Props = Pick<ReturnType<typeof useDevelopment>, 'busy' | 'submit'> & { project: Development }
type Panel = 'examples' | 'project' | 'model'
const sections = [{ value: 'sessions', label: 'Sessions' }, { value: 'deployments', label: 'Deployments' }]
const examples = {
  original: 'Ergänze vor der siebenstelligen Commit-ID das Wort „Ausgangscommit“. Die Kopierfunktion soll weiterhin die vollständige ID übernehmen.',
  basis: 'Zeige die ersten zehn Zeichen der Commit-ID mit der Beschriftung „Basis“. Die Kopierfunktion soll weiterhin die vollständige ID übernehmen.'
}
const names = { original: 'Ausgangscommit anzeigen', basis: 'Basis auf 10 Zeichen erweitern' }

function Tool({ label, selected, disabled, onPress, children, pill }: {
  label: string; selected?: boolean; disabled?: boolean; onPress: () => void; children: ReactNode; pill?: boolean
}) {
  const [hover, setHover] = useState(false)
  const { target } = useMorning()
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} aria-pressed={selected}
      disabled={disabled} onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
      style={({ pressed }) => [styles.tool, { minHeight: Math.max(target, 34), minWidth: Math.max(target, 34) },
        pill && styles.pill, (hover || pressed) && styles.hover, selected && styles.selected]}>
      {children}
    </Pressable>
  )
}

export function Composer({ project, busy, submit, parent }: Props & { parent?: Detail }) {
  const { phone, compact } = useMorning()
  const key = 'development/' + project.viewer.id + '/' + (parent ? 'follow/' + parent.id + '/' : '')
  const [variant, setVariant, clearVariant] = useFormDraft<Variant>(key + 'variant', parent?.variant ?? 'original')
  const originalDraft = useFormDraft(key + 'prompt/original', '')
  const basisDraft = useFormDraft(key + 'prompt/basis', '')
  const [prompt, setPrompt, clearPrompt] = variant === 'original' ? originalDraft : basisDraft
  const [panel, setPanel] = useState<Panel>()
  const [planning, setPlanning] = useState(false)
  const [narrow, setNarrow] = useState(false)
  const [focused, setFocused] = useState(false)
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const { compose } = useLocalSearchParams<{ compose?: string }>()
  const plan = planning || !project.quickStart
  const label = plan ? 'Plan erstellen' : 'Auftrag senden'
  const ready = !busy && !!prompt.trim()
  const small = phone || !!parent
  const target = project.channel ? suggestedVariant(prompt, variant) : 'original'
  const connected = project.connection?.status === 'connected'
  const follow = parent?.baseCommit === project.baseCommit
  const visibleExamples = panel === 'examples' || (!parent && !prompt.trim() && !panel)
  const toggle = (name: Panel) => setPanel(panel === name ? undefined : name)

  useEffect(() => {
    if (!parent && compose === '1') {
      input.current?.focus()
      router.setParams({ compose: undefined })
    }
  }, [compose, parent])

  // Only deliberate example selections prefill an untouched draft.
  function choose(option: Variant) {
    if (busy) return
    const [text, edit] = option === 'original' ? originalDraft : basisDraft
    if (!text) edit(examples[option])
    setVariant(option)
    setPanel(undefined)
    input.current?.focus()
  }

  async function send() {
    if (!ready) return
    const task = { prompt: prompt.trim(), variant: target, baseCommit: project.baseCommit, ...(follow && { parentId: parent.id }) }
    const result = await submit(taskCommand(project, task, plan))
    if (result) {
      clearPrompt()
      clearVariant()
      setPanel(undefined)
      router.push(`/entwicklung/${result.id}`)
    }
  }

  function keyPress(event: TextInputKeyPressEvent) {
    const key = event.nativeEvent as unknown as KeyboardEvent
    if (key.isComposing) return
    if (key.key === 'Escape') setPanel(undefined)
    if (key.key !== 'Enter' || key.shiftKey || (!compact && !key.ctrlKey && !key.metaKey)) return
    event.preventDefault()
    void send()
  }

  return (
    <View style={[styles.composer, parent && styles.follow]}>
      <View nativeID="development-composer" style={[styles.box, focused && styles.focus]}>
        <TextInput ref={input} autoFocus={compact && !parent} multiline aria-label={follow ? 'Folgeauftrag' : 'Auftrag'}
          placeholder={follow ? 'Was soll als Nächstes passieren?' : 'Beschreibe deine Aufgabe…'}
          value={prompt} editable={!busy} maxLength={2000}
          rows={Math.min(6, Math.max(parent ? 1 : 2, prompt.split('\n').length))}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          onKeyPress={keyPress} onChange={noteActivity} onChangeText={setPrompt}
          style={[styles.input, !parent && styles.tall]} placeholderTextColor={morning.muted} selectionColor={morning.accent} />
        <View style={styles.tools} onLayout={event => setNarrow(event.nativeEvent.layout.width < 310)}>
          <Tool disabled={busy} label="Beispiele" selected={panel === 'examples'} onPress={() => toggle('examples')}>
            <MorningIcon name="add" size={20} />
          </Tool>
          {!small && <Tool label="Projekt und Branch" selected={panel === 'project'} onPress={() => toggle('project')}>
            <Icon name="projects" size={16} /><T style={styles.toolText}>MITTE OS</T>
            <T muted style={styles.toolText}>{project.branch ?? project.baseCommit.slice(0, 7)}</T>
            <MorningIcon name="down" size={14} color={morning.muted} />
          </Tool>}
          <View style={styles.grow} />
          {project.quickStart && <Tool label="Planen" selected={planning} disabled={busy} onPress={() => setPlanning(!planning)}>
            {!narrow && <MorningIcon name="list" size={16} color={planning ? morning.accent : morning.muted} />}
            <T style={styles.toolText} color={planning ? morning.accent : morning.muted}>Planen</T>
          </Tool>}
          <Tool label="Modelloptionen" selected={panel === 'model'} onPress={() => toggle('model')}>
            {connected && <View style={styles.connected} />}
            <T style={styles.toolText}>Testmodell</T>{!narrow && <MorningIcon name="down" size={14} />}
          </Tool>
          <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!ready} accessibilityState={{ disabled: !ready }}
            onPress={send} style={({ pressed }) => [styles.send, !compact && styles.touch, !ready && styles.disabled, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator size="small" color={morning.white} /> : <MorningIcon name="arrowUp" size={21} color={morning.white} />}
          </Pressable>
        </View>
      </View>
      {small && !parent && <View style={styles.center}>
        <Tool label="Projekt und Branch" selected={panel === 'project'} onPress={() => toggle('project')}>
          <Icon name="projects" color={morning.muted} size={15} /><T muted variant="small">MITTE OS</T>
          <T muted variant="small">{project.branch ?? project.baseCommit.slice(0, 7)}</T><MorningIcon name="down" size={13} />
        </Tool>
      </View>}
      {panel === 'project' && <View style={styles.panel}>
        <View style={styles.tools}><Icon name="code" /><T variant="label">MITTE OS</T><Commit value={project.baseCommit} /></View>
        <T muted variant="small">Deine Session ist privat und bleibt 24 Stunden verfügbar. Änderungen laufen isoliert in der Cloud.</T>
      </View>}
      {panel === 'model' && <View style={styles.panel}>
        <Settings project={project} />
        <Connection key={project.connection?.revision} project={project} busy={busy} submit={submit} />
      </View>}
      {panel === 'examples' && <T variant="small" muted style={styles.hint}>Beispiel oder gespeicherten Entwurf einfügen</T>}
      {visibleExamples && <View style={styles.examples}>
        {(project.channel ? ['original', 'basis'] as const : ['original'] as const).map(option => (
          <Tool pill key={option} label={names[option]} disabled={busy} onPress={() => choose(option)}>
            <Icon name={option === 'original' ? 'code' : 'copy'} color={morning.muted} size={15} />
            <T variant="small">{names[option]}</T>
          </Tool>
        ))}
      </View>}
      {!!prompt.trim() && <T variant="small" muted role="status" style={styles.hint}>
        {plan ? 'Nur planen' : 'Testlauf · 0 €'} · {follow ? 'Gleiche Basis' : 'MITTE OS'} · Nur die Anzeige „{proposedLabel(target, project.baseCommit)}“
        {!plan && !connected ? ' · Senden verbindet das Testmodell für 15 Min.' : ''}
      </T>}
    </View>
  )
}

export function Overview({ project, submit, busy }: Props) {
  const { phone, inset } = useMorning()
  const { compose } = useLocalSearchParams<{ compose?: string }>()
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  useEffect(() => {
    if (compose === '1') scroll.current?.scrollTo({ y: 0 })
  }, [compose])
  return (
    <View style={styles.grow}>
      <WorkspaceHeader title="Entwicklung" />
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, { paddingHorizontal: phone ? 16 : inset }]}>
        <View style={styles.column}>
          <View style={[styles.hero, phone && styles.heroPhone]}>
            <T role="heading" aria-level={1} style={[styles.title, phone && styles.mobileTitle]}>Was möchtest du bauen?</T>
            <Composer project={project} submit={submit} busy={busy} />
          </View>
          <Results key={compose ?? 'default'} project={project} />
        </View>
      </ScrollView>
    </View>
  )
}

function Results({ project }: { project: Development }) {
  const [section, setSection] = useState('sessions')
  const [query, setQuery] = useState<string>()
  const current = project.channel?.current
  const sessions = project.sessions.filter(item => !query?.trim() || item.title.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <>
      <View style={styles.tabs}>
        <View style={styles.grow}><Chips label="Entwicklung" options={sections} value={section} onChange={setSection} /></View>
        {section === 'sessions' && !!project.sessions.length && <Tool label="Sessions durchsuchen" selected={query !== undefined}
          onPress={() => setQuery(query === undefined ? '' : undefined)}><MorningIcon name="search" color={morning.muted} size={17} /></Tool>}
      </View>
      {section === 'sessions' ? <>
        {query !== undefined && <TextInput autoFocus aria-label="Sessions filtern" style={styles.search}
          placeholder="Sessions durchsuchen" placeholderTextColor={morning.muted} value={query} onChangeText={setQuery} />}
        {sessions.length ? sessions.map(item => (
          <Row key={item.id} href={`/entwicklung/${item.id}`} title={item.title} lines={1}
            subtitle={[item.owned ? 'MITTE OS' : 'Mit dir geteilt', new Date(item.updatedAt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })].join(' · ')}
            trailing={<Status item={item} />} />
        )) : <T muted variant="small" style={styles.empty}>{query ? 'Keine passenden Sessions.' : 'Hier erscheinen deine Aufträge und geteilte Sessions.'}</T>}
      </> : project.channel ? <View style={styles.deployments}>
        <Deployments channel={project.channel} project={project}>
          <Commit channel key={project.channel.revision} value={project.baseCommit}
            preview={current && proposedLabel(current.variant, project.baseCommit)} />
        </Deployments>
      </View> : <T muted>Deployments sind für dieses Projekt noch nicht verfügbar.</T>}
    </>
  )
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0, minHeight: 0 },
  page: { alignItems: 'center', paddingBottom: 52 },
  column: { width: '100%', maxWidth: 768 },
  hero: { paddingTop: 108, paddingBottom: 46, gap: 25 },
  heroPhone: { paddingTop: 44, paddingBottom: 28, gap: 20 },
  title: { ...geist(525), fontSize: 33, lineHeight: 42, letterSpacing: -1.15, textAlign: 'center' },
  mobileTitle: { fontSize: 25, lineHeight: 32, letterSpacing: -0.75 },
  composer: { gap: 10, minWidth: 0 },
  follow: { paddingBottom: 10, paddingTop: 6 },
  box: { padding: 10, gap: 8, backgroundColor: morning.card, borderRadius: 24,
    borderWidth: 1, borderColor: morning.line, boxShadow: '0px 2px 6px rgba(38,36,32,0.055), 0px 1px 2px rgba(38,36,32,0.025)' },
  focus: { borderColor: '#908C85' },
  input: { ...geist(), color: morning.text, fontSize: 16, lineHeight: 24, marginHorizontal: 9, paddingVertical: 6, minHeight: 36, maxHeight: 156 },
  tall: { minHeight: 62 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 3, alignItems: 'center' },
  tool: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 8, borderRadius: 22 },
  toolText: { ...geist(525), fontSize: 13, lineHeight: 19 },
  center: { alignItems: 'center' },
  pill: { paddingHorizontal: 14, gap: 8, borderColor: morning.line, borderWidth: 1 },
  hover: { backgroundColor: morning.sidebar },
  selected: { backgroundColor: morning.selected },
  send: { alignItems: 'center', justifyContent: 'center', borderRadius: 22, height: 36, width: 36, marginLeft: 4, backgroundColor: morning.text },
  touch: { height: 44, width: 44 },
  disabled: { backgroundColor: '#C4C1BA' },
  pressed: { opacity: 0.75 },
  connected: { width: 6, height: 6, borderRadius: 3, backgroundColor: morning.green },
  examples: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8 },
  panel: { padding: spacing.md, borderRadius: 16, gap: spacing.sm, backgroundColor: morning.sidebar },
  hint: { textAlign: 'center', paddingHorizontal: 6 },
  tabs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: 1, borderColor: morning.line },
  search: { marginVertical: 8, padding: 11, ...geist(), fontSize: 15, backgroundColor: morning.card, color: morning.text, borderRadius: 12, borderWidth: 1, borderColor: morning.line },
  empty: { paddingVertical: 24, textAlign: 'center' },
  deployments: { paddingVertical: 24, gap: spacing.lg }
})
