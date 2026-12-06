-- patch2: room list + passwords, pick mode, sanctions, admin, photo purge. Run AFTER patch1.sql.
alter table rooms drop constraint if exists rooms_status_check;
alter table rooms add constraint rooms_status_check check (status in ('waiting','picking','playing','done','void'));
alter table rooms add column if not exists locked boolean not null default false;
alter table rooms add column if not exists pick_deadline_at timestamptz;
alter table rooms add column if not exists forfeit_by uuid references profiles;
alter table submissions add column if not exists purged_at timestamptz;
alter table submissions add column if not exists reviewed_at timestamptz;

create table if not exists room_secrets (room_id uuid primary key references rooms on delete cascade, pw_hash text not null);
create table if not exists room_picks (
  room_id uuid references rooms on delete cascade, profile_id uuid references profiles,
  song_no int not null, difficulty text not null check (difficulty in ('oni','ura')),
  created_at timestamptz not null default now(), primary key (room_id, profile_id));
alter table room_secrets enable row level security;
alter table room_picks enable row level security;
revoke all on room_secrets, room_picks from anon, authenticated;

do $$ begin alter publication supabase_realtime add table rooms; exception when others then null; end $$;
do $$ begin alter publication supabase_realtime add table room_players; exception when others then null; end $$;

create or replace function can_play() returns boolean language sql stable security definer as $$
  select exists(select 1 from profiles where id=auth.uid() and status='approved') $$;

create or replace function ensure_profile(p_discord_id text, p_name text, p_in_guild boolean)
returns profiles language plpgsql security definer as $$
declare r profiles;
begin
  if not p_in_guild then raise exception 'not a guild member'; end if;
  insert into profiles(id,discord_id,display_name,status) values (auth.uid(),p_discord_id,p_name,'approved')
  on conflict (id) do update set display_name=excluded.display_name, guild_checked_at=now();
  update profiles set status='approved', suspended_until=null
    where id=auth.uid() and status='suspended' and suspended_until is not null and suspended_until<now();
  select * into r from profiles where id=auth.uid();
  return r;
end $$;

drop function if exists create_room(text);
drop function if exists join_room(text);

create or replace function create_room(p_mode text, p_password text default null) returns rooms
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; c text;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if p_mode not in ('random','pick') then raise exception 'bad mode'; end if;
  c := upper(substr(md5(random()::text),1,5));
  insert into rooms(code,host_id,mode,locked) values (c,auth.uid(),p_mode,coalesce(length(p_password),0)>0) returning * into r;
  if coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (r.id, crypt(p_password, gen_salt('bf')));
  end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),1);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r;
end $$;

create or replace function join_room(p_room uuid, p_password text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; n int; h text;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into r from rooms where id=p_room;
  if r.id is null then raise exception 'room not found'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status='kicked') then raise exception 'kicked'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status<>'left') then return r.id; end if;
  if r.locked then
    select pw_hash into h from room_secrets where room_id=r.id;
    if p_password is null or crypt(p_password,h)<>h then raise exception 'wrong password'; end if;
  end if;
  select count(*) into n from room_players where room_id=r.id and status in ('joined','ready');
  if n>=2 or r.status<>'waiting' then raise exception 'room full'; end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),2)
    on conflict (room_id,profile_id) do update set status='joined', seat=2;
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r.id;
end $$;

