-- patch38: 1시간 동안 아무 조작이 없는 방은 자동으로 폭파됩니다. patch37 이후 실행.
-- "조작" = 방 기록(events: 입장·준비·곡 선택·제출 등), 채팅, 점수 제출. 접속만 해 두는 것은 조작이 아닙니다.
-- 보관된 지난 경기 기록(closed=true)과 끝난 경기(done)는 건드리지 않습니다.

-- 준비 변경도 조작으로 남도록 기록
create or replace function set_ready(p_room uuid, p_ready boolean) returns void
language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'waiting' then raise exception 'not now'; end if;
  if rm.host_id=auth.uid() then return; end if;
  update room_players set status = case when p_ready then 'ready' else 'joined' end
   where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready');
  if not found then raise exception 'not a player'; end if;
  insert into events(room_id,type,actor) values (p_room,'ready_changed',auth.uid());
end $$;
grant execute on function set_ready(uuid,boolean) to authenticated;

create or replace function reap_idle_rooms() returns int
language plpgsql security definer as $$
declare r record; n int := 0; act timestamptz;
begin
  for r in select * from rooms where closed is not true and status in ('waiting','picking','playing') loop
    act := greatest(r.created_at,
      coalesce((select max(created_at) from events where room_id=r.id), r.created_at),
      coalesce((select max(uploaded_at) from submissions where room_id=r.id), r.created_at),
      coalesce((select max(created_at) from messages where room_id=r.id), r.created_at));
    if act < now() - interval '1 hour' then
      if r.status='waiting' and not exists(select 1 from submissions where room_id=r.id) then
        delete from rooms where id=r.id;
      else
        update rooms set status='void' where id=r.id;
        insert into events(room_id,type) values (r.id,'idle_closed');
      end if;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
revoke execute on function reap_idle_rooms() from public, anon, authenticated;

-- 로비를 여는 사람이 있으면 그때, 아무도 없어도 10분마다 정리
create or replace function cleanup_rooms() returns void language plpgsql security definer as $$
begin
  update room_players p set status='left'
    from rooms r where p.room_id=r.id and r.status='waiting' and p.status in ('joined','ready','spectator')
      and p.last_seen < now()-interval '5 minutes';
  update rooms r set host_id=(
      select p.profile_id from room_players p where p.room_id=r.id and p.status in ('joined','ready','spectator')
      order by (p.status='spectator'), p.seat limit 1)
  where r.status='waiting'
    and not exists (select 1 from room_players h where h.room_id=r.id and h.profile_id=r.host_id and h.status in ('joined','ready','spectator'))
    and exists (select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready','spectator'));
  delete from rooms r where r.status='waiting'
    and not exists (select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready','spectator'));
  update rooms r set status='void' where r.status in ('picking','playing') and not exists (
    select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready') and p.last_seen > now()-interval '10 minutes')
    and not exists (select 1 from room_players p where p.room_id=r.id and p.profile_id=r.host_id and p.status='spectator' and p.last_seen > now()-interval '10 minutes');
  perform reap_idle_rooms();
end $$;
grant execute on function cleanup_rooms() to authenticated;

select cron.schedule('reap-idle-rooms', '*/10 * * * *', $$ select reap_idle_rooms() $$);
