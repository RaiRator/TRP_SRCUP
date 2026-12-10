-- patch44: 일반 모드에서 곡이 진행 중일 때도 방장이 다음 곡을 미리 골라 둘 수 있게. patch43 이후 실행.
-- 미리 고른 곡(deadline_at 이 비어 있는 행)이 있어도 라운드 진행이 막히지 않도록 '마지막 라운드'는 deadline_at 이 있는 행만 본다.
create or replace function set_song(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs; lastr room_songs; nxt int; pre room_songs; over boolean := true;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.mode<>'free' then raise exception 'host only'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff not in ('oni','ura') or (p_diff='ura' and s.ura is null) or (p_diff='oni' and s.oni is null) then raise exception 'bad difficulty'; end if;
  select * into pre from room_songs where room_id=p_room and deadline_at is null limit 1;
  if rm.status='playing' then
    select * into lastr from room_songs where room_id=p_room and deadline_at is not null order by ord desc limit 1;
    if lastr.ord is not null and now() <= lastr.deadline_at and exists(
      select 1 from room_players p where p.room_id=p_room and p.status in ('joined','ready')
        and not exists(select 1 from submissions x where x.room_id=p_room and x.ord=lastr.ord and x.profile_id=p.profile_id)) then
      over := false;      -- 아직 진행 중: 상태는 그대로 두고 다음 곡만 예약
    end if;
    if over then update rooms set status='waiting' where id=p_room; end if;
  elsif rm.status<>'waiting' then raise exception 'not now';
  end if;
  if pre.ord is not null then
    update room_songs set song_no=p_song, difficulty=p_diff, picked_by=auth.uid(), revealed_at=now() where room_id=p_room and ord=pre.ord;
  else
    select coalesce(max(ord),0)+1 into nxt from room_songs where room_id=p_room;
    if nxt>30 then raise exception 'too many rounds'; end if;
    insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at) values (p_room,nxt,p_song,p_diff,auth.uid(),now(),null);
  end if;
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('song_no',p_song));
end $$;
grant execute on function set_song(uuid,int,text) to authenticated;

create or replace function round_advance(p_room uuid) returns boolean
language plpgsql security definer as $$
declare rm rooms; lastr room_songs;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.status<>'playing' or rm.mode not in ('free','queue') then return false; end if;
  select * into lastr from room_songs where room_id=p_room and deadline_at is not null order by ord desc limit 1;
  if lastr.ord is null then return false; end if;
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
