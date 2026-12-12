-- 플레이 중(제출 마감 후 30분까지)에는 접속 신호가 없어도 방을 정리하지 않음
create or replace function reap_idle_rooms() returns int
language plpgsql security definer as $$
declare r record; n int := 0; act timestamptz;
begin
  for r in select * from rooms where closed is not true and status in ('waiting','picking','playing') loop
    act := greatest(r.created_at,
      coalesce((select max(created_at) from events where room_id=r.id), r.created_at),
      coalesce((select max(uploaded_at) from submissions where room_id=r.id), r.created_at),
      coalesce((select max(created_at) from messages where room_id=r.id), r.created_at));
    if act < now() - interval '1 hour' and not (exists(select 1 from room_songs s where s.room_id=r.id and s.deadline_at is not null and s.deadline_at > now()-interval '30 minutes') or (r.status='picking' and r.pick_deadline_at > now()-interval '30 minutes')) then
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
  update rooms r set status='void' where r.status in ('picking','playing') and not (exists(select 1 from room_songs s where s.room_id=r.id and s.deadline_at is not null and s.deadline_at > now()-interval '30 minutes') or (r.status='picking' and r.pick_deadline_at > now()-interval '30 minutes')) and not exists (
    select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready') and p.last_seen > now()-interval '10 minutes')
    and not exists (select 1 from room_players p where p.room_id=r.id and p.profile_id=r.host_id and p.status='spectator' and p.last_seen > now()-interval '10 minutes');
  perform reap_idle_rooms();
end $$;
grant execute on function cleanup_rooms() to authenticated;

