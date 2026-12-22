ALTER TABLE users ADD COLUMN phone TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN branch TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN grad INTEGER;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN identity_hash TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN verification TEXT DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN review_note TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN flagged INTEGER DEFAULT 0;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN flag_note TEXT DEFAULT '';
--> statement-breakpoint
ALTER TABLE users ADD COLUMN backup TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN totp TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN last_step INTEGER DEFAULT 0;
--> statement-breakpoint
CREATE UNIQUE INDEX verified_card ON users(identity_hash) WHERE verification='verified';
--> statement-breakpoint
CREATE TABLE student_cards(user INTEGER PRIMARY KEY REFERENCES users, card TEXT NOT NULL, number TEXT NOT NULL, submitted INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE reports(id INTEGER PRIMARY KEY, reporter INTEGER NOT NULL REFERENCES users, target INTEGER NOT NULL REFERENCES users, reason TEXT NOT NULL, details TEXT NOT NULL, evidence TEXT NOT NULL, created INTEGER NOT NULL, status TEXT DEFAULT 'open', decision TEXT DEFAULT '');
--> statement-breakpoint
CREATE UNIQUE INDEX unique_report ON reports(reporter,target) WHERE status='open';
