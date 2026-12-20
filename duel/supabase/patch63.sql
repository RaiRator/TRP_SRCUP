-- patch63: 방송 송출용 오버레이 (OBS 브라우저 소스). 로그인 없이 "오버레이 키"로만 읽는다. Run AFTER patch62.sql.
-- 키는 운영진만 발급/재발급. 결과 사진·미공개 점수는 내보내지 않는다. (방 채팅 최근 30개는 방송용으로 포함)
create or replace function admin_overlay_key(p_rotate boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare okey text;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select v->>'k' into okey from site_settings where k = 'overlay';
  if okey is null or p_rotate then
    okey := replace(gen_random_uuid()::text, '-', '');
    insert into site_settings(k, v) values ('overlay', jsonb_build_object('k', okey)) on conflict (k) do update set v = excluded.v;
  end if;
  return okey;
end $$;

create or replace function overlay_state(p_key text, p_room uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare vk text; rm rooms; res jsonb; n_active int;
begin
  select v->>'k' into vk from site_settings where k = 'overlay';
  if vk is null or p_key is null or p_key <> vk then raise exception 'bad key'; end if;
  if p_room is not null then select * into rm from rooms where id = p_room;
  else select * into rm from rooms where status in ('playing', 'waiting', 'done') order by (status = 'playing') desc, created_at desc limit 1; end if;
  if rm.id is null then return jsonb_build_object('room', null, 'now', now()); end if;
  select count(*) into n_active from room_players where room_id = rm.id and status in ('joined', 'ready');
  select jsonb_build_object(
    'now', now(),
    'room', jsonb_build_object('id', rm.id, 'name', rm.name, 'status', rm.status, 'win', rm.config->>'win', 'song_count', coalesce((rm.config->>'song_count')::int, 2)),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id', p.profile_id, 'name', pr.display_name, 'avatar', pr.avatar_url, 'dummy', coalesce(pr.is_dummy, false), 'ready', p.status = 'ready') order by p.seat)
                          from room_players p join profiles pr on pr.id = p.profile_id where p.room_id = rm.id and p.status in ('joined', 'ready')), '[]'::jsonb),
    'msgs', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'body', m.body) order by m.id)
                        from (select g.id, g.body, pr.display_name as name from messages g join profiles pr on pr.id = g.profile_id where g.room_id = rm.id order by g.id desc limit 30) m), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object(
          'ord', s.ord, 'song_no', s.song_no, 'diff', s.difficulty, 'deadline', s.deadline_at,
          'title', so.title, 'title_ko', so.title_ko, 'level', case when s.difficulty = 'ura' then so.ura else so.oni end,
          'revealed', rv.r,
          'subs', (select coalesce(jsonb_agg(
                     case when rv.r then jsonb_build_object('pid', x.profile_id, 'score', x.score, 'ok', x.ok, 'ng', x.ng, 'ff', coalesce(x.forfeit, false))
                          else jsonb_build_object('pid', x.profile_id, 'done', true) end), '[]'::jsonb)
                   from submissions x where x.room_id = rm.id and x.ord = s.ord)
        ) order by s.ord)
        from room_songs s left join songs so on so.song_no = s.song_no
        cross join lateral (select (s.deadline_at is not null and s.deadline_at <= now())
              or (n_active > 0 and (select count(*) from submissions y join room_players q on q.room_id = y.room_id and q.profile_id = y.profile_id and q.status in ('joined', 'ready')
                                    where y.room_id = rm.id and y.ord = s.ord) >= n_active) as r) rv
        where s.room_id = rm.id), '[]'::jsonb)) into res;
  return res;
end $$;
grant execute on function admin_overlay_key(boolean) to authenticated;
grant execute on function overlay_state(text, uuid) to anon, authenticated;
