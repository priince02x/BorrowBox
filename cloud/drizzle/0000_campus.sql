CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
 admin INTEGER DEFAULT 0, suspended INTEGER DEFAULT 0, about TEXT DEFAULT '', joined INTEGER NOT NULL,
 alerts INTEGER DEFAULT 1);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sessions(
 token TEXT PRIMARY KEY, user INTEGER REFERENCES users, expires INTEGER NOT NULL, device TEXT);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS invites(
 hash TEXT PRIMARY KEY, email TEXT NOT NULL, admin INTEGER NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS recovery(
 hash TEXT PRIMARY KEY, user INTEGER UNIQUE REFERENCES users, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS photos(
 id TEXT PRIMARY KEY, owner INTEGER REFERENCES users, purpose TEXT, bytes INTEGER NOT NULL, created INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS items(
 id INTEGER PRIMARY KEY, owner INTEGER REFERENCES users, title TEXT, category TEXT, description TEXT,
 photos TEXT, spot TEXT, condition TEXT, mode TEXT, price INTEGER, deposit INTEGER, buy INTEGER DEFAULT 0,
 relay INTEGER DEFAULT 0, status TEXT DEFAULT 'live', created INTEGER, maxdays INTEGER DEFAULT 14);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saves(user INTEGER REFERENCES users, item INTEGER REFERENCES items, PRIMARY KEY(user,item));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orders(
 id INTEGER PRIMARY KEY, item INTEGER REFERENCES items, guest INTEGER REFERENCES users, owner INTEGER REFERENCES users,
 mode TEXT, start INTEGER, end INTEGER, spot TEXT, fee INTEGER, deposit INTEGER,
 status TEXT DEFAULT 'pending', comment TEXT DEFAULT '', created INTEGER, updated INTEGER, kit TEXT,
 issued TEXT, until INTEGER, tries INTEGER DEFAULT 0, picked INTEGER, returned INTEGER,
 before TEXT DEFAULT '', after TEXT DEFAULT '', counter INTEGER, resolution TEXT DEFAULT '');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS by_item ON orders(item,start,end);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS replacements(
 previous INTEGER PRIMARY KEY REFERENCES orders, replacement INTEGER UNIQUE NOT NULL REFERENCES orders);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS reviews(
 author INTEGER REFERENCES users, target INTEGER REFERENCES users, booking INTEGER REFERENCES orders,
 rating INTEGER, text TEXT, created INTEGER, UNIQUE(author,booking));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS messages(
 id INTEGER PRIMARY KEY, sender INTEGER REFERENCES users, recipient INTEGER REFERENCES users, item INTEGER REFERENCES items,
 body TEXT, created INTEGER, seen INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS inbox ON messages(recipient,id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS notices(
 id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, text TEXT, link TEXT, created INTEGER, seen INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS needs(
 id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, title TEXT, budget INTEGER, spot TEXT, deadline INTEGER, created INTEGER,
 status TEXT DEFAULT 'open');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS offers(
 id INTEGER PRIMARY KEY, need INTEGER REFERENCES needs, owner INTEGER REFERENCES users, item INTEGER REFERENCES items,
 UNIQUE(need,item));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS cases(
 id INTEGER PRIMARY KEY, user INTEGER REFERENCES users, item INTEGER REFERENCES items, booking INTEGER REFERENCES orders,
 body TEXT, photo TEXT DEFAULT '', status TEXT DEFAULT 'open', reply TEXT DEFAULT '', created INTEGER, updated INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS audit(
 id INTEGER PRIMARY KEY, actor INTEGER REFERENCES users, action TEXT, created INTEGER);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS revisions(id INTEGER PRIMARY KEY, rev INTEGER NOT NULL CHECK(rev>=0));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS applications(email TEXT PRIMARY KEY, created INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS limits(bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, hits INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS limit_expiry ON limits(expires);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS item_owner ON items(owner);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS guest_orders ON orders(guest,updated);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS owner_orders ON orders(owner,updated);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS notice_user ON notices(user,id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS photo_owner ON photos(owner);
