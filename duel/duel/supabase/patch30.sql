-- patch30: 자리 이동/교환. patch29 이후 실행.

-- ② 자리 이동/교환 ---------------------------------------------------------
-- 참가자는 본인만 빈 자리로 옮길 수 있다 (대기 중에만). 방장도 다른 사람을 옮길 수 없다
create or replace function seat_move(p_room uuid, p_profile uuid, p_seat int) returns void
language plpgsql security definer as $$
declare rm rooms; cur int;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'waiting' then raise exception 'not now'; end if;
  if p_seat not between 1 and 16 then raise exception 'bad seat'; end if;
  if p_profile is distinct from auth.uid() then raise exception 'self only'; end if;
  select seat into cur from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready');
  if cur is null then raise exception 'not a player'; end if;
  if cur = p_seat then return; end if;
  if exists(select 1 from room_players where room_id=p_room and seat=p_seat and status in ('joined','ready')) then raise exception 'seat occupied'; end if;
  if coalesce(rm.config->'closed','[]'::jsonb) @> to_jsonb(p_seat) then raise exception 'seat closed'; end if;
  update room_players set seat=p_seat where room_id=p_room and profile_id=auth.uid();
  insert into events(room_id,type,actor) values (p_room,'seat_moved',auth.uid());
end $$;
grant execute on function seat_move(uuid,uuid,int) to authenticated;
