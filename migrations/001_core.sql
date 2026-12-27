-- Yɛbɛhu core. Every amount is a whole number of cowries (play credits). `currency` is there so a licensed
-- money ledger can be added beside this one later; nothing in the product can create a row in any other currency.
create table profiles (
  user_id text primary key references "user"(id) on delete cascade,
  handle text unique not null, name text not null, seat_row int not null default 40, seat_col int not null default 60,
  town text, school text, about text, avatar text, colour int not null default 0,
  guest boolean not null default false, public boolean not null default true,
  settings jsonb not null default '{}', -- daily_limit, break_until, low_data, sound, motion, notify{}
  frozen_reason text, max_position int, notes_seen_at timestamptz not null default now(),
  realized bigint not null default 0, volume bigint not null default 0, trades int not null default 0,
  created_at timestamptz not null default now()
);
create table ledger_accounts (
  id bigserial primary key, kind text not null check (kind in ('person','house','escrow','combo','bond','mint')), ref text not null,
  currency text not null default 'COWRIE' check (currency = 'COWRIE'), cash bigint not null default 0, reserved bigint not null default 0,
  unique (kind, ref, currency), check (kind <> 'person' or cash - reserved >= 0), check (kind not in ('escrow','combo','bond') or cash >= 0)
);
create table ledger_tx (id bigserial primary key, kind text not null, ref text, note text, at timestamptz not null default now());
create table ledger_entries (id bigserial primary key, tx bigint not null references ledger_tx(id), account bigint not null references ledger_accounts(id), amount bigint not null check (amount <> 0));
create index on ledger_entries (tx); create index on ledger_entries (account, id desc);
create function ledger_balanced() returns trigger language plpgsql as $$ begin
  if (select coalesce(sum(amount),0) from ledger_entries where tx = new.tx) <> 0 then raise exception 'ledger transaction % does not balance', new.tx; end if; return null; end $$;
create constraint trigger ledger_balanced after insert on ledger_entries deferrable initially deferred for each row execute function ledger_balanced();
create function ledger_no_change() returns trigger language plpgsql as $$ begin raise exception 'the ledger is append only'; end $$;
create trigger ledger_keep before update or delete on ledger_entries for each row execute function ledger_no_change();

create table events (
  id bigserial primary key, slug text unique not null, title text not null, short text not null, word text, kind text not null check (kind in ('binary','exclusive')),
  category text not null, tags text[] not null default '{}', region text not null default 'Ghana',
  status text not null default 'open' check (status in ('draft','open','paused','closed','proposed','disputed','settled','void')),
  opens_at timestamptz not null default now(), closes_at timestamptz not null, resolve_by timestamptz not null,
  source_name text not null, source_url text not null, rules text not null, void_rule text not null, why text, facts jsonb not null default '[]', early text, start_reason text,
  barred text, -- who may not trade it
  b int not null default 300 check (b between 5 and 20000), rest double precision not null default 0, max_position int not null default 5000,
  halt_until timestamptz, series text, series_key text, auto jsonb, -- how a series question settles itself
  featured int not null default 0, volume bigint not null default 0, traders int not null default 0, comments int not null default 0,
  created_by text, created_at timestamptz not null default now(), closed_at timestamptz, settled_at timestamptz,
  search tsvector generated always as (to_tsvector('simple', title || ' ' || short || ' ' || category || ' ' || coalesce(why,''))) stored
);
create index on events using gin (search); create index on events (status, closes_at); create index on events (category); create unique index on events (series, series_key) where series is not null;
create table markets (
  id bigserial primary key, event_id bigint not null references events(id) on delete cascade, idx int not null, label text not null,
  start double precision not null check (start > 0 and start < 1), sold bigint not null default 0, chance double precision not null, day_ago double precision,
  last int, volume bigint not null default 0, open_interest bigint not null default 0, result text check (result in ('yes','no','void')),
  unique (event_id, idx)
);
create table orders (
  id bigserial primary key, user_id text not null references "user"(id) on delete cascade, event_id bigint not null references events(id), market_id bigint not null references markets(id),
  side smallint not null check (side in (1,-1)), price int check (price between 1 and 99), qty bigint, budget bigint, filled bigint not null default 0, remaining bigint not null default 0,
  type text not null default 'limit' check (type in ('limit','market')), tif text not null default 'gtc' check (tif in ('gtc','gtd','ioc','fok')), post_only boolean not null default false, reduce_only boolean not null default false,
  status text not null default 'open' check (status in ('open','filled','cancelled','expired')), expires_at timestamptz, client_id text, via text not null default 'web', reason text,
  created_at timestamptz not null default now(), done_at timestamptz, unique (user_id, client_id)
);
create index on orders (event_id) where status = 'open'; create index on orders (user_id, id desc); create index on orders (expires_at) where status = 'open' and expires_at is not null;
create table trades (
  id bigserial primary key, event_id bigint not null references events(id), market_id bigint not null references markets(id), price int not null, qty bigint not null,
  buyer text references "user"(id) on delete set null, seller text references "user"(id) on delete set null, taker smallint not null, taker_order bigint, maker_order bigint, kind text not null default 'book' check (kind in ('book','duel')), at timestamptz not null default now()
);
create index on trades (market_id, id desc); create index on trades (event_id, id desc); create index on trades (buyer, id desc); create index on trades (seller, id desc); create index on trades (at desc);
create table positions (
  user_id text not null references "user"(id) on delete cascade, market_id bigint not null references markets(id), event_id bigint not null references events(id),
  n bigint not null default 0, cost bigint not null default 0, realized bigint not null default 0, reserved bigint not null default 0, payout bigint, settled boolean not null default false, updated_at timestamptz not null default now(),
  primary key (user_id, market_id)
);
create index on positions (market_id) where n <> 0; create index on positions (event_id);
create table prices (market_id bigint not null references markets(id) on delete cascade, at timestamptz not null default now(), chance real not null, vol bigint not null default 0);
create index on prices (market_id, at);

