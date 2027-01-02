import type { Profile, WorkspaceData } from './types.ts'

// Resolve IDs against the current snapshot. Never reveal a moderated title through a reference.
export function referenceTitle(href: string, data: WorkspaceData, profile: Profile) {
  const [, area, id] = /^\/os\/([a-z]+)\/([^/?#]+)$/.exec(href) ?? []
  if (!id) return
  const hidden = (section: string, revision = 0) => profile.sperren?.includes(section + '/' + id + '/' + revision)
  switch (area) {
    case 'mitglieder': {
      const member = data.konten.find(entry => String(entry.konto) === id)
      return member ? '@' + member.name : undefined
    }
    case 'wissen': {
      const doc = data.dokumente.find(entry => entry.id === id)
      if (doc && !hidden('dokumente') && !hidden('dokumente', -doc.fassungen.length)) return doc.fassungen.at(-1)?.titel
      return
    }
    case 'projekt': return hidden('projekte') ? undefined : data.projekte.find(entry => entry.id === id)?.titel
    case 'aufgabe': return hidden('aufgaben') ? undefined : data.aufgaben.find(entry => entry.id === id)?.titel
    case 'frage':
    case 'entscheidung': {
      const question = data.fragen.find(entry => entry.id === id)
      if (question && !hidden('fragen') && !hidden('fragen', -question.verlauf.length)) return question.titel
      return
    }
    case 'teams': return hidden('teams') ? undefined : data.teams.find(entry => entry.id === id)?.name
    case 'feedback': return hidden('feedback') ? undefined : data.feedback.find(entry => entry.id === id)?.titel
  }
}
