// Only the trusted label component switches in this private test channel.
// Neither browser code from the candidate nor a session ID is published.
export function channelView({revision,current,history}) {
  const view={revision,history}
  if (current) {
    const {candidateCommit,variant,at}=current
    view.current={candidateCommit,variant,at}
  }
  return view
}

export function changeChannel(channel,session) {
  const at=new Date().toISOString()
  const action=session?'deploy':'rollback'
  const candidateCommit=(session??channel.current).candidateCommit
  const next={revision:channel.revision+1,history:[{action,candidateCommit,at},...channel.history].slice(0,20)}
  if (session) next.current={sessionId:session.id,variant:session.variant??'original',candidateCommit,at,checksum:session.build.checksum}
  return next
}

// Activation increments the revision. The active release still depends on
// the decisions made against its predecessor. Switching or resetting the
// channel requires new approvals. An unresolved objection belongs to
// the candidate itself and survives a reset until its author resolves it.
function reviewRevision(session,channel) {
  return channel.revision-(channel.current?.sessionId===session.id?1:0)
}

export function decide(session,actor,status,channel) {
  const revision=reviewRevision(session,channel)
  const {candidateCommit,build:{checksum}}=session
  session.decisions=(session.decisions??[]).filter(d=>d.actor!==actor && (d.status==='changes' || d.revision===revision))
  session.decisions.push({actor,status,at:new Date().toISOString(),candidateCommit,checksum,revision})
}

export function unshare(session,keep) {
  session.sharedWith=session.sharedWith.filter(keep)
  for (const id of Object.keys(session.reviewGrants??{})) {
    if (!keep(id)) delete session.reviewGrants[id]
  }
  if (!session.decisions) return
  // Removing the person who objected must never turn a rejection into a release.
  const removedObjection=session.decisions.some(d=>d.status==='changes' && !keep(d.actor))
  session.decisions=session.decisions.filter(d=>keep(d.actor) && (!removedObjection || d.status==='changes'))
}

export function deliveryView(session,actor,{people,channel,baseCommit}) {
  if (!channel || !session.build) return {}
  const {build,candidateCommit}=session
  const revision=reviewRevision(session,channel)
  const decisions=(session.decisions??[]).filter(d=>(d.status==='changes' || d.revision===revision) && d.candidateCommit===candidateCommit &&
    d.checksum===build.checksum && people.has(d.actor) && session.sharedWith.includes(d.actor) && d.actor!==session.owner)
    .map(({actor,status,at})=>({author:people.get(actor),status,at}))
  const review=decisions.findLast(d=>d.status==='changes')??decisions.at(-1)
  const mayDeploy=actor===session.owner && session.baseCommit===baseCommit && session.status==='completed' &&
    build.status==='ready' && review?.status==='approved' && channel.current?.sessionId!==session.id
  return {build,decisions,review,mayDeploy,active:channel.current?.sessionId===session.id}
}

export function stillApproved(session,context) {
  const {channel:{current},baseCommit,people}=context
  return session?.id===current.sessionId && session.baseCommit===baseCommit && people.has(session.owner) &&
    session.status==='completed' && session.candidateCommit===current.candidateCommit &&
    session.build?.status==='ready' && session.build.checksum===current.checksum &&
    deliveryView(session,session.owner,context).review?.status==='approved'
}

function png(value) {
  if (typeof value!=='string' || value.length>700000) return false
  const bytes=Buffer.from(value,'base64')
  return bytes.length<=512000 && bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a' && bytes.toString('base64')===value
}

export function validImages(images) {
  return typeof images?.checksum==='string' && /^[a-f0-9]{64}$/.test(images.checksum) && png(images.mobile) && png(images.desktop)
}
