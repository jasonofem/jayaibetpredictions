// Schema for the results ledger. Only the published ladder is stored: one row
// per (matchday, target) with the exact legs and SportyBet prices that were
// shown, so the record cannot be rewritten after kickoff.
export const SCHEMA_STATEMENTS: string[] = [
  `create table if not exists slips (
     id bigserial primary key,
     matchday date not null,
     target integer not null,
     achieved numeric(10, 2) not null,
     style text,
     legs integer not null,
     leagues integer,
     joint_probability numeric(10, 6),
     expected_return numeric(10, 4),
     risk_grade text,
     sports_provider text,
     odds_provider text,
     status text not null default 'pending',
     created_at timestamptz not null default now(),
     settled_at timestamptz,
     unique (matchday, target)
   )`,
  `create table if not exists slip_legs (
     id bigserial primary key,
     slip_id bigint not null references slips (id) on delete cascade,
     matchday date not null,
     fixture_id text not null,
     league text not null,
     home text not null,
     away text not null,
     market_key text not null,
     selection text not null,
     odds numeric(6, 2) not null,
     probability numeric(6, 4) not null,
     home_goals integer,
     away_goals integer,
     status text not null default 'pending',
     unique (slip_id, fixture_id)
   )`,
  `create index if not exists slip_legs_matchday_idx on slip_legs (matchday)`,
  `create index if not exists slips_matchday_idx on slips (matchday desc)`,
];