create or replace function start_picks(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() then raise exception 'host only'; end if;
  if rm.mode<>'pick' or rm.status<>'waiting' then raise exception 'cannot start picks'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  update rooms set status='picking', pick_deadline_at=now()+make_interval(secs=>coalesce((config->>'pick_secs')::int,120)) where id=p_room;
  insert into events(room_id,type,actor) values (p_room,'picks_started',auth.uid());
end $$;

create or replace function pick_status(p_room uuid) returns table(profile_id uuid) language sql security definer as $$
  select profile_id from room_picks where room_id=p_room and in_room(p_room) $$;

create or replace function pick_song(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs; l1 int; l2 int; p1 uuid; p2 uuid; a room_picks; b room_picks;
begin
  select * into rm from rooms where id=p_room;
  if not in_room(p_room) or rm.status<>'picking' or now()>rm.pick_deadline_at then raise exception 'cannot pick'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff='ura' and s.ura is null then raise exception 'no ura'; end if;
  if p_diff='oni' and s.oni is null then raise exception 'no oni'; end if;
  insert into room_picks(room_id,profile_id,song_no,difficulty) values (p_room,auth.uid(),p_song,p_diff)
    on conflict (room_id,profile_id) do update set song_no=excluded.song_no, difficulty=excluded.difficulty;
  insert into events(room_id,type,actor) values (p_room,'picked',auth.uid());
  if (select count(*) from room_picks where room_id=p_room)=2 then
    select profile_id into p1 from room_players where room_id=p_room and seat=1;
    select profile_id into p2 from room_players where room_id=p_room and seat=2;
    select * into a from room_picks where room_id=p_room and profile_id=p1;
    select * into b from room_picks where room_id=p_room and profile_id=p2;
    l1 := (rm.config->'time_limits_sec'->>0)::int; l2 := (rm.config->'time_limits_sec'->>1)::int;
    insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at) values
      (p_room,1,a.song_no,a.difficulty,p1,now(),now()+make_interval(secs=>l1)),
      (p_room,2,b.song_no,b.difficulty,p2,now(),now()+make_interval(secs=>l1+l2));
    update rooms set status='playing' where id=p_room;
    insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',null,jsonb_build_object('ord',1,'song_no',a.song_no));
    insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',null,jsonb_build_object('ord',2,'song_no',b.song_no));
  end if;
end $$;

create or replace function resolve_picks(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms; n int; missing uuid;
begin
  select * into rm from rooms where id=p_room;
  if not in_room(p_room) or rm.status<>'picking' or now()<=rm.pick_deadline_at then return; end if;
  select count(*) into n from room_picks where room_id=p_room;
  if n=0 then
    update rooms set status='void' where id=p_room;
    insert into events(room_id,type) values (p_room,'void');
  elsif n=1 then
    select profile_id into missing from room_players where room_id=p_room and status in ('joined','ready')
      and profile_id not in (select profile_id from room_picks where room_id=p_room);
    update rooms set status='done', forfeit_by=missing where id=p_room;
    insert into events(room_id,type,actor) values (p_room,'forfeit',missing);
  end if;
end $$;

-- admin
create or replace function resolve_report(p_report uuid, p_uphold boolean, p_kind text, p_days int default 7) returns void
language plpgsql security definer as $$
declare rp reports;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select * into rp from reports where id=p_report;
  update reports set status=case when p_uphold then 'upheld' else 'dismissed' end, resolved_by=auth.uid() where id=p_report;
  if p_uphold and p_kind is not null then
    insert into sanctions(profile_id,kind,reason,report_id,until)
    values (rp.target_id,p_kind,rp.reason,rp.id,case when p_kind='suspend' then now()+make_interval(days=>p_days) end);
    if p_kind='suspend' then update profiles set status='suspended', suspended_until=now()+make_interval(days=>p_days) where id=rp.target_id;
    elsif p_kind='ban' then update profiles set status='banned' where id=rp.target_id;
    elsif p_kind='void_record' then update rooms set status='void' where id=rp.room_id; end if;
  end if;
  insert into events(room_id,type,actor,payload) values (rp.room_id,'report_resolved',auth.uid(),jsonb_build_object('uphold',p_uphold,'kind',p_kind));
end $$;

create or replace function review_submission(p_id uuid) returns void language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update submissions set reviewed_at=now() where id=p_id;
end $$;

-- photo purge (called only by the edge function with the service role)
create or replace function purgeable_photos() returns table(id uuid, photo_path text) language sql security definer as $$
  select s.id, s.photo_path from submissions s
  where s.photo_path is not null and s.purged_at is null and s.uploaded_at < now()-interval '24 hours'
    and not exists (select 1 from reports r where r.room_id=s.room_id and r.status='open') $$;
create or replace function mark_purged(p_ids uuid[]) returns void language sql security definer as $$
  update submissions set purged_at=now(), photo_path=null where id=any(p_ids) $$;
revoke execute on function purgeable_photos(), mark_purged(uuid[]) from public, anon, authenticated;
grant execute on function purgeable_photos(), mark_purged(uuid[]) to service_role;
grant execute on all functions in schema public to authenticated;
revoke execute on function purgeable_photos(), mark_purged(uuid[]) from authenticated;

-- empty rooms disappear
alter table room_players add column if not exists last_seen timestamptz not null default now();
alter table events drop constraint if exists events_room_id_fkey;
alter table events add constraint events_room_id_fkey foreign key (room_id) references rooms(id) on delete cascade;

create or replace function touch_room(p_room uuid) returns void language sql security definer as $$
  update room_players set last_seen=now() where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready') $$;

create or replace function cleanup_rooms() returns void language plpgsql security definer as $$
begin
  -- waiting rooms nobody is in: delete
  delete from rooms r where r.status='waiting' and not exists (
    select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready') and p.last_seen > now()-interval '90 seconds');
  -- matches abandoned mid-way: void (records kept)
  update rooms r set status='void' where r.status in ('picking','playing') and not exists (
    select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready') and p.last_seen > now()-interval '10 minutes');
end $$;

create or replace function leave_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms; nxt uuid;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null then return; end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='waiting' then
    select profile_id into nxt from room_players where room_id=p_room and status in ('joined','ready') order by seat limit 1;
    if nxt is null then delete from rooms where id=p_room;
    elsif rm.host_id=auth.uid() then update rooms set host_id=nxt where id=p_room; end if;
  end if;
end $$;
grant execute on function touch_room(uuid), cleanup_rooms(), leave_room(uuid) to authenticated;
