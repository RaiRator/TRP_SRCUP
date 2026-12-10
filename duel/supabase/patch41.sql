-- patch41: 방장 강제 시작(미준비 인원 10초 경고 후 관전 전환). patch40 이후 실행.
alter table rooms add column if not exists force_at timestamptz;

-- start_play 에 p_force 추가 (기존 1인자 버전은 지우고 하나로 통합)
drop function if exists start_play(uuid);
create or replace function start_play(p_room uuid, p_force boolean default false) returns void
language plpgsql security definer as $$
declare rm rooms; lim int; cur room_songs; q room_queue; nxt int; pr record;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if p_force then
    if rm.force_at is null or now() < rm.force_at - interval '1 second' then raise exception 'too early'; end if;
    for pr in select profile_id from room_players where room_id=p_room and status='joined' and profile_id<>rm.host_id loop
      update room_players set status='spectator' where room_id=p_room and profile_id=pr.profile_id;
      insert into events(room_id,type,actor) values (p_room,'forced_spectate',pr.profile_id);
    end loop;
  end if;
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
  update rooms set status='playing', force_at=null where id=p_room;
  insert into events(room_id,type,actor) values (p_room,'game_started',auth.uid());
end $$;
grant execute on function start_play(uuid,boolean) to authenticated;

-- 강제 시작 예약(10초 뒤). 미준비 인원이 없으면 일반 시작을 쓰도록 거절
create or replace function force_start_begin(p_room uuid) returns timestamptz
language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if (select count(*) from room_players where room_id=p_room and status='ready')<1 then raise exception 'need 2 players'; end if;
  if not exists(select 1 from room_players where room_id=p_room and status='joined' and profile_id<>rm.host_id) then raise exception 'all ready'; end if;
  update rooms set force_at=now()+interval '10 seconds' where id=p_room;
  insert into events(room_id,type,actor) values (p_room,'force_pending',auth.uid());
  return now()+interval '10 seconds';
end $$;
grant execute on function force_start_begin(uuid) to authenticated;

create or replace function force_start_cancel(p_room uuid) returns void
language plpgsql security definer as $$
begin
  update rooms set force_at=null where id=p_room and host_id=auth.uid() and status='waiting';
  insert into events(room_id,type,actor) values (p_room,'force_cancel',auth.uid());
end $$;
grant execute on function force_start_cancel(uuid) to authenticated;
