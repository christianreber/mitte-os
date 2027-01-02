// Only the still active accounts of this service, no history.
export function presence() {
  const active=new Map()
  function remove(account) {
    clearTimeout(active.get(account))
    active.delete(account)
  }
  function report(account) {
    remove(account)
    const expiry=setTimeout(()=>active.delete(account),5*60*1000)
    active.set(account,expiry.unref())
  }
  return {melden: report,entfernen: remove,liste:()=>[...active.keys()].sort((a,b)=>a-b)}
}
