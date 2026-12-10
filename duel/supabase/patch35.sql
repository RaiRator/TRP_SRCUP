-- patch35: 일반/대기열 모드는 한 곡이 끝나면(전원 제출 또는 시간 종료) 자동으로 대기실 상태로 돌아갑니다. patch34 이후 실행.
create or replace function round_advance(p_room uuid) returns boolean
language plpgsql security definer as $$
declare rm rooms; lastr room_songs;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.status<>'playing' or rm.mode not in ('free','queue') then return false; end if;
  select * into lastr from room_songs where room_id=p_room order by ord desc limit 1;
  if lastr.ord is null or lastr.deadline_at is null then return false; end if;
  if now() <= lastr.deadline_at and exists(
    select 1 from room_players p where p.room_id=p_room and p.status in ('joined','ready')
      and not exists(select 1 from submissions x where x.room_id=p_room and x.ord=lastr.ord and x.profile_id=p.profile_id)) then
    return false;
  end if;
  update room_players set status='joined' where room_id=p_room and status='ready';
  update rooms set status='waiting' where id=p_room;
  insert into events(room_id,type,payload) values (p_room,'round_over',jsonb_build_object('ord',lastr.ord));
  return true;
end $$;
grant execute on function round_advance(uuid) to authenticated;

-- 마지막 사람이 제출하는 순간 바로 대기실로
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
  elsif rm.status='playing' and rm.mode in ('free','queue') then
    perform round_advance(p_room);
  end if;
end $$;
grant execute on function submit_result(uuid,int,text,int,int,int,int) to authenticated;
