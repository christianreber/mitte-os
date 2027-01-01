import { useLocalSearchParams } from 'expo-router'

import { TaskEditor } from '@/screens/task-editor'

export default function NewTask() {
  const params = useLocalSearchParams<{ source?: string; project?: string; discussion?: string; release?: string; from?: string; aus?: string }>()
  const fromDiscussion = params.source?.startsWith('from-')
  const discussion = fromDiscussion ? params.source!.slice(5) : params.discussion
  const project = fromDiscussion ? undefined : params.source ?? params.project
  const from = params.from ?? params.aus
  return <TaskEditor key={[discussion, project, params.release, from].join('/')} project={project} discussion={discussion}
    release={params.release} mine={from === 'mine' || from === 'aufgaben/meine'} help={from === 'help' || from === 'aufgaben/mithelfen'} />
}
