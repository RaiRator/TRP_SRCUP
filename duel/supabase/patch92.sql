-- patch92: 일반 모드(free)를 대기열 모드로 통합 + "방장만 곡 선택"(config.host_only)
-- 1) 대기 중인 기존 free 방 → queue + host_only
update rooms set mode='queue', config = coalesce(config,'{}'::jsonb) || '{"host_only":true}'::jsonb
 where mode='free' and status in ('waiting','done','void');

-- 2) 방장만 곡 선택 토글
create or replace function set_host_only(p_room uuid, p_on boolean) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  update rooms set config = coalesce(config,'{}'::jsonb) || jsonb_build_object('host_only', coalesce(p_on,false)) where id=p_room;
end $$;
grant execute on function set_host_only(uuid,boolean) to authenticated;

-- 3) queue_add: host_only 방에서는 방장만 예약 가능
create or replace function queue_add(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.mode<>'queue' then raise exception 'not queue mode'; end if;
  if rm.status not in ('waiting','playing') then raise exception 'not now'; end if;
  if coalesce(rm.config->>'host_only','false')='true' and rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid()
      and (status in ('joined','ready') or (status='spectator' and coalesce(rm.config->>'spec_queue','false')='true'))) then raise exception 'not a player'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff not in ('oni','ura') or (p_diff='ura' and s.ura is null) or (p_diff='oni' and s.oni is null) then raise exception 'bad difficulty'; end if;
  if not exists(select 1 from filter_candidates(room_filter(rm)) c where c.song_no = p_song and c.diff = p_diff) then raise exception 'song not allowed by room filter'; end if;
  if (select count(*) from room_queue where room_id=p_room)>=16 then raise exception 'queue full'; end if;
  insert into room_queue(room_id,song_no,difficulty,picked_by) values (p_room,p_song,p_diff,auth.uid());
  insert into events(room_id,type,actor,payload) values (p_room,'queue_added',auth.uid(),jsonb_build_object('song_no',p_song));
end $$;
grant execute on function queue_add(uuid,int,text) to authenticated;

-- 4) 방 대기열 삭제는 host_only와 무관(본인/방장) — 기존 그대로.

-- 5) create_room: 옛 클라이언트가 'free'를 보내면 queue + host_only 로 변환
create or replace function create_room(p_mode text, p_password text default null, p_name text default null, p_slots int default 2) returns rooms
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; c text; nm text; sl int; md text; ho boolean := false;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if p_mode not in ('random','free','pick','queue') then raise exception 'bad mode'; end if;
  md := p_mode; if md='free' then md := 'queue'; ho := true; end if;
  c := upper(substr(md5(random()::text),1,5));
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  sl := case when md='pick' then 2 else greatest(2, least(coalesce(p_slots,2),16)) end;
  insert into rooms(code,host_id,mode,locked,name,config)
  values (c,auth.uid(),md,coalesce(length(p_password),0)>0,nm,
    room_config(md,300,240,120) || jsonb_build_object('closed', (select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(sl+1,16) s))
      || case when ho then '{"host_only":true}'::jsonb else '{}'::jsonb end)
  returning * into r;
  if coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (r.id, crypt(p_password, gen_salt('bf')));
  end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),1);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r;
end $$;
grant execute on function create_room(text,text,text,int) to authenticated;

-- 6) update_room: spec_queue·host_only 보존, 'free' → queue+host_only
create or replace function update_room(p_room uuid, p_name text, p_mode text, p_password text default null,
  p_clear_password boolean default false, p_t1 int default 300, p_t2 int default 240, p_pick int default 120,
  p_diff text default null, p_win text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare rm rooms; nm text; keep_diff text; keep_win text; cl jsonb; keep_filter jsonb; md text; ho jsonb;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if p_mode not in ('random','free','pick','queue') then raise exception 'bad mode'; end if;
  md := p_mode; ho := coalesce(rm.config->'host_only','false'::jsonb);
  if md='free' then md := 'queue'; ho := 'true'::jsonb; end if;
  if p_t1 not between 30 and 3600 or p_t2 not between 30 and 3600 or p_pick not between 15 and 600 then raise exception 'bad time'; end if;
  if p_diff is not null and p_diff not in ('oni','any') then raise exception 'bad diff'; end if;
  if p_win is not null and p_win not in ('score','accuracy') then raise exception 'bad win rule'; end if;
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  cl := coalesce(rm.config->'closed','[]'::jsonb);
  if md='pick' then
    if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))>2 then raise exception 'duel needs 2 players'; end if;
    cl := (select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(3,16) s);
  end if;
  keep_diff := coalesce(p_diff, rm.config->>'diff', 'oni');
  keep_win := coalesce(p_win, rm.config->>'win', 'score');
  keep_filter := coalesce(rm.config->'filter', '{}'::jsonb);
  update rooms set name=nm, mode=md,
    config=room_config(md,p_t1,p_t2,p_pick) || jsonb_build_object('diff',keep_diff,'win',keep_win,'closed',cl,'filter',keep_filter,
      'spec_queue',coalesce(rm.config->'spec_queue','false'::jsonb),'host_only',ho) where id=p_room;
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
