-- patch31: 준비(Ready) 시스템 + 대기열 모드(자선곡 모드 대체). patch30 이후 실행.
alter table rooms drop constraint if exists rooms_mode_check;
alter table rooms add constraint rooms_mode_check check (mode in ('random','free','pick','queue'));

create or replace function room_config(p_mode text, p_t1 int, p_t2 int, p_pick int) returns jsonb
language sql immutable as $$
  select jsonb_build_object('win_rule','sum',
    'song_count', case when p_mode='random' then 1 when p_mode in ('free','queue') then 99 else 2 end,
    'time_limits_sec', jsonb_build_array(p_t1 + case when p_mode='pick' then p_t2 else 0 end),
    'pick_secs', p_pick) $$;

create table if not exists room_queue (
  id bigserial primary key,
  room_id uuid not null references rooms(id) on delete cascade,
  song_no int not null,
  difficulty text not null check (difficulty in ('oni','ura')),
  picked_by uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists room_queue_room on room_queue(room_id, id);
alter table room_queue enable row level security;
drop policy if exists rq_read on room_queue;
create policy rq_read on room_queue for select using (in_room(room_id) or is_admin());
do $$ begin alter publication supabase_realtime add table room_queue; exception when others then null; end $$;

create or replace function clear_queue_on_mode() returns trigger language plpgsql security definer as $$
begin
  if new.mode<>'queue' and old.mode='queue' then delete from room_queue where room_id=new.id; end if;
  return new;
end $$;
drop trigger if exists trg_clear_queue on rooms;
create trigger trg_clear_queue after update of mode on rooms for each row execute function clear_queue_on_mode();

create or replace function create_room(p_mode text, p_password text default null, p_name text default null, p_slots int default 2) returns rooms
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; c text; nm text; sl int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if p_mode not in ('random','free','pick','queue') then raise exception 'bad mode'; end if;
  c := upper(substr(md5(random()::text),1,5));
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  sl := case when p_mode='pick' then 2 else greatest(2, least(coalesce(p_slots,2),16)) end;
  insert into rooms(code,host_id,mode,locked,name,config)
  values (c,auth.uid(),p_mode,coalesce(length(p_password),0)>0,nm,
    room_config(p_mode,300,240,120) || jsonb_build_object('closed', (select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(sl+1,16) s)))
  returning * into r;
  if coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (r.id, crypt(p_password, gen_salt('bf')));
  end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),1);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r;
end $$;
grant execute on function create_room(text,text,text,int) to authenticated;

create or replace function update_room(p_room uuid, p_name text, p_mode text, p_password text default null,
  p_clear_password boolean default false, p_t1 int default 300, p_t2 int default 240, p_pick int default 120,
  p_diff text default null, p_win text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare rm rooms; nm text; keep_diff text; keep_win text; cl jsonb; keep_filter jsonb;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if p_mode not in ('random','free','pick','queue') then raise exception 'bad mode'; end if;
  if p_t1 not between 30 and 3600 or p_t2 not between 30 and 3600 or p_pick not between 15 and 600 then raise exception 'bad time'; end if;
  if p_diff is not null and p_diff not in ('oni','any') then raise exception 'bad diff'; end if;
  if p_win is not null and p_win not in ('score','accuracy') then raise exception 'bad win rule'; end if;
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  cl := coalesce(rm.config->'closed','[]'::jsonb);
  if p_mode='pick' then
    if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))>2 then raise exception 'duel needs 2 players'; end if;
    cl := (select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(3,16) s);
  end if;
  keep_diff := coalesce(p_diff, rm.config->>'diff', 'oni');
  keep_win := coalesce(p_win, rm.config->>'win', 'score');
  keep_filter := coalesce(rm.config->'filter', '{}'::jsonb);
  update rooms set name=nm, mode=p_mode,
    config=room_config(p_mode,p_t1,p_t2,p_pick) || jsonb_build_object('diff',keep_diff,'win',keep_win,'closed',cl,'filter',keep_filter) where id=p_room;
  if p_clear_password then
    delete from room_secrets where room_id=p_room; update rooms set locked=false where id=p_room;
  elsif coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (p_room, crypt(p_password, gen_salt('bf')))
      on conflict (room_id) do update set pw_hash=excluded.pw_hash;
    update rooms set locked=true where id=p_room;
  end if;
  insert into events(room_id,type,actor) values (p_room,'settings_changed',auth.uid());
