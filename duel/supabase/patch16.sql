-- 방장이 나가면 방 폭파: 대기/선곡 중이면 방 삭제, 진행 중이면 무효 처리(기록 보존).
create or replace function leave_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null then return; end if;
  if rm.host_id = auth.uid() and rm.status in ('waiting','picking') then
    delete from rooms where id=p_room;            -- 하위 데이터는 cascade
    return;
  end if;
  if rm.host_id = auth.uid() and rm.status = 'playing' then
    update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
    update rooms set status='void' where id=p_room;
    insert into events(room_id,type,actor) values (p_room,'host_left',auth.uid());
    return;
  end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='waiting' and not exists (select 1 from room_players where room_id=p_room and status in ('joined','ready')) then
    delete from rooms where id=p_room;
  end if;
end $$;
grant execute on function leave_room(uuid) to authenticated;
