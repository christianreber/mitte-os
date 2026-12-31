import { Avatar } from '@/components/avatar'
import { typingText } from '@/domain/chat'

export const TypingDots = () => <span className="typing-dots" aria-hidden="true"><span /><span /><span /></span>

/** The line keeps its height, so the history does not jump when somebody types. */
export function Typing({ names }: { names: string[] }) {
  return (
    <div className="typing" aria-live="polite">
      {names.length > 0 && (
        <>
          {names.slice(0, 3).map(name => <Avatar key={name} name={name} size={20} />)}
          <TypingDots />
          <span>{typingText(names)}</span>
        </>
      )}
    </div>
  )
}
