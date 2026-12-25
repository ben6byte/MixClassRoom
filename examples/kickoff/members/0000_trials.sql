CREATE TABLE trials (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  receipts TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE trial_seats (
  trial TEXT NOT NULL,
  actor TEXT NOT NULL,
  subject TEXT NOT NULL,
  PRIMARY KEY (trial, actor),
  UNIQUE (trial, subject)
);
