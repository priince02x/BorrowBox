ALTER TABLE users ADD COLUMN college TEXT;
--> statement-breakpoint
ALTER TABLE users ADD COLUMN campus_key TEXT;
--> statement-breakpoint
CREATE INDEX users_campus ON users(campus_key,verification);
--> statement-breakpoint
CREATE INDEX campus_inventory ON items(owner,status);
