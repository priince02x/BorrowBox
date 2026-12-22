const { DatabaseSync } = require('node:sqlite');
const { mkdirSync } = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const demo = process.argv.includes('--demo');
const dir = path.resolve(process.env.DATA_DIR || (demo ? 'sample-data' : 'data'));
mkdirSync(dir, { recursive:true, mode:0o700 });
const db = new DatabaseSync(path.join(dir,'campus.sqlite'));
db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;
PRAGMA busy_timeout=4000;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
 admin INTEGER DEFAULT 0, suspended INTEGER DEFAULT 0, about TEXT DEFAULT '', joined INTEGER NOT NULL,
 alerts INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS sessions(
 token TEXT PRIMARY KEY, user INTEGER REFERENCES users, expires INTEGER NOT NULL, device TEXT);
CREATE TABLE IF NOT EXISTS invites(
 hash TEXT PRIMARY KEY, email TEXT NOT NULL, admin INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS recovery(
 hash TEXT PRIMARY KEY, user INTEGER UNIQUE REFERENCES users, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS photos(
 id TEXT PRIMARY KEY, owner INTEGER REFERENCES users, purpose TEXT, body BLOB NOT NULL, created INTEGER);
CREATE TABLE IF NOT EXISTS items(
 id INTEGER PRIMARY KEY, owner INTEGER REFERENCES users, title TEXT, category TEXT, description TEXT,
 photos TEXT, spot TEXT, condition TEXT, mode TEXT, price INTEGER, deposit INTEGER, buy INTEGER DEFAULT 0,
 relay INTEGER DEFAULT 0, status TEXT DEFAULT 'live', created INTEGER, maxdays INTEGER DEFAULT 14);
CREATE TABLE IF NOT EXISTS saves(user INTEGER REFERENCES users, item INTEGER REFERENCES items, PRIMARY KEY(user,item));
CREATE TABLE IF NOT EXISTS orders(
 id INTEGER PRIMARY KEY, item INTEGER REFERENCES items, guest INTEGER REFERENCES users, owner INTEGER REFERENCES users,
 mode TEXT, start INTEGER, end INTEGER, spot TEXT, fee INTEGER, deposit INTEGER,
 status TEXT DEFAULT 'pending', comment TEXT DEFAULT '', created INTEGER, updated INTEGER, kit TEXT,
 issued TEXT, until INTEGER, tries INTEGER DEFAULT 0, picked INTEGER, returned INTEGER,
 before TEXT DEFAULT '', after TEXT DEFAULT '', counter INTEGER, resolution TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS by_item ON orders(item,start,end);
CREATE TABLE IF NOT EXISTS replacements(
 previous INTEGER PRIMARY KEY REFERENCES orders, replacement INTEGER UNIQUE NOT NULL REFERENCES orders);
CREATE TABLE IF NOT EXISTS reviews(
 author INTEGER REFERENCES users, target INTEGER REFERENCES users, booking INTEGER REFERENCES orders,
 rating INTEGER, text TEXT, created INTEGER, UNIQUE(author,booking));
CREATE TABLE IF NOT EXISTS messages(
 id INTEGER PRIMARY KEY, sender INTEGER REFERENCES users, recipient INTEGER REFERENCES users, item INTEGER REFERENCES items,
 body TEXT, created INTEGER, seen INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS inbox ON messages(recipient,id);
CREATE TABLE IF NOT EXISTS notices(
 id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, text TEXT, link TEXT, created INTEGER, seen INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS needs(
 id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, title TEXT, budget INTEGER, spot TEXT, deadline INTEGER, created INTEGER,
 status TEXT DEFAULT 'open');
CREATE TABLE IF NOT EXISTS offers(
 id INTEGER PRIMARY KEY, need INTEGER REFERENCES needs, owner INTEGER REFERENCES users, item INTEGER REFERENCES items,
 UNIQUE(need,item));
CREATE TABLE IF NOT EXISTS cases(
 id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, item INTEGER REFERENCES items, booking INTEGER REFERENCES orders,
 body TEXT, photo TEXT DEFAULT '', status TEXT DEFAULT 'open', reply TEXT DEFAULT '', created INTEGER, updated INTEGER);
CREATE TABLE IF NOT EXISTS audit(
 id INTEGER PRIMARY KEY, actor INTEGER REFERENCES users, action TEXT, created INTEGER);
`);
const one=(s,...a)=>db.prepare(s).get(...a);
const all=(s,...a)=>db.prepare(s).all(...a);
const run=(s,...a)=>db.prepare(s).run(...a);
function tx(fn){
  db.exec('BEGIN IMMEDIATE');
  try { const result=fn(); db.exec('COMMIT'); return result }
  catch(e){ db.exec('ROLLBACK'); throw e }
}
function check(ok,message='Invalid input',status=400){
  if(!ok) throw Object.assign(new Error(message),{status});
}
function str(v,min=1,max=100){
  const t=typeof v==='string'?v.trim():'';
  check(t.length>=min && t.length<=max,`Use ${min}–${max} characters.`);
  return t;
}
function num(v,min=1,max=Number.MAX_SAFE_INTEGER){
  check(Number.isSafeInteger(v)&&v>=min&&v<=max,'Check the number or amount.');return v;
}
const token=()=>crypto.randomBytes(32).toString('hex');
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const cleanEmail=v=>{
 const email=str(v,5,180).toLowerCase();
 check(/^[^\s@]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email),'Enter your college email.');
 return email;
};
const campus=process.env.CAMPUS_NAME || (demo?'North Campus':'Campus Exchange');
const domain=(process.env.CAMPUS_DOMAIN||'').toLowerCase().replace(/^@/,'');
const setting=(k,v)=>{
 run('INSERT OR IGNORE INTO settings VALUES (?,?)',k,v);
 check(one('SELECT value FROM settings WHERE key=?',k).value===v,'Use a separate DATA_DIR for this campus or mode.');
};
setting('mode', demo?'sample':'private');
setting('domain',domain);
module.exports={db,one,all,run,tx,check,str,num,token,hash,demo,campus,domain,cleanEmail};

