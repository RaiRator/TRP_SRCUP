-- patch93: 허브 통계에 누적 지표(등록된 곡 수, 누적 기록 수) 추가
-- 기존 키(members, rooms, players, today)는 그대로 두고 songs, records 만 늘린다. (patch89 를 대체)
create or replace function hub_stats() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'members', (select count(*) from profiles where status = 'approved' and not is_dummy),
    'rooms',   (select count(*) from rooms where status in ('waiting', 'picking', 'playing')),
    'players', (select count(*) from room_players rp join rooms r on r.id = rp.room_id
                 where r.status in ('waiting', 'picking', 'playing') and rp.status in ('joined', 'ready', 'spectator')),
    'today',   (select count(*) from drills where status = 'done' and success and submitted_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
             + (select count(*) from rank_matches where status = 'done' and not practice and coalesce(ended_at, created_at) >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul')
             + (select count(*) from submissions where uploaded_at >= date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul'),
    'songs',   (select count(*) from songs),
    'records', (select count(*) from drills where status = 'done' and success)
             + (select count(*) from rank_matches where status = 'done' and not practice)
             + (select count(*) from submissions)
  ) $$;
grant execute on function hub_stats() to anon, authenticated;
