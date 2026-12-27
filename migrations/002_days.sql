create table worth_days (user_id text not null references "user"(id) on delete cascade, day date not null, worth bigint not null, granted bigint not null, primary key (user_id, day));
create index on worth_days (day);
create table seen (event_id bigint not null references events(id) on delete cascade, day date not null, n int not null default 0, primary key (event_id, day));
