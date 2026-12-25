// Test-only D1 adapter and synthetic gateway profiles. These are not bundled.
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
export function database() {
  const db=new DatabaseSync(':memory:')
  db.exec(readFileSync(new URL('0000_trials.sql',import.meta.url),'utf8'))
  return {
    close(){db.close()},
    prepare(sql) {
      const statement=db.prepare(sql)
      return {bind(...args){return {
        first:async()=>statement.get(...args)??null,
        apply:()=>statement.run(...args)
      }}}
    },
    async batch(rows) {
      db.exec('BEGIN')
      try { const result=rows.map(row=>row.apply()); db.exec('COMMIT');return result }
      catch(e){db.exec('ROLLBACK');throw e}
    }
  }
}
export const identity=name=>name?{
  'oai-authenticated-user-id':'site-subject-'+name,
  'oai-authenticated-user-email':name+'@example.invalid'
}:{}
export function roster(solo=false) {
  const members=(solo?['teacher']:['teacher','li','lin','guest']).map(actor=>({actor,email:actor+'@example.invalid'}))
  return {trial:'testlab',solo,members,checkedAt:new Date(Date.now()-1000).toISOString(),until:new Date(Date.now()+3600000).toISOString()}
}
