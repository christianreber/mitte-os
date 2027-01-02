import { signInPage, factorPage, requestPage, mailCodePage, credentialsPage } from '../apps/staging/access.mjs'

const mail='lea.muster@example.org'
export const screens=new Map([
  ['/__preview/sign-in',signInPage('/os/',mail)],
  ['/__preview/factor',await factorPage({faktor:{}})],
  ['/__preview/reset',requestPage('/passwort')],
  ['/__preview/code',mailCodePage('/passwort',mail)],
  ['/__preview/password',credentialsPage('/passwort',mail)],
  ['/__preview/register',credentialsPage('/einladung',mail,{name:'Lea Muster',ort:'Berlin'})]
])
