-- patch94: 접속 현황(presence) · 친구 · 친구 메시지(DM) · 차단
--  - 접속 중인 승인 멤버는 서로 보이고(닉네임·상태·곡), 숨김 설정으로 끌 수 있다.
--  - 친구는 서로 수락해야 맺어지고, 메시지는 친구끼리만 보낼 수 있다.
--  - 모든 테이블은 직접 접근을 막고(RLS 정책 없음) RPC 로만 읽고 쓴다.
-- 되돌리려면: drop table dm_reports, presence_prefs, dms, friendships, user_blocks, presence cascade; (함수는 이름이 presence_/friend_/dm_/user_ 로 시작)

-- 한 사람이 PC와 모바일에 동시에 접속할 수 있어서 기기별로 한 줄씩 둔다.
create table if not exists presence (
  profile_id uuid not null references profiles(id) on delete cascade,
  device text not null default 'pc' check (device in ('pc','mobile')),
  last_seen timestamptz not null default now(),
  kind text not null default 'online' check (kind in ('online','drill','room','rank')),
  song_no int, diff text check (diff in ('oni','ura')),
  room_code text,                                 -- 방 id(uuid 문자열)
  primary key (profile_id, device)
);
create table if not exists presence_prefs (
  profile_id uuid primary key references profiles(id) on delete cascade,
  hidden boolean not null default false,       -- 접속 숨김(누구에게도 안 보임)
  hide_song boolean not null default false     -- 곡 이름만 숨김
);
alter table presence_prefs enable row level security;
revoke all on presence_prefs from anon, authenticated;
create table if not exists friendships (
  id bigserial primary key,
  a uuid not null references profiles(id) on delete cascade,   -- 요청한 사람
  b uuid not null references profiles(id) on delete cascade,   -- 받은 사람
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(), accepted_at timestamptz,
  check (a <> b)
);
create unique index if not exists friendships_pair on friendships (least(a, b), greatest(a, b));
create index if not exists friendships_b on friendships (b, status);
create table if not exists user_blocks (
  blocker uuid not null references profiles(id) on delete cascade,
  blocked uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked), check (blocker <> blocked)
);
create table if not exists dms (
  id bigserial primary key,
  from_id uuid not null references profiles(id) on delete cascade,
  to_id uuid not null references profiles(id) on delete cascade,
  kind text not null default 'text' check (kind in ('text','invite')),
  body text not null check (char_length(body) between 1 and 500),
  room_code text,                                 -- 방 id(uuid 문자열)
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists dms_to_unread on dms (to_id, read_at);
create index if not exists dms_pair on dms (least(from_id, to_id), greatest(from_id, to_id), id);
create table if not exists dm_reports (
  id bigserial primary key,
  msg_id bigint, reporter uuid not null, from_id uuid not null,
  body_snapshot text not null, reason text, created_at timestamptz not null default now(), handled boolean not null default false
);
alter table presence enable row level security;
alter table friendships enable row level security;
alter table user_blocks enable row level security;
alter table dms enable row level security;
alter table dm_reports enable row level security;
revoke all on presence, friendships, user_blocks, dms, dm_reports from anon, authenticated;

-- ── 공통 ──────────────────────────────────────────────
create or replace function _me() returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not can_play() then raise exception 'not approved'; end if;
  return auth.uid();
end $$;

create or replace function _blocked(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from user_blocks where (blocker = x and blocked = y) or (blocker = y and blocked = x)) $$;

create or replace function _are_friends(x uuid, y uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from friendships where status = 'accepted' and least(a, b) = least(x, y) and greatest(a, b) = greatest(x, y)) $$;

-- ── 접속 현황 ─────────────────────────────────────────
-- 앱이 켜져 있는 동안 30초마다 호출. 90초 넘게 신호가 없으면 그 기기는 접속 종료로 본다.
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
  select * into r from presence_prefs where profile_id = me;
  return jsonb_build_object('hidden', coalesce(r.hidden, false), 'hide_song', coalesce(r.hide_song, false));
end $$;

create or replace function presence_set(p_hidden boolean, p_hide_song boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  insert into presence_prefs(profile_id, hidden, hide_song) values (me, coalesce(p_hidden, false), coalesce(p_hide_song, false))
  on conflict (profile_id) do update set hidden = coalesce(p_hidden, false), hide_song = coalesce(p_hide_song, false);
end $$;

create or replace function presence_leave(p_device text default 'pc') returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  update presence set last_seen = now() - interval '10 minutes' where profile_id = auth.uid() and device = coalesce(p_device, 'pc');
end $$;

-- 한 사람의 현재 상태를 계산하는 공통 뷰: 접속 중인 기기들 + 가장 "활동적인" 기기의 상태
-- (기록 도전/방/랭크 > 단순 접속, 같으면 더 최근 신호). 기기 목록은 devices(예: ["pc","mobile"]).
create or replace function _presence_of(pid uuid) returns table(devices text[], kind text, song_no int, diff text, room_code text, hidden boolean, hide_song boolean)
language sql stable security definer set search_path = public as $$
  select array_agg(p.device order by p.device), (array_agg(p.kind order by (p.kind <> 'online') desc, p.last_seen desc))[1],
         (array_agg(p.song_no order by (p.kind <> 'online') desc, p.last_seen desc))[1], (array_agg(p.diff order by (p.kind <> 'online') desc, p.last_seen desc))[1],
         (array_agg(p.room_code order by (p.kind <> 'online') desc, p.last_seen desc))[1],
         coalesce((select pp.hidden from presence_prefs pp where pp.profile_id = pid), false), coalesce((select pp.hide_song from presence_prefs pp where pp.profile_id = pid), false)
  from presence p where p.profile_id = pid and p.last_seen > now() - interval '90 seconds' $$;

-- 지금 접속 중인 사람(나 제외, 숨김·차단 제외). friend: none | friend | out(내가 보낸 요청) | in(받은 요청)
create or replace function presence_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me();
begin
  return coalesce((select jsonb_agg(x order by (x->>'friend') = 'friend' desc, (x->>'kind') <> 'online' desc, x->>'name') from (
    select jsonb_build_object(
      'id', pr.id, 'name', pr.display_name, 'avatar', pr.avatar_url, 'deco', pr.avatar_deco, 'kind', s.kind, 'devices', to_jsonb(s.devices),
      'song_no', case when s.hide_song then null else s.song_no end, 'diff', case when s.hide_song then null else s.diff end,
      'room', case when f.status = 'accepted' then s.room_code else null end,
      'friend', case when f.status = 'accepted' then 'friend' when f.status = 'pending' and f.a = me then 'out' when f.status = 'pending' then 'in' else 'none' end,
      'fid', f.id) as x
    from profiles pr
    cross join lateral _presence_of(pr.id) s
    left join friendships f on least(f.a, f.b) = least(me, pr.id) and greatest(f.a, f.b) = greatest(me, pr.id)
    where pr.id <> me and pr.status = 'approved' and not pr.is_dummy and s.devices is not null and not s.hidden
      and pr.id in (select profile_id from presence where last_seen > now() - interval '90 seconds')
      and not exists(select 1 from user_blocks bl where (bl.blocker = me and bl.blocked = pr.id) or (bl.blocker = pr.id and bl.blocked = me))
    limit 300) q), '[]'::jsonb);
end $$;

-- ── 친구 ──────────────────────────────────────────────
create or replace function friend_request(p_to uuid) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); f friendships;
begin
  if p_to is null or p_to = me then raise exception 'bad target'; end if;
  if not exists(select 1 from profiles where id = p_to and status = 'approved' and not is_dummy) then raise exception 'no such member'; end if;
  if _blocked(me, p_to) then raise exception 'blocked'; end if;
  select * into f from friendships where least(a, b) = least(me, p_to) and greatest(a, b) = greatest(me, p_to);
  if found then
    if f.status = 'accepted' then return 'friend'; end if;
    if f.a = me then return 'pending'; end if;
    -- 상대가 먼저 보낸 요청이 있으면 바로 수락
    if (select count(*) from friendships where status = 'accepted' and (a = me or b = me)) >= 100 then raise exception 'friend limit'; end if;
    update friendships set status = 'accepted', accepted_at = now() where id = f.id;
    return 'friend';
  end if;
  if (select count(*) from friendships where status = 'accepted' and (a = me or b = me)) >= 100 then raise exception 'friend limit'; end if;
  if (select count(*) from friendships where a = me and status = 'pending') >= 50 then raise exception 'too many pending'; end if;
  if (select count(*) from friendships where a = me and created_at > now() - interval '1 hour') >= 20 then raise exception 'slow down'; end if;
  insert into friendships(a, b) values (me, p_to);
  return 'pending';
end $$;

create or replace function friend_respond(p_id bigint, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); f friendships;
begin
  select * into f from friendships where id = p_id and b = me and status = 'pending';
  if not found then raise exception 'no request'; end if;
  if p_accept then
    if (select count(*) from friendships where status = 'accepted' and (a = me or b = me)) >= 100
       or (select count(*) from friendships where status = 'accepted' and (a = f.a or b = f.a)) >= 100 then raise exception 'friend limit'; end if;
    update friendships set status = 'accepted', accepted_at = now() where id = p_id;
  else
    delete from friendships where id = p_id;
  end if;
end $$;

create or replace function friend_remove(p_other uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  delete from friendships where least(a, b) = least(me, p_other) and greatest(a, b) = greatest(me, p_other);
end $$;

-- 내 친구 전체(오프라인 포함) + 안 읽은 메시지 수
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
      'unread', (select count(*) from dms d where d.from_id = o.id and d.to_id = me and d.read_at is null)) as x
    from friendships f
    join profiles o on o.id = case when f.a = me then f.b else f.a end and o.status = 'approved'
    cross join lateral _presence_of(o.id) s
    where f.status = 'accepted' and (f.a = me or f.b = me)
      and not exists(select 1 from user_blocks bl where (bl.blocker = me and bl.blocked = o.id) or (bl.blocker = o.id and bl.blocked = me))) q), '[]'::jsonb);
