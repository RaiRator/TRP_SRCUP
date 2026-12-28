-- patch95: 친구 페이지용 — 마지막 접속 시각, 친구 목록에 점수·랭크 레이팅, 친구 순위표
-- patch94 이후에 실행. 여러 번 실행해도 안전합니다.
alter table presence_prefs add column if not exists last_active timestamptz;

-- presence_ping: 신호를 받을 때마다 "마지막 접속" 도 같이 기록 (기기가 꺼져도 남는다)
create or replace function presence_ping(p_kind text default 'online', p_song int default null, p_diff text default null, p_room text default null, p_device text default 'pc') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); r presence_prefs;
begin
  if p_kind not in ('online','drill','room','rank') then p_kind := 'online'; end if;
  if p_device not in ('pc','mobile') then p_device := 'pc'; end if;
  if p_diff is not null and p_diff not in ('oni','ura') then p_diff := null; end if;
  p_room := nullif(left(coalesce(p_room, ''), 40), '');
  insert into presence(profile_id, device, last_seen, kind, song_no, diff, room_code)
  values (me, p_device, now(), p_kind, case when p_kind = 'online' then null else p_song end, case when p_kind = 'online' then null else p_diff end, case when p_kind = 'room' then p_room else null end)
  on conflict (profile_id, device) do update set last_seen = now(), kind = excluded.kind, song_no = excluded.song_no, diff = excluded.diff, room_code = excluded.room_code;
  insert into presence_prefs(profile_id, last_active) values (me, now())
  on conflict (profile_id) do update set last_active = now()
  returning * into r;
  return jsonb_build_object('hidden', r.hidden, 'hide_song', r.hide_song);
end $$;

-- friend_list: + last(마지막 접속, 숨김이면 null) + total(체급 점수) + rating(랭크 레이팅, 배치 전이면 null)
create or replace function friend_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me();
begin
  return coalesce((select jsonb_agg(x order by (x->>'online')::boolean desc, (x->>'kind') <> 'online' desc, x->>'name') from (
    select jsonb_build_object(
      'id', o.id, 'name', o.display_name, 'avatar', o.avatar_url, 'deco', o.avatar_deco,
      'online', (s.devices is not null and not s.hidden), 'devices', case when s.hidden then '[]'::jsonb else to_jsonb(s.devices) end,
      'kind', case when s.devices is not null and not s.hidden then s.kind else 'offline' end,
      'song_no', case when s.hide_song or s.hidden then null else s.song_no end,
      'diff', case when s.hide_song or s.hidden then null else s.diff end,
      'room', case when s.hidden then null else s.room_code end,
      'last', case when s.hidden then null else (select pp.last_active from presence_prefs pp where pp.profile_id = o.id) end,
      'since', f.accepted_at,
      'total', (select round(sbd.total, 0) from stat_board sbd where sbd.profile_id = o.id),
      'rating', case when o.rank_games >= 5 then o.rating else null end,
      'unread', (select count(*) from dms d where d.from_id = o.id and d.to_id = me and d.read_at is null)) as x
    from friendships f
    join profiles o on o.id = case when f.a = me then f.b else f.a end and o.status = 'approved'
    cross join lateral _presence_of(o.id) s
    where f.status = 'accepted' and (f.a = me or f.b = me)
      and not exists(select 1 from user_blocks bl where (bl.blocker = me and bl.blocked = o.id) or (bl.blocker = o.id and bl.blocked = me))) q), '[]'::jsonb);
end $$;

-- 친구 순위표: 순위 화면의 "친구" 탭. 순위 번호는 전체 순위 그대로, 친구 + 나만 보여 준다.
-- p_axis: total|proc|stam|tech|rank
create or replace function friend_board(p_axis text default 'total') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); d date := (now() at time zone 'Asia/Seoul')::date; pd date; r jsonb; myr int; n int; fids uuid[];
begin
  if p_axis not in ('total','proc','stam','tech','rank') then raise exception 'bad axis'; end if;
  select coalesce(array_agg(case when f.a = me then f.b else f.a end), '{}') || me into fids from friendships f
    where f.status = 'accepted' and (f.a = me or f.b = me) and not _blocked(me, case when f.a = me then f.b else f.a end);
  if p_axis = 'rank' then
    perform _rank_snap();
    select max(snap_date) into pd from rank_board_snap where snap_date < d;
    with t as (select *, row_number() over (order by rating desc, rank_games desc, id) rk from profiles
               where rank_games >= 5 and not is_dummy and status = 'approved')
    select coalesce(jsonb_agg(jsonb_build_object('rank', t.rk, 'id', t.id, 'name', t.display_name, 'rating', t.rating, 'games', t.rank_games,
        'avatar_url', t.avatar_url, 'avatar_deco', t.avatar_deco, 'show_deco', t.show_deco, 'frame_id', t.frame_id,
        'chg', case when s.profile_id is null then null else s.r - t.rk end) order by t.rk), '[]'::jsonb) into r
    from t left join rank_board_snap s on s.profile_id = t.id and s.snap_date = pd
    where t.id = any(fids);
    select rk into myr from (select id, row_number() over (order by rating desc, rank_games desc, id) rk from profiles
          where rank_games >= 5 and not is_dummy and status = 'approved') t where id = me;
  else
    perform _board_refresh(); perform _board_snap();
    select max(snap_date) into pd from stat_board_snap where snap_date < d;
    execute format($q$
      with b as (select sb.*, row_number() over (order by sb.%1$I desc, sb.profile_id) rk from stat_board sb)
      select coalesce(jsonb_agg(jsonb_build_object('rank', b.rk, 'id', p.id, 'name', p.display_name, 'avatar_url', p.avatar_url, 'avatar_deco', p.avatar_deco,
          'show_deco', p.show_deco, 'frame_id', p.frame_id, 'score', round(b.%1$I, 0), 'label', b.l_%1$s,
          'total', round(b.total, 0), 'proc', round(b.proc, 0), 'stam', round(b.stam, 0), 'tech', round(b.tech, 0),
          'l_proc', b.l_proc, 'l_stam', b.l_stam, 'l_tech', b.l_tech, 'acc', b.acc, 'songs', b.songs,
          'chg', case when s.profile_id is null then null else s.r_%1$s - b.rk end) order by b.rk), '[]'::jsonb)
      from b join profiles p on p.id = b.profile_id
      left join stat_board_snap s on s.profile_id = b.profile_id and s.snap_date = %2$L
      where b.profile_id = any(%3$L::uuid[])$q$, p_axis, pd, fids) into r;
    execute format('select rk from (select profile_id, row_number() over (order by %1$I desc, profile_id) rk from stat_board) t where profile_id = auth.uid()', p_axis) into myr;
  end if;
  n := jsonb_array_length(r);
  return jsonb_build_object('total', n, 'page', 1, 'size', greatest(n, 10), 'rows', r, 'me', myr, 'has_prev', pd is not null);
end $$;

revoke all on function friend_board(text), presence_ping(text,int,text,text,text), friend_list() from public, anon;
grant execute on function friend_board(text), presence_ping(text,int,text,text,text), friend_list() to authenticated;
