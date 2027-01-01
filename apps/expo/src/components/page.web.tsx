import { useEffect, useRef, type ComponentRef, type ReactElement, type ReactNode } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'
import type { ListRenderItem } from 'react-native'

import { useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { PageScroll } from './anchor'
import { Button } from './button'
import type { PageAction } from './page'
import { T } from './text'
import { WorkspaceHeader } from './workspace-header'

type HeaderProps = { title: string; large?: boolean; actions?: PageAction[] }

export function PageHeader({ title, actions = [] }: HeaderProps) {
  useEffect(() => { document.title = `${title} · MITTE OS` }, [title])
  return (
    <View style={styles.header}>
      <T variant="title" role="heading" aria-level={1} style={styles.title}>{title}</T>
      {actions.map(action => <Button key={action.label} label={action.label} icon={action.icon} onPress={action.onPress} />)}
    </View>
  )
}

export function Page({ children, footer, ...header }: HeaderProps & { children: ReactNode; footer?: ReactNode }) {
  const column = useColumn()
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  return (
    <View style={styles.page}>
      <WorkspaceHeader title={header.title} />
      <PageScroll.Provider value={scroll}>
        <ScrollView ref={scroll} contentContainerStyle={[styles.content, column]}>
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
export function ListPage<Item>({ data, keyOf, renderItem, top, empty, ...header }: ListPageProps<Item>) {
  const column = useColumn()
  return (
    <View style={styles.page}>
      <WorkspaceHeader title={header.title} />
      <FlatList
        style={styles.page} data={data} keyExtractor={keyOf} renderItem={renderItem} ListEmptyComponent={empty}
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
  title: { flexGrow: 1, flexShrink: 1, minWidth: 132, letterSpacing: -0.75 },
  content: { ...column, gap: spacing.lg, paddingBottom: spacing.xxl },
  list: { ...column, paddingBottom: spacing.xxl },
  footer: { ...column, paddingTop: spacing.sm, paddingBottom: spacing.md }
})
