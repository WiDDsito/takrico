BEGIN;
CREATE TABLE admin_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_hash text UNIQUE NOT NULL,
 email text, created_by uuid NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL,
 used_at timestamptz, revoked boolean NOT NULL DEFAULT false
);
CREATE TABLE password_reset_tokens (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 token_hash text UNIQUE NOT NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX ON password_reset_tokens(user_id);
COMMIT;
