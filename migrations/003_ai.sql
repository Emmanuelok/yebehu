create table ai_uses (id bigserial primary key, user_id text references "user"(id) on delete set null, kind text not null, ref text, micros bigint not null, done boolean not null default false, at timestamptz not null default now());
create index on ai_uses (at);
create table ai_notes (kind text not null, ref text not null, body jsonb not null, at timestamptz not null default now(), primary key (kind, ref));
