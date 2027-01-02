import { Stack } from 'expo-router'
import { useRef, type ComponentRef, type ReactElement, type ReactNode } from 'react'
import { FlatList, ScrollView, StyleSheet, View } from 'react-native'
import type { ListRenderItem } from 'react-native'

import { useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { PageScroll } from './anchor'
import { Breadcrumb } from './breadcrumb'
import type { IconName } from './icon-names'
import { PageActions } from './page-actions'
import { T } from './text'

export type PageAction = { label: string; icon: IconName; onPress: () => void }
/** `leading` stands before the title. Native lists repeat the title beside it above their content. */
type HeaderProps = { title: string; large?: boolean; actions?: PageAction[]; heading?: ReactNode; leading?: ReactNode }

/** The title and actions live in the native header of the surrounding stack. */
export function PageHeader({ title, large, actions = [] }: HeaderProps) {
  const { phone } = useMorning()
  return (
    <>
      <Stack.Screen options={{ title, headerLargeTitle: large,
        headerTitle: phone || large ? title : () => <Breadcrumb native title={title} />
      }} />
      <PageActions actions={actions} />
    </>
  )
}

export type PageProps = HeaderProps & { children: ReactNode; footer?: ReactNode; fitFooter?: boolean }

export function Page({ children, footer, ...header }: PageProps) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  return (
    <View style={styles.page}>
      <PageHeader {...header} />
      <PageScroll.Provider value={scroll}>
        <ScrollView ref={scroll}
          contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        >{header.heading}{children}</ScrollView>
      </PageScroll.Provider>
      {footer}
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
export function ListPage<Item>({ data, keyOf, renderItem, top, empty, leading, ...header }: ListPageProps<Item>) {
  return (
    <View style={styles.page}>
      <PageHeader {...header} />
      <FlatList
        data={data} keyExtractor={keyOf} renderItem={renderItem} ListEmptyComponent={empty}
        ListHeaderComponent={leading ? (
          <>
            <View style={styles.heading}>{leading}<T variant="title" role="heading" aria-level={1} style={styles.title}>{header.title}</T></View>
            {top}
          </>
        ) : top}
        contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
      />
    </View>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  list: { paddingBottom: spacing.xxl },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  title: { flexShrink: 1 }
})