create table forecasts (id bigserial primary key, user_id text not null references "user"(id) on delete cascade, market_id bigint not null references markets(id), event_id bigint not null references events(id), chance int not null check (chance between 1 and 99), market_chance real not null, note text, at timestamptz not null default now());
create index on forecasts (market_id, user_id, at desc); create index on forecasts (user_id, at desc);
create table forecast_scores (user_id text not null references "user"(id) on delete cascade, market_id bigint not null references markets(id), brier real not null, market_brier real not null, last_chance int not null, hit boolean not null, at timestamptz not null default now(), primary key (user_id, market_id));

create table resolutions (
  id bigserial primary key, event_id bigint not null references events(id), outcome jsonb not null, -- {market_id: 'yes'|'no'} or {"void":true}
  note text not null, source_url text not null, quote text, snapshot_key text, snapshot_hash text, by_user text, by_auto boolean not null default false,
  challenge_until timestamptz not null, status text not null default 'open' check (status in ('open','final','overturned')), at timestamptz not null default now()
);
create table disputes (
  id bigserial primary key, resolution_id bigint not null references resolutions(id), event_id bigint not null references events(id), user_id text not null references "user"(id) on delete cascade, wants jsonb not null, reason text not null, source_url text not null,
  bond bigint not null, status text not null default 'open' check (status in ('open','upheld','rejected')), reply text, decided_by text, decided_at timestamptz, at timestamptz not null default now(), unique (resolution_id, user_id)
);

create table posts (
  id bigserial primary key, event_id bigint not null references events(id), user_id text not null references "user"(id) on delete cascade, parent_id bigint references posts(id), stance smallint not null default 0, body text not null, source_url text,
  score int not null default 0, hidden text, at timestamptz not null default now()
);
create index on posts (event_id, id desc);
create table post_votes (post_id bigint not null references posts(id) on delete cascade, user_id text not null references "user"(id) on delete cascade, primary key (post_id, user_id));
create table reports (id bigserial primary key, post_id bigint references posts(id) on delete cascade, event_id bigint references events(id), user_id text references "user"(id) on delete set null, reason text not null, status text not null default 'open', at timestamptz not null default now());

create table watches (user_id text not null references "user"(id) on delete cascade, event_id bigint not null references events(id) on delete cascade, at timestamptz not null default now(), primary key (user_id, event_id));
create table alerts (id bigserial primary key, user_id text not null references "user"(id) on delete cascade, market_id bigint not null references markets(id), above boolean not null, chance int not null check (chance between 1 and 99), fired_at timestamptz, at timestamptz not null default now());
create index on alerts (market_id) where fired_at is null;
create table notes (id bigserial primary key, user_id text not null references "user"(id) on delete cascade, kind text not null, title text not null, body text, href text, at timestamptz not null default now(), read_at timestamptz);
create index on notes (user_id, id desc);
create table push_subs (endpoint text primary key, user_id text not null references "user"(id) on delete cascade, keys jsonb not null, at timestamptz not null default now());

