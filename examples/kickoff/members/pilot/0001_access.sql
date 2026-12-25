CREATE TABLE mix_passes (
  space TEXT NOT NULL,
  actor TEXT NOT NULL,
  verifier TEXT UNIQUE,
  generation INTEGER NOT NULL,
  refreshed INTEGER NOT NULL,
  PRIMARY KEY (space, actor)
);
--> statement-breakpoint
CREATE TABLE mix_sessions (
  session_id TEXT PRIMARY KEY,
  space TEXT NOT NULL,
  actor TEXT NOT NULL,
  generation INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX mix_session_expiry ON mix_sessions(expires);
--> statement-breakpoint
CREATE TABLE mix_throttle (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX mix_throttle_expiry ON mix_throttle(expires);
