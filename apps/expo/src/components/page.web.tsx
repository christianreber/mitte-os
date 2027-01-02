import { useRoute } from 'expo-router'
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactElement, type ReactNode } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'
import type { ListRenderItem } from 'react-native'

import { useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { PageScroll } from './anchor'
import { Button, IconButton } from './button'
import type { PageAction, PageProps } from './page'
import { T } from './text'
import { WorkspaceHeader } from './workspace-header'

type HeaderProps = { title: string; large?: boolean; actions?: PageAction[]; heading?: ReactNode; leading?: ReactNode }

/** Editing is always the pencil beside the title. The filled button is for creating an entry. */
export function PageHeader({ title, actions = [], heading, leading }: HeaderProps) {
  const { type, target, phone } = useMorning()
  useEffect(() => { document.title = `${title} · MITTE OS` }, [title])
  if (heading) return heading
  const edit = actions.find(action => action.icon === 'edit')
  return (
    <View style={styles.header}>
      <View style={[styles.line, !phone && styles.fill]}>
        {leading && <View style={[styles.leading, { height: type.titleLine }]}>{leading}</View>}
        <T variant="title" role="heading" aria-level={1} style={styles.title}>{title}</T>
        {edit && <View style={{ marginVertical: (type.titleLine - target) / 2 }}>
          <IconButton label={edit.label} icon={edit.icon} color={colors.text} onPress={edit.onPress} />
        </View>}
      </View>
      {actions.filter(action => action !== edit).map(action =>
        <Button key={action.label} label={action.label} icon={action.icon} onPress={action.onPress} />)}
    </View>
  )
}

export function Page({ children, footer, fitFooter, ...header }: PageProps) {
  const column = useColumn()
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  return (
    <View style={styles.page}>
      <WorkspaceHeader title={header.title} />
      <PageScroll.Provider value={scroll}>
        <ScrollView ref={scroll} style={fitFooter && styles.fit} contentContainerStyle={[styles.content, column, fitFooter && styles.tight]}>
          <PageHeader {...header} />
          {children}
        </ScrollView>
      </PageScroll.Provider>
      {footer && <View style={[styles.footer, column]}>{footer}</View>}
    </View>
  )
}

type ListPageProps<Item> = HeaderProps & {
  data: Item[]
  keyOf: (item: Item) => string
  renderItem: ListRenderItem<Item>
  top?: ReactElement
  empty: ReactElement
}
export type ListPlace = { row: string; top: number }
export const ListPlaces = createContext<Map<string, ListPlace> | null>(null)

export function ListPage<Item>({ data, keyOf, renderItem, top, empty, ...header }: ListPageProps<Item>) {
  const column = useColumn()
  const { key } = useRoute()
  const places = useContext(ListPlaces)
  const list = useRef<FlatList<Item>>(null)
  // FlatList measures rows in batches. Move to the next batch until the row
  // mounts. Resizing can change all row heights while a detail is open.
  const [initial] = useState(() => {
    const place = places?.get(key)
    if (!place) return
    const index = data.findIndex(item => keyOf(item) === place.row)
    if (index >= 0) return { ...place, count: Math.min(64, index + 16) }
  })
  const pending = useRef(initial)
  function restore() {
    const place = pending.current
    const view: HTMLElement = list.current?.getScrollableNode()
    if (!place || !view) return
    const row = view.querySelector('[data-row="' + CSS.escape(place.row) + '"]')
    const link = row?.querySelector('a')
    if (!link) {
      if (row || view.querySelector('[data-last]')) pending.current = undefined
      else view.scrollTop = view.scrollHeight
      return
    }
    const target = view.scrollTop + link.getBoundingClientRect().top - view.getBoundingClientRect().top - place.top
    view.scrollTop = target
    if (view.scrollTop + 1 < target && !view.querySelector('[data-last]')) return
    pending.current = undefined
    link.focus({ preventScroll: true })
  }
  return (
    <View style={styles.page}>
      <WorkspaceHeader title={header.title} />
      <FlatList
        ref={list} style={styles.page} data={data} keyExtractor={keyOf} ListEmptyComponent={empty}
        initialNumToRender={initial?.count} onContentSizeChange={restore}
        renderItem={info => <div style={{ display: 'contents' }} data-row={keyOf(info.item)}
          data-last={info.index === data.length - 1 ? '' : undefined} onClickCapture={event => {
          const link = (event.target as Element).closest('a')
          const view: HTMLElement = list.current?.getScrollableNode()
          if (!places || !link || !view || event.ctrlKey || event.metaKey || event.shiftKey) return
          if (places.size >= 32) places.delete(places.keys().next().value!)
          places.set(key, { row: keyOf(info.item), top: link.getBoundingClientRect().top - view.getBoundingClientRect().top })
        }}>{renderItem(info)}</div>}
        ListHeaderComponent={<><PageHeader {...header} />{top}</>} contentContainerStyle={[styles.list, column]}
      />
    </View>
  )
}

function useColumn() {
  const { compact, contentWidth, inset } = useMorning()
  const paddingHorizontal = compact ? inset : spacing.lg
  return { maxWidth: contentWidth + 2 * paddingHorizontal, paddingHorizontal }
}

const column = { width: '100%', marginHorizontal: 'auto' } as const
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.md },
  line: { flexDirection: 'row', alignItems: 'flex-start', flexGrow: 1, flexShrink: 1, minWidth: 132, gap: spacing.md },
  // A long title wraps beside the button. On a phone the button moves below it.
  fill: { flexBasis: 0 },
  leading: { justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, letterSpacing: -0.75 },
  content: { ...column, gap: spacing.lg, paddingBottom: spacing.xxl },
  fit: { flexGrow: 0 },
  tight: { paddingBottom: spacing.md },
  list: { ...column, paddingBottom: spacing.xxl },
  footer: { ...column, paddingTop: spacing.sm, paddingBottom: spacing.md }
})
