import { lazy, Suspense, useState, type MouseEvent } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import type { TextStyle } from 'react-native'

import { attachmentUrl, serverOrigin } from '@/data/config'
import { usePendingUpload, useSelection } from '@/data/workspace'
import { resolveLink } from '@/domain/links'
import { parseMarkdown } from '@/domain/markdown'
import type { Block, Inline } from '@/domain/markdown'
import { referenceTitle } from '@/domain/reference-title'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { Icon } from './icon'
import { openLink } from './open-link'
import { Photo } from './photo'
import { RecordingPlayer } from './recording-player'
import { T } from './text'

const PdfPreview = lazy(() => import('./pdf-preview').then(module => ({ default: module.PdfPreview })))
const monospace = isWeb ? 'ui-monospace, Menlo, monospace' : process.env.EXPO_OS === 'ios' ? 'Menlo' : 'monospace'

// Keep normal browser links for copy, open-in-new-tab and keyboard shortcuts.
function externalProps(href: string) {
  return isWeb ? { href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } : { onPress: () => { void openLink(href) } }
}

function linkProps(href: string) {
  const target = resolveLink(href, serverOrigin)
  if (!target) return {}
  if (target.kind === 'external') return externalProps(target.url)
  if (!isWeb) return { onPress: () => { void openLink(href) } }
  return { href, onClick: (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    void openLink(href)
  } }
}

function Reference({ node }: { node: Extract<Inline, { type: 'link' }> }) {
  const label = useSelection(({ data, profile }) => referenceTitle(node.href, data, profile))
  return <T accessibilityRole="link" {...linkProps(node.href)} style={styles.mention}>{label ?? <InlineText nodes={node.children} />}</T>
}

function InlineText({ nodes }: { nodes: Inline[] }) {
  return nodes.map((node, index) => {
    if (node.type === 'text') return node.text
    if (node.type === 'break') return '\n'
    if (node.type === 'code') return <T key={index} style={styles.inlineCode}>{node.text}</T>
    if (node.type === 'link') {
      if (node.mention) return <Reference key={index} node={node} />
      return <T key={index} accessibilityRole="link" {...linkProps(node.href)} style={styles.link}><InlineText nodes={node.children} /></T>
    }
    if (node.type === 'attachment') return node.name
    return <T key={index} style={emphasis[node.type]}><InlineText nodes={node.children} /></T>
  })
}

function Attachment({ block }: { block: Extract<Block, { type: 'attachment' }> }) {
  const [ratio, setRatio] = useState(4 / 3)
  const [failed, setFailed] = useState(false)
  if (usePendingUpload(block.id)) return <T muted>{block.name}</T>
  if (block.kind === 'pdf') return (
    <Suspense fallback={<T muted>{block.name}</T>}>
      <PdfPreview source={`/api/bilder/${block.id}`} label={block.name} />
    </Suspense>
  )
  if (block.kind === 'video') return <RecordingPlayer source={`/api/bilder/${block.id}`} label={block.name} />
  if (block.kind === 'image' && !failed) {
    return (
      <Pressable accessibilityRole="link" accessibilityLabel={block.name} {...externalProps(attachmentUrl(block.id))} style={styles.picture}>
        <Photo
          source={attachmentUrl(block.id)} label={block.name}
          style={[styles.image, { aspectRatio: Math.min(2.4, Math.max(0.6, ratio)) }]}
          onSize={(width, height) => { if (height) setRatio(width / height) }} onError={() => setFailed(true)}
        />
      </Pressable>
    )
  }
  return (
    <Pressable accessibilityRole="link" style={styles.file} {...externalProps(attachmentUrl(block.id))}>
      <Icon name={block.kind === 'image' ? 'image' : 'document'} size={20} color={colors.accent} />
      <T variant="label" numberOfLines={1} style={styles.shrink}>{failed ? `${block.name} (Bild nicht verfügbar)` : block.name}</T>
    </Pressable>
  )
}

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case 'paragraph': return <T selectable><InlineText nodes={block.children} /></T>
    case 'heading': return <T selectable variant="heading" role="heading" aria-level={Math.min(6, block.level + 2)}><InlineText nodes={block.children} /></T>
    case 'code': return <ScrollView horizontal style={styles.code}><T selectable style={styles.codeText}>{block.text}</T></ScrollView>
    case 'quote': return <View style={styles.quote}><Blocks blocks={block.children} /></View>
    case 'rule': return <View style={styles.rule} />
    case 'attachment': return <Attachment key={block.id} block={block} />
    case 'list': return (
      <View role="list" style={styles.list}>
        {block.items.map((item, index) => (
          <View key={index} role="listitem" style={styles.item}>
            <T muted style={styles.marker}>{block.start === null ? '•' : `${block.start + index}.`}</T>
            <View style={styles.shrink}><Blocks blocks={item} /></View>
          </View>
        ))}
      </View>
    )
    case 'table': return (
      <ScrollView horizontal>
        <View style={styles.table}>
          {block.rows.map((row, index) => (
            <View key={index} style={styles.tableRow}>
              {row.cells.map((cell, cellIndex) => (
                <View key={cellIndex} style={styles.cell}><T variant={row.header ? 'label' : 'body'}><InlineText nodes={cell} /></T></View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    )
  }
}

const Blocks = ({ blocks }: { blocks: Block[] }) => blocks.map((block, index) => <BlockView key={index} block={block} />)

export function Markdown({ content }: { content: string }) {
  return <View style={styles.root}><Blocks blocks={parseMarkdown(content)} /></View>
}

const emphasis: Record<'strong' | 'em' | 'strike', TextStyle> = {
  strong: { fontWeight: '600' }, em: { fontStyle: 'italic' }, strike: { textDecorationLine: 'line-through' }
}
const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  shrink: { flexShrink: 1, gap: spacing.xs },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  mention: { color: colors.accent, fontWeight: '500' },
  inlineCode: { fontFamily: monospace, fontSize: isWeb ? 13 : 14, backgroundColor: colors.muted },
  code: { backgroundColor: colors.muted, borderRadius: radius.sm, padding: spacing.md },
  codeText: { fontFamily: monospace, fontSize: 13, lineHeight: 19 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.line, paddingLeft: spacing.md, gap: spacing.sm },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.textMuted, marginVertical: spacing.sm },
  list: { gap: spacing.xs },
  item: { flexDirection: 'row', gap: spacing.sm },
  marker: { minWidth: 16 },
  picture: { width: 420, maxWidth: '100%' },
  image: { width: '100%', objectFit: 'contain', borderRadius: radius.md },
  file: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignSelf: 'flex-start', maxWidth: '100%' },
  table: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  cell: { width: 160, padding: spacing.sm }
})
