import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'
import { randomUUID } from 'node:crypto'

// The tests use the same sample data, references and forms as the web application.
export function workspace() {
  const empty={addEventListener() {}}
  const location=new URL('http://127.0.0.1/os/')
  const history={replaceState(_,title,target) { location.href=location.origin+target }}
  const context=createContext({
    crypto:{randomUUID}, URLSearchParams, location, history, window:empty,
    document:{...empty,querySelector:()=>empty}, launch() {}
  })
  const run=code=>runInContext(code,context)
  for (const name of ['examples','access','read-state','deleted','shared','applications','markdown-it/markdown-it.umd.min','file-types','document-preview','posts','references','personal','release-notes','start','work','release-planning','feedback','word-search','commands','navigation','calls','polls','ballots','events','poll-attachments','edit','documentation','icons','reports','mitte']) {
    const file=new URL('../apps/web/'+name+'.js',import.meta.url)
    runInContext(readFileSync(file,'utf8'),context,{filename:name+'.js'})
  }
  run(`
    data=initialState()
    ;({projekte: projects,fragen: questions,aufgaben: tasks}=data)
    loadAccounts(data,{id:1,name:'Kim Beispiel',verwaltung:true},[
      {konto:1,name:'Kim Beispiel',status:'aktiv',verwaltung:true,ort:''}
    ])
    prepare()
  `)
  function openEntry(target) {
    location.href=location.origin+'/os/'+target
    return JSON.parse(run(`
      purgeAddress()
      determinePage()
      JSON.stringify(navigationPath())
    `))
  }
  return {oeffnen: openEntry,run,daten:JSON.parse(run('JSON.stringify(data)'))}
}
