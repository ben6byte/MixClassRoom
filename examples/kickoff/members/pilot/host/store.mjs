import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
const migrations = ['0000_trials.sql', '0001_access.sql']
const identity = 0x4d435031
export function openStore(directory) {
  const db = new DatabaseSync(join(directory,'classroom.sqlite'),{allowExtension:false})
  db.exec("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF; PRAGMA synchronous=FULL;")
  const id = db.prepare('PRAGMA application_id').get().application_id
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (id!==identity && (id || version || db.prepare("SELECT name FROM sqlite_master WHERE type='table' LIMIT 1").get())) throw Error('Unrecognized database')
  if (version>migrations.length) throw Error('Newer database detected')
  if (db.prepare('PRAGMA journal_mode=WAL').get().journal_mode!=='wal') throw Error('WAL unavailable')
  function atomic(operation) {
    db.exec('BEGIN IMMEDIATE')
    try { const value=operation(); db.exec('COMMIT'); return value }
    catch(error){ db.exec('ROLLBACK'); throw error }
  }
  if (version<migrations.length) atomic(()=>{
    db.exec('PRAGMA application_id='+identity)
    for (let i=version; i<migrations.length; i++){
      db.exec(readFileSync(new URL('drizzle/'+migrations[i],import.meta.url),'utf8'))
      db.exec('PRAGMA user_version='+(i+1))
    }
  })
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok') throw Error('Database check failed')
  const binding={
    prepare(query) {
      const stmt=db.prepare(query)
      return {bind(...values){
        return {
          first:async()=>stmt.get(...values)??null,
          all:async()=>({results:stmt.all(...values)}),
          apply:()=>stmt.run(...values)
        }
      }}
    },
    batch:async rows=>atomic(()=>rows.map(row=>row.apply()))
  }
  return {binding,close:()=>db.close()}
}
