CREATE TABLE IF NOT EXISTS admin_passwords (
  environment text NOT NULL,
  username text NOT NULL,
  password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (environment, username)
);
