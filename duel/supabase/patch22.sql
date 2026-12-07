-- patch22: 방장이 미리 정해진 곡(랜덤 추첨/일반 모드 선택)을 취소하고 곡 정하기 전 상태(대기실)로 돌아가기. patch21 이후 실행.
create or replace function cancel_draw(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'not waiting'; end if;
  delete from room_songs where room_id=p_room and deadline_at is null;
  delete from reroll_votes where room_id=p_room;
  insert into events(room_id,type,actor) values (p_room,'settings_changed',auth.uid());
end $$;
grant execute on function cancel_draw(uuid) to authenticated;

-- 나간 사람을 진행 기록에 '나감'으로 남김 (patch20 의 leave_room 과 같고 기록만 추가)
create or replace function leave_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms; ms int; nxt uuid;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null then return; end if;
  select seat into ms from room_players where room_id=p_room and profile_id=auth.uid();
  if exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready')) then
    insert into events(room_id,type,actor) values (p_room,'left',auth.uid());
  end if;
  if rm.host_id = auth.uid() then
    select profile_id into nxt from room_players
      where room_id=p_room and status in ('joined','ready') and profile_id<>auth.uid()
      order by (seat > coalesce(ms,0)) desc, seat limit 1;
    update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
    if nxt is not null then
      update rooms set host_id=nxt where id=p_room;
      insert into events(room_id,type,actor,payload) values (p_room,'host_transferred',auth.uid(),jsonb_build_object('to',nxt,'auto',true));
      return;
    end if;
    if rm.status in ('waiting','picking') then delete from rooms where id=p_room;
    elsif rm.status='playing' then update rooms set status='void', closed=true where id=p_room;
    else update rooms set closed=true where id=p_room; end if;
    return;
  end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='waiting' and not exists (select 1 from room_players where room_id=p_room and status in ('joined','ready')) then
    delete from rooms where id=p_room;
  end if;
end $$;
grant execute on function leave_room(uuid) to authenticated;
