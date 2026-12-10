-- patch43: 방장이 나가도 더미봇이 방장이 되지 않게 + 운영자 방 강제 정리. patch42 이후 실행.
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
    -- 더미봇은 방장 후보에서 제외
    select rp.profile_id into nxt from room_players rp join profiles pr on pr.id=rp.profile_id
      where rp.room_id=p_room and rp.status in ('joined','ready') and rp.profile_id<>auth.uid() and not coalesce(pr.is_dummy,false)
      order by (rp.seat > coalesce(ms,0)) desc, rp.seat limit 1;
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
  -- 사람이 아무도 안 남았으면(더미만 남음 포함) 대기실은 삭제
  if rm.status='waiting' and not exists (select 1 from room_players rp join profiles pr on pr.id=rp.profile_id
        where rp.room_id=p_room and rp.status in ('joined','ready') and not coalesce(pr.is_dummy,false)) then
    delete from rooms where id=p_room;
  end if;
end $$;
grant execute on function leave_room(uuid) to authenticated;

-- 운영자 전용: 막힌 방 강제 정리(삭제)
create or replace function admin_force_close(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists(select 1 from profiles where id=auth.uid() and role='admin') then raise exception 'admin only'; end if;
  delete from rooms where id=p_room;
end $$;
grant execute on function admin_force_close(uuid) to authenticated;

-- 이미 더미가 방장이 되어 막힌 방 즉시 정리 (한 번만 실행)
delete from rooms where host_id in (select id from profiles where is_dummy);
