// Each migration runs under a transaction lock. No public schema or database-wide settings.
export const schema = `
CREATE SCHEMA IF NOT EXISTS rescuedesk;
CREATE TABLE rescuedesk.teams (
 id uuid PRIMARY KEY, name text NOT NULL, demo boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rescuedesk.members (
 id uuid PRIMARY KEY, team uuid NOT NULL REFERENCES rescuedesk.teams ON DELETE CASCADE,
 login text NOT NULL UNIQUE, role text NOT NULL CHECK(role IN ('owner','reviewer','supervisor','viewer')),
 salt text, password_hash bytea, revoked_at timestamptz
);
CREATE INDEX team_members ON rescuedesk.members(team);
CREATE TABLE rescuedesk.sessions (
 token_hash text PRIMARY KEY, member uuid NOT NULL REFERENCES rescuedesk.members ON DELETE CASCADE,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '8 hours'
);
CREATE INDEX member_sessions ON rescuedesk.sessions(member);
CREATE INDEX expired_sessions ON rescuedesk.sessions(expires_at);
CREATE TABLE rescuedesk.events (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, team uuid NOT NULL REFERENCES rescuedesk.teams ON DELETE CASCADE,
 kind text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX team_history ON rescuedesk.events(team,seq);
CREATE UNIQUE INDEX distinct_evidence ON rescuedesk.events(team,(payload->>'hash')) WHERE kind='records';
CREATE TABLE rescuedesk.threads (
 seq bigint GENERATED ALWAYS AS IDENTITY,team uuid NOT NULL REFERENCES rescuedesk.teams ON DELETE CASCADE,
 id uuid NOT NULL,parcel text,revision int NOT NULL,body jsonb NOT NULL,due bigint,
 PRIMARY KEY(team,id),UNIQUE(team,parcel)
);
CREATE INDEX due_threads ON rescuedesk.threads(due) WHERE due IS NOT NULL;
CREATE TABLE rescuedesk.limits (bucket text PRIMARY KEY,hits int NOT NULL,expires_at timestamptz NOT NULL);
CREATE TABLE rescuedesk.eval_keys (scope text PRIMARY KEY, sealed bytea NOT NULL);
CREATE TABLE rescuedesk.eval_cases (
 id uuid PRIMARY KEY,scope text NOT NULL,awb text NOT NULL,body jsonb NOT NULL,due bigint,
 revision int NOT NULL DEFAULT 1, contact text, UNIQUE(scope,awb)
);
CREATE INDEX eval_pending ON rescuedesk.eval_cases(due) WHERE due IS NOT NULL;
CREATE TABLE rescuedesk.optouts(contact text PRIMARY KEY);
CREATE TABLE rescuedesk.quota(scope text PRIMARY KEY,slots bigint[] NOT NULL DEFAULT '{}',blocked_until bigint NOT NULL DEFAULT 0);

CREATE TABLE rescuedesk.sync (scope text PRIMARY KEY, page int DEFAULT 1, checked_at timestamptz);
CREATE TABLE rescuedesk.release_1 (installed_at timestamptz DEFAULT now());
INSERT INTO rescuedesk.release_1 DEFAULT VALUES;
`
