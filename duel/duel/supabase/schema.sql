-- SRCUP duel: schema v1 (Supabase / Postgres)
create extension if not exists pgcrypto;

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  discord_id text unique not null,
  display_name text not null,
  role text not null default 'user' check (role in ('user','admin')),
  status text not null default 'pending' check (status in ('pending','approved','suspended','banned')),
  suspended_until timestamptz,
  guild_checked_at timestamptz,
  created_at timestamptz not null default now()
);

create table hiroba_snapshots (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles on delete cascade,
  image_path text,
  nickname text not null, title text, mydon text, dan text,
  approved_by uuid references profiles,
  created_at timestamptz not null default now()
);

create table rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  host_id uuid not null references profiles,
  game text not null default 'duel',
  mode text not null default 'random' check (mode in ('random','pick')),
  config jsonb not null default '{"song_count":2,"time_limits_sec":[300,240],"win_rule":"sum"}',
  status text not null default 'waiting' check (status in ('waiting','playing','done','void')),
  created_at timestamptz not null default now()
);

create table room_players (
  room_id uuid references rooms on delete cascade,
  profile_id uuid references profiles,
  snapshot_id uuid references hiroba_snapshots,
  seat int not null check (seat in (1,2)),
  status text not null default 'joined' check (status in ('joined','ready','kicked','left')),
  primary key (room_id, profile_id)
);

create table room_songs (
  room_id uuid references rooms on delete cascade,
  ord int not null,
  song_no int not null,
  difficulty text not null check (difficulty in ('oni','ura')),
  picked_by uuid references profiles,
  revealed_at timestamptz,
  deadline_at timestamptz,
  primary key (room_id, ord)
);

create table submissions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms on delete cascade,
  ord int not null,
  profile_id uuid not null references profiles,
  photo_path text,
  score int not null, good int, ok int, ng int,
  source text not null default 'manual' check (source in ('manual','ocr','edited')),
  uploaded_at timestamptz not null default now(),
  unique (room_id, ord, profile_id)
);

create table room_kicks (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms on delete cascade,
  target_id uuid references profiles, by_profile_id uuid references profiles,
  created_at timestamptz not null default now()
);

create table reports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references rooms,
  reporter_id uuid not null references profiles,
  target_id uuid not null references profiles,
  reason text not null,
  status text not null default 'open' check (status in ('open','upheld','dismissed')),
  resolved_by uuid references profiles,
  created_at timestamptz not null default now()
);

create table sanctions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles,
  kind text not null check (kind in ('warning','void_record','suspend','ban')),
  reason text, report_id uuid references reports, until timestamptz,
  created_at timestamptz not null default now()
);

create table events (
  id bigserial primary key,
  room_id uuid references rooms,
  type text not null, actor uuid references profiles,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- helpers
create function is_admin() returns boolean language sql stable security definer as
$$ select exists(select 1 from profiles where id=auth.uid() and role='admin') $$;
create function in_room(r uuid) returns boolean language sql stable security definer as
$$ select exists(select 1 from room_players where room_id=r and profile_id=auth.uid()) $$;

-- RLS
alter table profiles enable row level security;
alter table hiroba_snapshots enable row level security;
alter table rooms enable row level security;
alter table room_players enable row level security;
alter table room_songs enable row level security;
alter table submissions enable row level security;
alter table room_kicks enable row level security;
alter table reports enable row level security;
alter table sanctions enable row level security;
alter table events enable row level security;

create policy p_read on profiles for select using (auth.uid() is not null);
create policy snap_own on hiroba_snapshots for select using (profile_id=auth.uid() or is_admin());
create policy room_read on rooms for select using (auth.uid() is not null);
create policy rp_read on room_players for select using (auth.uid() is not null);
create policy rs_read on room_songs for select using (in_room(room_id) or is_admin());
create policy sub_read on submissions for select using (in_room(room_id) or is_admin());
create policy rep_read on reports for select using (reporter_id=auth.uid() or is_admin());
create policy ev_read on events for select using (in_room(room_id) or is_admin());
-- all writes go through the functions below (security definer); no direct write policies.

-- server-time functions
create function reveal_song(p_room uuid, p_ord int, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare lim int;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  select (config->'time_limits_sec'->>(p_ord-1))::int into lim from rooms where id=p_room;
  insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at)
  values (p_room,p_ord,p_song,p_diff,auth.uid(),now(),now()+make_interval(secs=>lim));
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('ord',p_ord,'song_no',p_song));
end $$;

create function submit_result(p_room uuid, p_ord int, p_photo text, p_score int, p_good int, p_ok int, p_ng int)
returns void language plpgsql security definer as $$
declare dl timestamptz;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  select deadline_at into dl from room_songs where room_id=p_room and ord=p_ord;
  if dl is null or now() > dl then raise exception 'deadline passed'; end if;
  insert into submissions(room_id,ord,profile_id,photo_path,score,good,ok,ng)
  values (p_room,p_ord,auth.uid(),p_photo,p_score,p_good,p_ok,p_ng);
  insert into events(room_id,type,actor,payload) values (p_room,'submitted',auth.uid(),jsonb_build_object('ord',p_ord));
end $$;

create function file_report(p_room uuid, p_target uuid, p_reason text) returns void
language plpgsql security definer as $$
declare last_sub timestamptz;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  select max(uploaded_at) into last_sub from submissions where room_id=p_room;
  if last_sub is null or now() > last_sub + interval '24 hours' then raise exception 'report window closed'; end if;
  insert into reports(room_id,reporter_id,target_id,reason) values (p_room,auth.uid(),p_target,p_reason);
  insert into events(room_id,type,actor) values (p_room,'reported',auth.uid());
end $$;

-- 24h photo purge (schedule with pg_cron): photos of unreported rooms older than 24h
-- delete from storage.objects where bucket_id='results' and name in (...)  -- see purge job
create view room_results as
  select room_id, profile_id, sum(score) as total from submissions group by room_id, profile_id;
