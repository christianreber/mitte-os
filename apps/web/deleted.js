// A deleted comment keeps its position so that direct links, replies, and read
// states of the other comments stay correct. Only the "geloescht" flag is
// authoritative. The fixed text is in the content only for earlier revisions.
const deletions = (() => {
  const wording = 'Dieser Kommentar wurde gelöscht.'
  // Text, attachments, poll, votes, and reply reference are
  // removed.
  const clear = k => ({person:k.person,zeit:k.zeit,inhalt:wording,geloescht:true,
    ...(k.zustimmung || k.anzahl!==undefined) && {anzahl:0,zustimmung:[]}})
  const existing = list => (list||[]).filter(k=>!k.geloescht)
  return {wortlaut: wording,leeren: clear,vorhandene: existing}
})()

if (typeof module !== 'undefined') module.exports = deletions
