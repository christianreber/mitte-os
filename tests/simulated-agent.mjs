// Deterministic fixtures only. No shell, network, credentials or generated code.
// Return a renderable description, never an executable script or a live URL.
export function simulate({task,command}) {
  const example=/profil|konto|avatar/i.test(task.titel+' '+task.inhalt)?'profile':'task'
  const layout=command.layout
  const compact=layout==='compact'
  const summary=example==='profile'
    ? compact?'Bild und Name stehen in einer Zeile. Lange Namen werden gekürzt.':'Der Name darf umbrechen. Eine Linie trennt das Profil von den Aktionen.'
    : compact?'Die Aufgabe mit Status passt in eine kompakte Zeile.':'Die Karte zeigt zusätzlich Zuständigkeit und einen mehrzeiligen Titel.'
  return {example,layout,summary}
}
