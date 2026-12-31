import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import type { TextStyle } from 'react-native'

import { attachmentUrl, webUrl } from '@/data/config'
import { unsentImage, useWorkspace } from '@/data/workspace'
import { parseMarkdown } from '@/domain/markdown'
import type { Block, Inline } from '@/domain/markdown'
import type { WorkspaceData } from '@/domain/types'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { Icon } from './icon'
import { openLink } from './open-link'
import { Photo } from './photo'
import { T } from './text'

const monospace = isWeb ? 'ui-monospace, Menlo, monospace' : process.env.EXPO_OS === 'ios' ? 'Menlo' : 'monospace'

/** Mentions show the current name, not the one from the time of writing. */
function mentioned(href: string, data: WorkspaceData) {
  const id = /^\/os\/mitglieder\/(\d+)$/.exec(href)?.[1]
  return id ? data.konten.find(entry => String(entry.konto) === id) : undefined
}

function InlineText({ nodes }: { nodes: Inline[] }) {
  const { data, profile } = useWorkspace()
  return nodes.map((node, index) => {
    if (node.type === 'text') return node.text
    if (node.type === 'break') return '\n'
    if (node.type === 'code') return <T key={index} style={styles.inlineCode}>{node.text}</T>
    if (node.type === 'link') {
      const member = node.mention ? mentioned(node.href, data) : undefined
      return (
        <T
          key={index} accessibilityRole="link" onPress={() => { void openLink(node.href) }}
          style={node.mention ? [styles.mention, member?.konto === profile.id && styles.ownMention] : styles.link}
        >{member ? `@${member.name}` : <InlineText nodes={node.children} />}</T>
      )
    }
    if (node.type === 'attachment') return node.name
    return <T key={index} style={emphasis[node.type]}><InlineText nodes={node.children} /></T>
  })
}

function Attachment({ block }: { block: Extract<Block, { type: 'attachment' }> }) {
  const [ratio, setRatio] = useState(4 / 3)
  const [failed, setFailed] = useState(false)
  // Keep the first source, so the image does not load again as soon as it is saved.
  const [source] = useState(() => unsentImage(block.id) ?? attachmentUrl(block.id))
  if (block.kind === 'image' && !failed) {
    return (
      <Photo
        source={source} label={block.name}
        style={[styles.image, { aspectRatio: Math.min(2.4, Math.max(0.6, ratio)) }]}
        onSize={(width, height) => { if (height) setRatio(width / height) }} onError={() => setFailed(true)}
      />
    )
  }
  return (
    <Pressable
      accessibilityRole="link" style={styles.file} disabled={failed}
      onPress={() => { void openLink(webUrl(`/api/bilder/${block.id}`)) }}
    >
      <Icon name={block.kind === 'video' ? 'video' : block.kind === 'image' ? 'image' : 'document'} size={20} color={colors.accent} />
      <T variant="label" numberOfLines={1} style={styles.shrink}>{failed ? `${block.name} (Bild nicht verfügbar)` : block.name}</T>
    </Pressable>
  )
}

function BlockView({ block, selectable }: { block: Block; selectable: boolean }) {
  switch (block.type) {
    case 'paragraph': return <T selectable={selectable}><InlineText nodes={block.children} /></T>
    case 'heading': return <T selectable={selectable} variant="heading" role="heading" aria-level={Math.min(6, block.level + 2)}><InlineText nodes={block.children} /></T>
    case 'code': return <ScrollView horizontal style={styles.code}><T selectable={selectable} style={styles.codeText}>{block.text}</T></ScrollView>
    case 'quote': return <View style={styles.quote}><Blocks blocks={block.children} selectable={selectable} /></View>
    case 'rule': return <View style={styles.rule} />
    case 'attachment': return <Attachment block={block} />
    case 'list': return (
      <View role="list" style={styles.list}>
        {block.items.map((item, index) => (
          <View key={index} role="listitem" style={styles.item}>
            <T muted style={styles.marker}>{block.start === null ? '•' : `${block.start + index}.`}</T>
            <View style={styles.shrink}><Blocks blocks={item} selectable={selectable} /></View>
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

type BlocksProps = { blocks: Block[]; selectable: boolean }
const Blocks = ({ blocks, selectable }: BlocksProps) =>
  blocks.map((block, index) => <BlockView key={index} block={block} selectable={selectable} />)

/** `selectable` has to be off where a long press opens actions, otherwise the phone shows its own menu as well. */
export function Markdown({ content, selectable = true }: { content: string; selectable?: boolean }) {
  return <View style={styles.root}><Blocks blocks={parseMarkdown(content)} selectable={selectable} /></View>
}

const emphasis: Record<'strong' | 'em' | 'strike', TextStyle> = {
  strong: { fontWeight: '600' }, em: { fontStyle: 'italic' }, strike: { textDecorationLine: 'line-through' }
}
const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  shrink: { flexShrink: 1, gap: spacing.xs },
  link: { color: colors.accent, textDecorationLine: 'underline' },
  mention: { color: colors.accent, fontWeight: '500' },
  ownMention: { fontWeight: '600', backgroundColor: colors.accentSoft, borderRadius: 4, paddingHorizontal: isWeb ? 3 : 0 },
  inlineCode: { fontFamily: monospace, fontSize: isWeb ? 13 : 14, backgroundColor: colors.muted },
  code: { backgroundColor: colors.muted, borderRadius: radius.sm, padding: spacing.md },
  codeText: { fontFamily: monospace, fontSize: 13, lineHeight: 19 },
  quote: { borderLeftWidth: 3, borderLeftColor: colors.line, paddingLeft: spacing.md, gap: spacing.sm },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.textMuted, marginVertical: spacing.sm },
  list: { gap: spacing.xs },
  item: { flexDirection: 'row', gap: spacing.sm },
  marker: { minWidth: 16 },
  image: { width: '100%', minWidth: 200, maxWidth: 420, borderRadius: radius.md, backgroundColor: colors.field },
  file: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignSelf: 'flex-start', maxWidth: '100%' },
  table: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.sm },
  tableRow: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  cell: { width: 160, padding: spacing.sm }
})
