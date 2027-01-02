import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { serverOrigin } from '@/data/config'
import { previewOrigin } from '@/domain/native-origin'
import { geist, georgia, morning, useMorning } from '@/theme/morning'

import { Icon } from './icon'
import { PanelClose } from './morning-panel'

type Versions = { mac: string | null; windows: { version: string; beta: boolean } | null }

// The preview gateway does not serve desktop releases or their metadata.
const isPreview = serverOrigin === previewOrigin
const downloadPath = isPreview ? 'https://mitte.de/os/download/' : '/os/download/'

function Download({ file, label, close }: { file: string; label: string; close: () => void }) {
  const { compact, type, target } = useMorning()
  const [hovered, setHovered] = useState(false)
  // React Native Web turns these into an anchor.
  const anchor: object = { href: downloadPath + file, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }
  return (
    <Pressable accessibilityRole="link" {...anchor} onPress={close} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      style={[styles.link, { minHeight: compact ? 38 : target }, hovered && styles.hovered]}>
      <Text style={[styles.label, { fontSize: type.body }]}>{label}</Text>
      <Icon name="download" size={18} color={morning.muted} />
    </Pressable>
  )
}

/** The links always lead to the current version, even when the version details are missing. */
export function AppDownloads({ close, dismiss }: { close: () => void; dismiss: () => void }) {
  const { type } = useMorning()
  const [versions, setVersions] = useState<Versions>()
  useEffect(() => {
    if (isPreview) return
    const query = new AbortController()
    fetch('/os/download/stand', { credentials: 'omit', signal: query.signal })
      .then(reply => reply.ok ? reply.json() : undefined).then(setVersions).catch(() => undefined)
    return () => query.abort()
  }, [])
  const windows = versions?.windows
  const meta = [styles.meta, { fontSize: type.meta }]
  const version = (number?: string | null) => number ? 'Version ' + number + ' · ' : ''
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.head}>
        <Text role="heading" aria-level={2} style={styles.title}>Mitte App laden</Text>
        <PanelClose onPress={dismiss} />
      </View>
      {isPreview && <Text style={meta}>Die Links führen zu den veröffentlichten Desktop-Apps auf mitte.de.</Text>}
      <Text role="heading" aria-level={3} style={styles.system}>{windows?.beta ? 'Windows · Beta' : 'Windows'}</Text>
      {windows && !windows.beta
        ? <Download file="windows" label="Windows automatisch erkennen" close={close} />
        : !isPreview && <Text style={meta}>Bei einer unsignierten Beta kann Windows vor einem unbekannten Herausgeber warnen.</Text>}
      <Download file="windows-x64" label="Windows mit Intel oder AMD" close={close} />
      <Download file="windows-arm64" label="Windows mit ARM64" close={close} />
      <Text style={meta}>{version(windows?.version)}Den Systemtyp findest du unter „Einstellungen → System → Info“.</Text>
      <View style={styles.line} />
      <Text role="heading" aria-level={3} style={styles.system}>Mac</Text>
      <Download file="mac-arm64" label="Mac mit Apple-Chip" close={close} />
      <Download file="mac-x64" label="Mac mit Intel-Prozessor" close={close} />
      <Text style={meta}>{version(versions?.mac)}Ab macOS 13. Den Chip findest du im Apple-Menü unter „Über diesen Mac“.</Text>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: { padding: 20, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...georgia(), color: morning.text, fontSize: 22, letterSpacing: -0.5 },
  system: { ...geist(615), color: morning.text, fontSize: 15 },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 12, borderRadius: 9,
    borderWidth: 1, borderColor: morning.line },
  hovered: { backgroundColor: morning.sidebar },
  label: { ...geist(), color: morning.text, flex: 1 },
  meta: { ...geist(), color: morning.muted, lineHeight: 18 },
  line: { height: 1, backgroundColor: morning.line, marginVertical: 8 }
})