end $$;

create or replace function friend_requests() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('fid', f.id, 'id', o.id, 'name', o.display_name, 'avatar', o.avatar_url, 'deco', o.avatar_deco, 'at', f.created_at) order by f.created_at desc)
    from friendships f join profiles o on o.id = f.a and o.status = 'approved' and not o.is_dummy
    where f.b = me and f.status = 'pending' and not _blocked(me, o.id)), '[]'::jsonb);
end $$;

create or replace function friend_search(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me(); q text := trim(coalesce(p_q, ''));
begin
  if char_length(q) < 2 then return '[]'::jsonb; end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((select jsonb_agg(x) from (
    select jsonb_build_object('id', o.id, 'name', o.display_name, 'avatar', o.avatar_url, 'deco', o.avatar_deco,
      'friend', case when f.status = 'accepted' then 'friend' when f.status = 'pending' and f.a = me then 'out' when f.status = 'pending' then 'in' else 'none' end, 'fid', f.id) as x
    from profiles o
    left join friendships f on least(f.a, f.b) = least(me, o.id) and greatest(f.a, f.b) = greatest(me, o.id)
    where o.id <> me and o.status = 'approved' and not o.is_dummy and o.display_name ilike '%' || q || '%' escape '\'
      and not _blocked(me, o.id)
    order by (o.display_name ilike q || '%' escape '\') desc, o.display_name limit 10) s), '[]'::jsonb);
end $$;

-- ── 메시지 (친구끼리만) ───────────────────────────────
create or replace function dm_send(p_to uuid, p_body text, p_kind text default 'text', p_room text default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); b text := trim(coalesce(p_body, '')); id bigint;
begin
  if p_kind not in ('text','invite') then p_kind := 'text'; end if;
  if char_length(b) < 1 or char_length(b) > 500 then raise exception 'bad message'; end if;
  if not _are_friends(me, p_to) or _blocked(me, p_to) then raise exception 'not friends'; end if;
  if (select count(*) from dms where from_id = me and created_at > now() - interval '1 minute') >= 15 then raise exception 'slow down'; end if;
  if p_kind = 'invite' then
    p_room := nullif(left(coalesce(p_room, ''), 40), '');
    if (select count(*) from dms where from_id = me and to_id = p_to and kind = 'invite' and created_at > now() - interval '5 minutes') >= 2 then raise exception 'slow down'; end if;
  else p_room := null; end if;
  insert into dms(from_id, to_id, kind, body, room_code) values (me, p_to, p_kind, b, p_room) returning dms.id into id;
  return id;
end $$;

-- 대화 내용: p_after 이후 새 메시지만 (처음엔 0). 열면서 상대가 보낸 것은 읽음 처리한다.
create or replace function dm_thread(p_with uuid, p_after bigint default 0, p_limit int default 60) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); res jsonb;
begin
  if not _are_friends(me, p_with) then return '[]'::jsonb; end if;
  update dms set read_at = now() where from_id = p_with and to_id = me and read_at is null;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'mine', m.from_id = me, 'kind', m.kind, 'body', m.body, 'room', m.room_code, 'at', m.created_at) order by m.id), '[]'::jsonb) into res
  from (select * from dms where id > coalesce(p_after, 0) and ((from_id = me and to_id = p_with) or (from_id = p_with and to_id = me))
        order by id desc limit least(greatest(coalesce(p_limit, 60), 1), 100)) m;
  return res;
end $$;

create or replace function dm_inbox() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me();
begin
  return coalesce((select jsonb_agg(x order by (x->>'at') desc) from (
    select distinct on (o.id) jsonb_build_object('id', o.id, 'name', o.display_name, 'avatar', o.avatar_url, 'deco', o.avatar_deco,
      'last', left(d.body, 60), 'mine', d.from_id = me, 'at', d.created_at,
      'unread', (select count(*) from dms u where u.from_id = o.id and u.to_id = me and u.read_at is null)) as x
    from dms d join profiles o on o.id = case when d.from_id = me then d.to_id else d.from_id end and o.status = 'approved'
    where (d.from_id = me or d.to_id = me) and _are_friends(me, o.id) and not _blocked(me, o.id)
    order by o.id, d.id desc) s), '[]'::jsonb);
end $$;

-- 안 읽은 메시지 총수 + 가장 최근 안 읽은 메시지(알림 토스트용). 친구 요청 수도 함께.
create or replace function dm_unread() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me(); n int; l record; rq int;
begin
  select count(*) into n from dms d where d.to_id = me and d.read_at is null and _are_friends(me, d.from_id) and not _blocked(me, d.from_id);
  select d.id, d.from_id, o.display_name as name, left(d.body, 60) as body into l from dms d join profiles o on o.id = d.from_id
    where d.to_id = me and d.read_at is null and _are_friends(me, d.from_id) and not _blocked(me, d.from_id) order by d.id desc limit 1;
  select count(*) into rq from friendships f where f.b = me and f.status = 'pending' and not _blocked(me, f.a);
  return jsonb_build_object('n', n, 'requests', rq, 'last_id', l.id, 'last_from', l.from_id, 'last_name', l.name, 'last_body', l.body);
end $$;

create or replace function dm_report(p_msg bigint, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me(); m dms;
begin
  select * into m from dms where id = p_msg and to_id = me;
  if not found then raise exception 'no message'; end if;
  insert into dm_reports(msg_id, reporter, from_id, body_snapshot, reason) values (m.id, me, m.from_id, m.body, left(coalesce(p_reason, ''), 300));
end $$;

-- ── 차단 ──────────────────────────────────────────────
create or replace function user_block(p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin
  if p_target is null or p_target = me then raise exception 'bad target'; end if;
  insert into user_blocks(blocker, blocked) values (me, p_target) on conflict do nothing;
  delete from friendships where least(a, b) = least(me, p_target) and greatest(a, b) = greatest(me, p_target);
end $$;
create or replace function user_unblock(p_target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := _me();
begin delete from user_blocks where blocker = me and blocked = p_target; end $$;
create or replace function user_blocks_list() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := _me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.display_name) order by o.display_name)
    from user_blocks b join profiles o on o.id = b.blocked where b.blocker = me), '[]'::jsonb);
end $$;

-- 실행 권한: 로그인한 사용자만
revoke all on function presence_ping(text,int,text,text,text), presence_set(boolean,boolean), presence_leave(text), presence_list(), _presence_of(uuid),
  friend_request(uuid), friend_respond(bigint,boolean), friend_remove(uuid), friend_list(), friend_requests(), friend_search(text),
  dm_send(uuid,text,text,text), dm_thread(uuid,bigint,int), dm_inbox(), dm_unread(), dm_report(bigint,text),
  user_block(uuid), user_unblock(uuid), user_blocks_list(), _me(), _blocked(uuid,uuid), _are_friends(uuid,uuid) from public, anon;
grant execute on function presence_ping(text,int,text,text,text), presence_set(boolean,boolean), presence_leave(text), presence_list(),
  friend_request(uuid), friend_respond(bigint,boolean), friend_remove(uuid), friend_list(), friend_requests(), friend_search(text),
  dm_send(uuid,text,text,text), dm_thread(uuid,bigint,int), dm_inbox(), dm_unread(), dm_report(bigint,text),
  user_block(uuid), user_unblock(uuid), user_blocks_list() to authenticated;
