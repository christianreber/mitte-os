// The link stays out of access logs. Only the form transmits it.
function openInvitation() {
  if (!location.hash) return
  const link=location.hash.slice(1)
  history.replaceState(null,'',location.pathname)
  const form=document.createElement('form')
  form.method='post'
  form.action='/einladung'
  const field=document.createElement('input')
  field.type='hidden'
  field.name='link'
  field.value=/^[\w-]{32}$/.test(link)?link:''
  form.append(field)
  document.body.append(form)
  form.submit()
}
window.addEventListener('hashchange',openInvitation)
openInvitation()