end $$;
grant execute on function update_room(uuid,text,text,text,boolean,int,int,int,text,text) to authenticated;

create or replace function set_ready(p_room uuid, p_ready boolean) returns void
language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'waiting' then raise exception 'not now'; end if;
  if rm.host_id=auth.uid() then return; end if;
  update room_players set status = case when p_ready then 'ready' else 'joined' end
   where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready');
  if not found then raise exception 'not a player'; end if;
end $$;
grant execute on function set_ready(uuid,boolean) to authenticated;

create or replace function queue_add(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.mode<>'queue' then raise exception 'not queue mode'; end if;
  if rm.status not in ('waiting','playing') then raise exception 'not now'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready')) then raise exception 'not a player'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff not in ('oni','ura') or (p_diff='ura' and s.ura is null) or (p_diff='oni' and s.oni is null) then raise exception 'bad difficulty'; end if;
  if (select count(*) from room_queue where room_id=p_room)>=16 then raise exception 'queue full'; end if;
  insert into room_queue(room_id,song_no,difficulty,picked_by) values (p_room,p_song,p_diff,auth.uid());
  insert into events(room_id,type,actor,payload) values (p_room,'queue_added',auth.uid(),jsonb_build_object('song_no',p_song));
end $$;

create or replace function queue_remove(p_room uuid, p_id bigint) returns void
language plpgsql security definer as $$
declare rm rooms; q room_queue;
begin
  select * into rm from rooms where id=p_room;
  select * into q from room_queue where id=p_id and room_id=p_room;
  if q.id is null then return; end if;
  if rm.host_id<>auth.uid() and q.picked_by<>auth.uid() then raise exception 'not allowed'; end if;
  delete from room_queue where id=p_id;
  insert into events(room_id,type,actor,payload) values (p_room,'queue_removed',auth.uid(),jsonb_build_object('song_no',q.song_no));
end $$;
grant execute on function queue_add(uuid,int,text), queue_remove(uuid,bigint) to authenticated;

create or replace function queue_next(p_room uuid) returns void
language plpgsql security definer as $$
declare rm rooms; lastr room_songs;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.mode<>'queue' then raise exception 'host only'; end if;
  if rm.status<>'playing' then raise exception 'not now'; end if;
  select * into lastr from room_songs where room_id=p_room order by ord desc limit 1;
  if lastr.ord is not null and now() <= lastr.deadline_at and exists(
    select 1 from room_players p where p.room_id=p_room and p.status in ('joined','ready')
      and not exists(select 1 from submissions x where x.room_id=p_room and x.ord=lastr.ord and x.profile_id=p.profile_id)) then
    raise exception 'round not over';
  end if;
  update room_players set status='joined' where room_id=p_room and status='ready';
  update rooms set status='waiting' where id=p_room;
end $$;
grant execute on function queue_next(uuid) to authenticated;

create or replace function start_play(p_room uuid) returns void
language plpgsql security definer as $$
declare rm rooms; lim int; cur room_songs; q room_queue; nxt int;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  if exists(select 1 from room_players where room_id=p_room and status='joined' and profile_id<>rm.host_id) then raise exception 'not ready'; end if;
  lim := (rm.config->'time_limits_sec'->>0)::int;
  if rm.mode='queue' then
    select * into q from room_queue where room_id=p_room order by id limit 1 for update;
    if q.id is null then raise exception 'no song'; end if;
    select coalesce(max(ord),0)+1 into nxt from room_songs where room_id=p_room;
    if nxt>30 then raise exception 'too many rounds'; end if;
    insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at)
      values (p_room,nxt,q.song_no,q.difficulty,q.picked_by,now(),now()+make_interval(secs=>lim));
    delete from room_queue where id=q.id;
  else
    select * into cur from room_songs where room_id=p_room and deadline_at is null limit 1;
    if cur.song_no is null then raise exception 'no song'; end if;
    update room_songs set deadline_at=now()+make_interval(secs=>lim), revealed_at=now() where room_id=p_room and ord=cur.ord;
  end if;
  update room_players set status='joined' where room_id=p_room and status='ready';
  delete from reroll_votes where room_id=p_room;
  update rooms set status='playing' where id=p_room;
  insert into events(room_id,type,actor) values (p_room,'game_started',auth.uid());
end $$;
grant execute on function start_play(uuid) to authenticated;
