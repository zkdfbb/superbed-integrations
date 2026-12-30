import { DatabaseSync } from 'node:sqlite'
/**
 * Single persistent process-local/shared disk registry. Supply another implementation
 * with the same transaction/CAS interface for horizontally scaled deployments.
 */
export class SqliteRegistry {
  constructor(path) {
    if(typeof path!=='string'||!path||path===':memory:') throw Error('A persistent SQLite registry path is required')
    this.db=new DatabaseSync(path)
    this.db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS superbed_assets (k TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, url TEXT NOT NULL, mime TEXT NOT NULL, owner TEXT NOT NULL, state TEXT NOT NULL DEFAULT \'ready\')')
  }
  async get(key) {
    const row=this.db.prepare("SELECT id,url,mime,owner,state FROM superbed_assets WHERE k=?").get(key)
    return row || null
  }
  async putIfAbsent(key, record) {
    const result=this.db.prepare("INSERT INTO superbed_assets (k,id,url,mime,owner) VALUES (?,?,?,?,?) ON CONFLICT(k) DO NOTHING").run(key,record.id,record.url,record.mime,record.owner)
    return result.changes===1
  }
  async claimDelete(key,id) {
    return this.db.prepare("UPDATE superbed_assets SET state='deleting' WHERE k=? AND id=? AND state='ready'").run(key,id).changes===1
  }
  async finishDelete(key,id) {
    this.db.prepare("DELETE FROM superbed_assets WHERE k=? AND id=? AND state='deleting'").run(key,id)
  }
  async resetDelete(key,id) {
    this.db.prepare("UPDATE superbed_assets SET state='ready' WHERE k=? AND id=? AND state='deleting'").run(key,id)
  }
  close(){ this.db.close() }
}
