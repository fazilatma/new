-- Apply once to databases created with migrations 0002 or the earlier email-only users table.
-- Existing email-based accounts remain intact; email becomes optional for newly registered users.
CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE COLLATE NOCASE,
  username TEXT UNIQUE COLLATE NOCASE,
  phone TEXT UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO users_new (id,name,email,password_salt,password_hash,created_at)
SELECT id,name,email,password_salt,password_hash,created_at FROM users;
DROP TABLE users;
ALTER TABLE users_new RENAME TO users;