create table groups (id bigserial primary key, slug text unique not null, name text not null, kind text not null check (kind in ('friends','school','town','work')), code text unique not null, owner text references "user"(id) on delete set null, about text, colour int not null default 0, open boolean not null default false, at timestamptz not null default now());
create table group_members (group_id bigint not null references groups(id) on delete cascade, user_id text not null references "user"(id) on delete cascade, base bigint not null default 0, at timestamptz not null default now(), primary key (group_id, user_id));
create index on group_members (user_id);
create table duels (
  id bigserial primary key, code text unique not null, event_id bigint not null references events(id), market_id bigint not null references markets(id), from_user text not null references "user"(id) on delete cascade, to_user text references "user"(id) on delete cascade, side smallint not null, price int not null check (price between 1 and 99), qty bigint not null, words text,
  status text not null default 'open' check (status in ('open','on','declined','expired','cancelled')), trade_id bigint, expires_at timestamptz not null, at timestamptz not null default now()
);
create table combos (id bigserial primary key, user_id text not null references "user"(id) on delete cascade, legs jsonb not null, stake bigint not null check (stake > 0), payout bigint not null, chance real not null, status text not null default 'open' check (status in ('open','won','lost','void')), paid bigint, at timestamptz not null default now(), done_at timestamptz);
create index on combos (user_id, id desc); create index on combos (status) where status = 'open';
create table robots (
  id bigserial primary key, user_id text not null references "user"(id) on delete cascade, market_id bigint not null references markets(id), event_id bigint not null references events(id), kind text not null check (kind in ('stop','target','trail','ladder','weekly','believe','quote')),
  conf jsonb not null, budget bigint not null default 0, spent bigint not null default 0, state jsonb not null default '{}', status text not null default 'on' check (status in ('on','paused','done')), last_run timestamptz, at timestamptz not null default now()
);
create index on robots (event_id) where status = 'on';
create table robot_log (id bigserial primary key, robot_id bigint not null references robots(id) on delete cascade, text text not null, order_id bigint, at timestamptz not null default now());
create table ideas (id bigserial primary key, user_id text not null references "user"(id) on delete cascade, title text not null, category text not null, source_url text not null, closes_at timestamptz, detail text, status text not null default 'open' check (status in ('open','taken','declined')), reply text, event_id bigint references events(id), votes int not null default 1, at timestamptz not null default now());
create table idea_votes (idea_id bigint not null references ideas(id) on delete cascade, user_id text not null references "user"(id) on delete cascade, primary key (idea_id, user_id));
create table conflicts (user_id text not null references "user"(id) on delete cascade, event_id bigint not null references events(id) on delete cascade, reason text, at timestamptz not null default now(), primary key (user_id, event_id));
create table api_keys (id bigserial primary key, user_id text not null references "user"(id) on delete cascade, name text not null, hash text unique not null, tail text not null, scope text not null check (scope in ('read','trade')), used_at timestamptz, at timestamptz not null default now(), revoked_at timestamptz);
create table files (key text primary key, user_id text references "user"(id) on delete set null, kind text not null, mime text not null, bytes int not null, sha256 text not null, public boolean not null default false, at timestamptz not null default now());

create table audit (seq bigserial primary key, at timestamptz not null default now(), actor text not null, action text not null, ref text, data jsonb not null default '{}', prev text not null, hash text not null);
create trigger audit_keep before update or delete on audit for each row execute function ledger_no_change();
create table flags (id bigserial primary key, kind text not null, user_id text references "user"(id) on delete cascade, event_id bigint references events(id), detail jsonb not null, key text unique not null, status text not null default 'open' check (status in ('open','cleared','acted')), at timestamptz not null default now());
create table job_runs (name text primary key, last_at timestamptz, last_ok timestamptz, last_error text, runs bigint not null default 0, info jsonb);
create table readings (series text not null, key text not null, value double precision, raw text, source text, at timestamptz not null default now(), primary key (series, key));
create table settings (key text primary key, value jsonb not null, at timestamptz not null default now());
create table hits (key text not null, slot bigint not null, n int not null default 1, primary key (key, slot));
