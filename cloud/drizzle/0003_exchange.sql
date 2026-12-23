ALTER TABLE users ADD COLUMN match_alerts INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN match_seen TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
ALTER TABLE needs ADD COLUMN category TEXT NOT NULL DEFAULT 'Other';
--> statement-breakpoint
ALTER TABLE needs ADD COLUMN booking INTEGER;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS needs_created ON needs(created,category);
--> statement-breakpoint
ALTER TABLE items ADD COLUMN accessories TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE items ADD COLUMN reference_price INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN reference_price INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN accessories TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN pickup_parts TEXT;
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN return_parts TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS relays(
 outgoing INTEGER PRIMARY KEY REFERENCES orders(id), incoming INTEGER UNIQUE NOT NULL REFERENCES orders(id),
 approved INTEGER NOT NULL, offered INTEGER, photo TEXT NOT NULL DEFAULT '', parts TEXT, completed INTEGER
);
