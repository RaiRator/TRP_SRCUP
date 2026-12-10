-- patch33: 관전 모드. patch32 이후 실행.
-- 참가자는 대기 중/경기 중 언제든 "관전"으로 바꿀 수 있고(방장 제외), 관전자는
-- 준비·시작 판정, 라운드 완료 판정, 점수 제출에서 빠집니다. 대기 중에는 빈 자리가 있으면 다시 참가할 수 있어요.
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid='room_players'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%status%' loop
    execute format('alter table room_players drop constraint %I', c.conname);
  end loop;
end $$;
alter table room_players add constraint room_players_status_check check (status in ('joined','ready','kicked','left','spectator'));

-- 관전 전환 / 복귀
create or replace function set_spectate(p_room uuid, p_on boolean) returns void
language plpgsql security definer as $$
declare rm rooms; me room_players; sx int; n_songs int; n_done int;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.status not in ('waiting','playing') then raise exception 'not now'; end if;
  select * into me from room_players where room_id=p_room and profile_id=auth.uid();
  if me.profile_id is null or me.status in ('kicked','left') then raise exception 'not a player'; end if;
  if p_on then
    if me.status='spectator' then return; end if;
    if rm.host_id=auth.uid() then raise exception 'host cannot spectate'; end if;
    update room_players set status='spectator' where room_id=p_room and profile_id=auth.uid();
    insert into events(room_id,type,actor) values (p_room,'spectating',auth.uid());
    -- 경기 중: 남은 참가자가 모두 제출했다면 라운드/방 종료 판정
    if rm.status='playing' then
      select count(*) into n_songs from room_songs where room_id=p_room;
      select count(*) into n_done from (
        select ord from submissions where room_id=p_room group by ord
        having count(distinct profile_id) >= (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))
      ) t;
      if n_songs >= coalesce((rm.config->>'song_count')::int,2) and n_done >= n_songs
         and exists(select 1 from room_players where room_id=p_room and status in ('joined','ready')) then
        update rooms set status='done' where id=p_room;
        insert into events(room_id,type) values (p_room,'finished');
      end if;
    end if;
  else
    if me.status<>'spectator' then return; end if;
    if rm.status<>'waiting' then raise exception 'not now'; end if;
    if me.seat is not null
       and not exists(select 1 from room_players where room_id=p_room and seat=me.seat and status in ('joined','ready'))
       and not (coalesce(rm.config->'closed','[]'::jsonb) @> to_jsonb(me.seat)) then
      sx := me.seat;
    else
      sx := free_seat(p_room);
    end if;
    if sx is null then raise exception 'room full'; end if;
    update room_players set status='joined', seat=sx where room_id=p_room and profile_id=auth.uid();
    insert into events(room_id,type,actor) values (p_room,'joined',auth.uid());
  end if;
end $$;
grant execute on function set_spectate(uuid,boolean) to authenticated;

-- 관전자는 점수 제출 불가
create or replace function submit_result(p_room uuid, p_ord int, p_photo text, p_score int, p_good int, p_ok int, p_ng int)
returns void language plpgsql security definer as $$
declare dl timestamptz; rm rooms; n_songs int; n_done int;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  if exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status='spectator') then raise exception 'spectator'; end if;
  select deadline_at into dl from room_songs where room_id=p_room and ord=p_ord;
  if dl is null or now() > dl then raise exception 'deadline passed'; end if;
  insert into submissions(room_id,ord,profile_id,photo_path,score,good,ok,ng)
  values (p_room,p_ord,auth.uid(),p_photo,p_score,p_good,p_ok,p_ng);
  insert into events(room_id,type,actor,payload) values (p_room,'submitted',auth.uid(),jsonb_build_object('ord',p_ord));
  select * into rm from rooms where id=p_room;
  select count(*) into n_songs from room_songs where room_id=p_room;
  select count(*) into n_done from (
    select ord from submissions where room_id=p_room group by ord
    having count(distinct profile_id) >= (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))
  ) t;
  if rm.status='playing' and n_songs >= coalesce((rm.config->>'song_count')::int,2) and n_done >= n_songs then
    update rooms set status='done' where id=p_room;
    insert into events(room_id,type) values (p_room,'finished');
  end if;
end $$;
grant execute on function submit_result(uuid,int,text,int,int,int,int) to authenticated;

-- 재입장(이미 방에 있는 관전자)은 그대로 통과
create or replace function join_room(p_room uuid, p_password text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; h text; sx int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into r from rooms where id=p_room;
  if r.id is null then raise exception 'room not found'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status='kicked') then raise exception 'kicked'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status in ('joined','ready','spectator')) then
    update room_players set last_seen=now() where room_id=r.id and profile_id=auth.uid(); return r.id; end if;
  if r.locked then
    select pw_hash into h from room_secrets where room_id=r.id;
    if p_password is null or crypt(p_password,h)<>h then raise exception 'wrong password'; end if;
  end if;
  if r.status<>'waiting' then raise exception 'room full'; end if;
  sx := free_seat(r.id);
  if sx is null then raise exception 'room full'; end if;
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (r.id,auth.uid(),sx,'joined',now())
    on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r.id;
end $$;
grant execute on function join_room(uuid,text) to authenticated;
