import { Empty } from '@/components/list'
import { Page } from '@/components/page'

export const MissingScreen = ({ text }: { text: string }) =>
  <Page title="Nicht gefunden"><Empty icon="warning" text={text} /></Page>
