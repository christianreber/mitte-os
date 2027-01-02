import type { ChoiceProps } from './choice'
import { Choice } from './choice.web'

export function FilterChoice(props: ChoiceProps) {
  return <Choice {...props} compact />
}
