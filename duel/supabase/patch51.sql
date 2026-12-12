-- 관전자 기능: 응원 반응 / 승부 예측 / 대기열 곡 선택 허용 옵션

-- 1) 응원 반응
create table if not exists reactions(
  id bigserial primary key,
  room_id uuid not null references rooms(id) on delete cascade,
  profile_id uuid not null,
  k text not null,
  created_at timestamptz not null default now());
create index if not exists reactions_room_id on reactions(room_id, id);
alter table reactions enable row level security;
drop policy if exists react_read on reactions;
create policy react_read on reactions for select using (in_room(room_id));
grant select on reactions to authenticated;
grant all on reactions to service_role;
grant usage, select on sequence reactions_id_seq to service_role;

create or replace function send_reaction(p_room uuid, p_k text) returns void
language plpgsql security definer as $$
begin
  if p_k not in ('cheer','happy','shock','face') then raise exception 'bad reaction'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready','spectator')) then raise exception 'not in room'; end if;
  if exists(select 1 from reactions where room_id=p_room and profile_id=auth.uid() and created_at > now()-interval '1500 milliseconds') then return; end if;
  insert into reactions(room_id,profile_id,k) values (p_room,auth.uid(),p_k);
  delete from reactions where room_id=p_room and created_at < now()-interval '10 minutes';
end $$;
grant execute on function send_reaction(uuid,text) to authenticated;

-- 2) 승부 예측 (곡마다 1등 예측, 관전자만, 첫 제출 전까지)
create table if not exists predictions(
  room_id uuid not null references rooms(id) on delete cascade,
  ord int not null,
  voter uuid not null,
  pick uuid not null,
  rts timestamptz,
  created_at timestamptz not null default now(),
  primary key(room_id, ord, voter));
alter table predictions enable row level security;
drop policy if exists pred_read on predictions;
create policy pred_read on predictions for select using (in_room(room_id));
grant select on predictions to authenticated;
grant all on predictions to service_role;

create or replace function predict(p_room uuid, p_ord int, p_pick uuid) returns void
language plpgsql security definer as $$
declare rm rooms; s room_songs;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'playing' then raise exception 'not now'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status='spectator') then raise exception 'spectators only'; end if;
  select * into s from room_songs where room_id=p_room and ord=p_ord and deadline_at is not null;
  if s.ord is null or now() > s.deadline_at then raise exception 'voting closed'; end if;
  if exists(select 1 from submissions where room_id=p_room and ord=p_ord) then raise exception 'voting closed'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=p_pick and status in ('joined','ready')) then raise exception 'bad pick'; end if;
  insert into predictions(room_id,ord,voter,pick,rts) values (p_room,p_ord,auth.uid(),p_pick,s.revealed_at)
  on conflict (room_id,ord,voter) do update set pick=excluded.pick, rts=excluded.rts, created_at=now();
end $$;
grant execute on function predict(uuid,int,uuid) to authenticated;

-- 3) 대기열 모드에서 관전자도 곡 예약 허용 (방장 옵션)
create or replace function set_spec_queue(p_room uuid, p_on boolean) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  update rooms set config = coalesce(config,'{}'::jsonb) || jsonb_build_object('spec_queue', coalesce(p_on,false)) where id=p_room;
end $$;
grant execute on function set_spec_queue(uuid,boolean) to authenticated;

create or replace function queue_add(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.mode<>'queue' then raise exception 'not queue mode'; end if;
  if rm.status not in ('waiting','playing') then raise exception 'not now'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid()
      and (status in ('joined','ready') or (status='spectator' and coalesce(rm.config->>'spec_queue','false')='true'))) then raise exception 'not a player'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff not in ('oni','ura') or (p_diff='ura' and s.ura is null) or (p_diff='oni' and s.oni is null) then raise exception 'bad difficulty'; end if;
  if (select count(*) from room_queue where room_id=p_room)>=16 then raise exception 'queue full'; end if;
  insert into room_queue(room_id,song_no,difficulty,picked_by) values (p_room,p_song,p_diff,auth.uid());
  insert into events(room_id,type,actor,payload) values (p_room,'queue_added',auth.uid(),jsonb_build_object('song_no',p_song));
end $$;
grant execute on function queue_add(uuid,int,text) to authenticated;

-- update_room이 spec_queue 옵션을 지우지 않도록 보존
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
    config=room_config(p_mode,p_t1,p_t2,p_pick) || jsonb_build_object('diff',keep_diff,'win',keep_win,'closed',cl,'filter',keep_filter,'spec_queue',coalesce(rm.config->'spec_queue','false'::jsonb)) where id=p_room;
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
