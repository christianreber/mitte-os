import { showError } from '@/components/notice'
import { pollProblem, type PollDraft } from '@/domain/polls'

import { toUploads, withAttachments } from './attachments'
import { setDraft, submitDraft, useDraftField, useSending } from './drafts'
import { connectionError } from './http'
import type { SaveResult, Upload } from './workspace'

type Comment = { offset: number; content: string; now: number; images: Upload[]; poll?: PollDraft; replyTo?: string }

export function useComment(key: string, count: number, save: (comment: Comment) => Promise<SaveResult>) {
  const busy = useSending(key)
  const poll = useDraftField(key, 'poll')
  const setPoll = (value?: PollDraft) => setDraft(key, { poll: value })

  async function send() {
    try {
      const result = await submitDraft(key, async draft => {
        const issue = pollProblem(draft.poll)
        if (issue) return { ok: false, message: issue }
        const content = withAttachments(draft.text, draft.images)
        if (!content) return { ok: false, message: 'Bitte schreibe einen Beitrag.' }
        return save({ content, offset: draft.offset ?? count, now: Date.now(), images: toUploads(draft.images), poll: draft.poll, replyTo: draft.replyTo })
      }, count)
      if (!result) return
      if (!result.ok) return showError(result.message)
    } catch { showError(connectionError) }
  }
  return { busy, send, poll, setPoll }
}
