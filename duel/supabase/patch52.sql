-- patch52: 랭크 매치 (주간 곡 단판, 가린 제출, 상호 확인, 분쟁, Elo, 자동 매칭). Run AFTER patch51.sql.
-- 모든 랭크 테이블은 직접 접근 불가, RPC로만 접근한다.

alter table profiles add column if not exists rating int not null default 1500;
alter table profiles add column if not exists rank_games int not null default 0;
alter table profiles add column if not exists rank_banned_until timestamptz;

-- 제재 종류에 rank_ban 추가
do $$ declare c text; begin
  for c in select conname from pg_constraint where conrelid='sanctions'::regclass and contype='c' and pg_get_constraintdef(oid) like '%kind%' loop
    execute format('alter table sanctions drop constraint %I', c);
  end loop;
end $$;
alter table sanctions add constraint sanctions_kind_check check (kind in ('warning','void_record','suspend','ban','rank_ban'));

-- 이용자의 현재 상태를 (해제되지 않은) 제재 이력으로 다시 계산 (랭크 정지 포함)
create or replace function _sanction_recompute(p_profile uuid) returns void
language plpgsql security definer as $$
declare u timestamptz; rb timestamptz;
begin
  select max(until) into rb from sanctions where profile_id=p_profile and kind='rank_ban' and revoked_at is null and until>now();
  update profiles set rank_banned_until=rb where id=p_profile;
  if exists(select 1 from sanctions where profile_id=p_profile and kind='ban' and revoked_at is null) then
    update profiles set status='banned', suspended_until=null where id=p_profile and status in ('approved','suspended','banned');
    return;
  end if;
  select max(until) into u from sanctions where profile_id=p_profile and kind='suspend' and revoked_at is null and until>now();
  if u is not null then
    update profiles set status='suspended', suspended_until=u where id=p_profile and status in ('approved','suspended','banned');
  else
    update profiles set status='approved', suspended_until=null where id=p_profile and status in ('suspended','banned');
  end if;
end $$;

-- 주간 랭크 곡 (월요일 00:00 KST 시작)
create table if not exists rank_pool (
  week date not null, song_no int not null, diff text not null check (diff in ('oni','ura')),
  primary key (week, song_no, diff)
);
create table if not exists rank_queue (
  profile_id uuid primary key references profiles on delete cascade,
  rating int not null, joined_at timestamptz not null default now(), last_seen timestamptz not null default now()
);
create table if not exists rank_matches (
  id uuid primary key default gen_random_uuid(),
  p1 uuid not null references profiles, p2 uuid not null references profiles,
  status text not null default 'accepting' check (status in ('accepting','playing','confirming','disputed','done','void')),
  a1 boolean not null default false, a2 boolean not null default false, accept_deadline timestamptz,
  song_no int, diff text, week date,
  started_at timestamptz, deadline_at timestamptz, confirm_deadline timestamptz,
  sc1 int, sc2 int, ph1 text, ph2 text, sub1 timestamptz, sub2 timestamptz,
  v1 text check (v1 in ('ok','bad')), v2 text check (v2 in ('ok','bad')),   -- v1: p1 의 제출에 대한 p2 의 판정, v2: p2 의 제출에 대한 p1 의 판정
  rs1 int not null default 0, rs2 int not null default 0,
  winner uuid, draw boolean not null default false, reason text,
  r1b int, r2b int, r1a int, r2a int,
  resolved_by uuid references profiles, note text,
  created_at timestamptz not null default now(), ended_at timestamptz,
  check (sc1 is null or (sc1 between 0 and 1100000)), check (sc2 is null or (sc2 between 0 and 1100000))
);
create index if not exists rank_matches_p1 on rank_matches(p1, created_at desc);
create index if not exists rank_matches_p2 on rank_matches(p2, created_at desc);
create table if not exists rank_penalties (
  id bigserial primary key, profile_id uuid not null references profiles, kind text not null, match_id uuid, created_at timestamptz not null default now()
);
create table if not exists notices (
  id uuid primary key default gen_random_uuid(), profile_id uuid not null references profiles on delete cascade,
  body text not null, created_at timestamptz not null default now(), read_at timestamptz
);
alter table rank_pool enable row level security; alter table rank_queue enable row level security;
alter table rank_matches enable row level security; alter table rank_penalties enable row level security; alter table notices enable row level security;
revoke all on rank_pool, rank_queue, rank_matches, rank_penalties, notices from anon, authenticated;
do $$ begin grant all on rank_pool, rank_queue, rank_matches, rank_penalties, notices to service_role; exception when others then null; end $$;
grant usage, select on sequence rank_penalties_id_seq to service_role;

-- ───────── 내부 함수 ─────────
create or replace function rank_week() returns date language sql stable as $$
  select date_trunc('week', now() at time zone 'Asia/Seoul')::date $$;

create or replace function _notice(p_profile uuid, p_body text) returns void language sql security definer as $$
  insert into notices(profile_id, body) values (p_profile, p_body) $$;

-- 이탈/미응답 누적: 24시간 내 3회부터 30분 × (횟수-2) 매칭 제한 (최대 24시간)
create or replace function _rank_strike(p_profile uuid, p_kind text, p_match uuid) returns void
language plpgsql security definer as $$
declare n int; h numeric;
begin
  insert into rank_penalties(profile_id, kind, match_id) values (p_profile, p_kind, p_match);
  select count(*) into n from rank_penalties where profile_id=p_profile and created_at > now() - interval '24 hours';
  if n >= 3 then
    h := least(24, 0.5 * (n - 2));
    update profiles set rank_banned_until = greatest(coalesce(rank_banned_until, now()), now() + make_interval(secs => h * 3600)) where id=p_profile;
    perform _notice(p_profile, '랭크 매치 이탈·미응답이 반복되어 ' || (case when h < 1 then '30분' else round(h)::text || '시간' end) || ' 동안 랭크 매칭이 제한됩니다.');
  end if;
end $$;

-- 레이팅 계산 후 종료. p_winner null + p_draw → 무승부
create or replace function _rank_finish(p_id uuid, p_winner uuid, p_draw boolean, p_reason text) returns void
language plpgsql security definer as $$
declare m rank_matches; a profiles; b profiles; ea numeric; sa numeric; ka int; kb int; da int; db int;
begin
  select * into m from rank_matches where id=p_id for update;
  if m.status in ('done','void') then return; end if;
  select * into a from profiles where id=m.p1 for update;
  select * into b from profiles where id=m.p2 for update;
  ea := 1 / (1 + power(10, (b.rating - a.rating) / 400.0));
  sa := case when p_draw then 0.5 when p_winner = m.p1 then 1 else 0 end;
  ka := case when a.rank_games < 5 then 32 else 16 end;
  kb := case when b.rank_games < 5 then 32 else 16 end;
  da := round(ka * (sa - ea));
  db := round(kb * ((1 - sa) - (1 - ea)));
  update profiles set rating = greatest(0, rating + da), rank_games = rank_games + 1 where id = m.p1;
  update profiles set rating = greatest(0, rating + db), rank_games = rank_games + 1 where id = m.p2;
  update rank_matches set status='done', winner = case when p_draw then null else p_winner end, draw = p_draw, reason = p_reason,
    r1b = a.rating, r2b = b.rating, r1a = greatest(0, a.rating + da), r2a = greatest(0, b.rating + db), ended_at = now()
  where id = p_id;
end $$;

create or replace function _rank_by_score(p_id uuid, p_reason text) returns void
language plpgsql security definer as $$
declare m rank_matches;
begin
  select * into m from rank_matches where id=p_id;
  if m.sc1 = m.sc2 then perform _rank_finish(p_id, null, true, p_reason);
  elsif m.sc1 > m.sc2 then perform _rank_finish(p_id, m.p1, false, p_reason);
  else perform _rank_finish(p_id, m.p2, false, p_reason); end if;
end $$;

-- 시간 경과에 따른 상태 진행 (조회·cron 에서 호출)
create or replace function _rank_advance(p_id uuid) returns void
language plpgsql security definer as $$
declare m rank_matches;
begin
  select * into m from rank_matches where id=p_id for update;
  if m.id is null then return; end if;
  if m.status = 'accepting' and now() > m.accept_deadline then
    update rank_matches set status='void', reason='accept timeout', ended_at=now() where id=m.id;
    if m.a1 then insert into rank_queue(profile_id, rating) select m.p1, rating from profiles where id=m.p1 on conflict do nothing;
    else perform _rank_strike(m.p1, 'noaccept', m.id); end if;
    if m.a2 then insert into rank_queue(profile_id, rating) select m.p2, rating from profiles where id=m.p2 on conflict do nothing;
    else perform _rank_strike(m.p2, 'noaccept', m.id); end if;
  elsif m.status = 'playing' and now() > m.deadline_at then
    if m.sc1 is null and m.sc2 is null then
      update rank_matches set status='void', reason='no submission', ended_at=now() where id=m.id;
      perform _rank_strike(m.p1, 'noshow', m.id); perform _rank_strike(m.p2, 'noshow', m.id);
    elsif m.sc2 is null then perform _rank_finish(m.id, m.p1, false, 'opponent missed deadline'); perform _rank_strike(m.p2, 'noshow', m.id);
    elsif m.sc1 is null then perform _rank_finish(m.id, m.p2, false, 'opponent missed deadline'); perform _rank_strike(m.p1, 'noshow', m.id);
    end if;
  elsif m.status = 'confirming' and now() > m.confirm_deadline then
    -- 무응답은 확인으로 간주, 재제출 대기 중이던 건 분쟁으로
    if m.v1 = 'bad' or m.v2 = 'bad' then
      update rank_matches set status='disputed', ended_at=null where id=m.id;
    else
      update rank_matches set v1 = coalesce(v1,'ok'), v2 = coalesce(v2,'ok') where id=m.id;
      perform _rank_by_score(m.id, 'auto confirmed');
    end if;
  end if;
end $$;

create or replace function rank_advance_all() returns void language plpgsql security definer as $$
declare r uuid;
begin
  for r in select id from rank_matches where status in ('accepting','playing','confirming') loop perform _rank_advance(r); end loop;
  delete from rank_queue where last_seen < now() - interval '40 seconds';
end $$;

-- ───────── 사용자용 RPC ─────────
create or replace function _rank_active(p_uid uuid) returns uuid language sql stable security definer as $$
  select id from rank_matches where status in ('accepting','playing','confirming') and (p1 = p_uid or p2 = p_uid) order by created_at desc limit 1 $$;

create or replace function rank_join() returns void language plpgsql security definer as $$
declare p profiles;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into p from profiles where id=auth.uid();
  if p.rank_banned_until is not null and p.rank_banned_until > now() then raise exception 'rank banned'; end if;
  if _rank_active(auth.uid()) is not null then raise exception 'already in match'; end if;
  if not exists(select 1 from rank_pool where week = rank_week()) and not exists(select 1 from rank_pool) then raise exception 'no pool'; end if;
  insert into rank_queue(profile_id, rating) values (auth.uid(), p.rating)
  on conflict (profile_id) do update set rating = excluded.rating, last_seen = now();
end $$;

create or replace function rank_leave() returns void language plpgsql security definer as $$
begin delete from rank_queue where profile_id = auth.uid(); end $$;

-- 대기열 갱신 + 상대 찾기. 반환: {state: idle|queued|match, match_id, waited, window}
create or replace function rank_poll() returns jsonb language plpgsql security definer as $$
declare me rank_queue; o rank_queue; mid uuid; w int; act uuid;
begin
  if not can_play() then raise exception 'not approved'; end if;
  perform rank_advance_all();
  act := _rank_active(auth.uid());
  if act is not null then return jsonb_build_object('state','match','match_id',act); end if;
  select * into me from rank_queue where profile_id = auth.uid() for update;
  if me.profile_id is null then return jsonb_build_object('state','idle'); end if;
  update rank_queue set last_seen = now() where profile_id = auth.uid();
  w := least(400, 100 + 50 * floor(extract(epoch from (now() - me.joined_at)) / 15)::int);
  select * into o from rank_queue where profile_id <> auth.uid() and last_seen > now() - interval '25 seconds'
    and abs(rating - me.rating) <= w order by abs(rating - me.rating), joined_at limit 1 for update skip locked;
  if o.profile_id is not null then
    insert into rank_matches(p1, p2, accept_deadline) values (auth.uid(), o.profile_id, now() + interval '20 seconds') returning id into mid;
    delete from rank_queue where profile_id in (auth.uid(), o.profile_id);
    return jsonb_build_object('state','match','match_id',mid);
  end if;
  return jsonb_build_object('state','queued','waited', floor(extract(epoch from (now() - me.joined_at)))::int, 'window', w,
    'count', (select count(*) from rank_queue where last_seen > now() - interval '25 seconds'));
end $$;

create or replace function rank_accept(p_match uuid) returns void language plpgsql security definer as $$
declare m rank_matches; pool int[]; s record;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.status <> 'accepting' then raise exception 'not accepting'; end if;
  if auth.uid() = m.p1 then m.a1 := true; else m.a2 := true; end if;
  if m.a1 and m.a2 then
    select week, song_no, diff into s from rank_pool
      where week = (select coalesce(max(week) filter (where week = rank_week()), max(week)) from rank_pool)
      order by random() limit 1;
    if s.song_no is null then raise exception 'no pool'; end if;
    update rank_matches set a1=true, a2=true, status='playing', song_no=s.song_no, diff=s.diff, week=s.week,
      started_at=now(), deadline_at=now() + interval '10 minutes' where id=m.id;
  else
    update rank_matches set a1=m.a1, a2=m.a2 where id=m.id;
  end if;
end $$;

-- 사진 경로는 본인 폴더. 가린 제출: 한 번만, 마감 안에서만.
create or replace function rank_submit(p_match uuid, p_score int, p_photo text) returns void
language plpgsql security definer as $$
declare m rank_matches; me1 boolean;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.status <> 'playing' then raise exception 'not playing'; end if;
  if p_score is null or p_score < 0 or p_score > 1100000 then raise exception 'bad score'; end if;
  if p_photo is null or (storage.foldername(p_photo))[1] <> auth.uid()::text then raise exception 'bad photo'; end if;
  me1 := auth.uid() = m.p1;
  if (me1 and m.sc1 is not null) or (not me1 and m.sc2 is not null) then raise exception 'already submitted'; end if;
  if me1 then update rank_matches set sc1=p_score, ph1=p_photo, sub1=now() where id=m.id;
  else update rank_matches set sc2=p_score, ph2=p_photo, sub2=now() where id=m.id; end if;
  update rank_matches set status='confirming', confirm_deadline = now() + interval '5 minutes'
    where id=m.id and sc1 is not null and sc2 is not null;
end $$;

-- 상대 제출(점수·사진)에 대한 확인. ok=false → 상대에게 재입력 요청
create or replace function rank_confirm(p_match uuid, p_ok boolean) returns void
language plpgsql security definer as $$
declare m rank_matches; me1 boolean; opp_rs int; opp_v text;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.status <> 'confirming' then raise exception 'not confirming'; end if;
  me1 := auth.uid() = m.p1;
  -- 내가 판정하는 대상: 상대의 제출. p1 이 판정하면 v2, p2 가 판정하면 v1
  opp_v := case when me1 then m.v2 else m.v1 end;
  if opp_v is not null then raise exception 'already judged'; end if;
  if me1 then update rank_matches set v2 = case when p_ok then 'ok' else 'bad' end where id=m.id;
  else update rank_matches set v1 = case when p_ok then 'ok' else 'bad' end where id=m.id; end if;
  if not p_ok then
    opp_rs := case when me1 then m.rs2 else m.rs1 end;
    if opp_rs >= 1 then update rank_matches set status='disputed' where id=m.id;
    else update rank_matches set confirm_deadline = greatest(confirm_deadline, now() + interval '5 minutes') where id=m.id; end if;
    return;
  end if;
  select * into m from rank_matches where id=m.id;
  if m.v1 = 'ok' and m.v2 = 'ok' then perform _rank_by_score(m.id, 'confirmed'); end if;
end $$;

-- 확인 요청을 받은 사람이 점수·사진을 한 번 다시 올림
create or replace function rank_resubmit(p_match uuid, p_score int, p_photo text) returns void
language plpgsql security definer as $$
declare m rank_matches; me1 boolean;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.status <> 'confirming' then raise exception 'not confirming'; end if;
  if p_score is null or p_score < 0 or p_score > 1100000 then raise exception 'bad score'; end if;
  if p_photo is null or (storage.foldername(p_photo))[1] <> auth.uid()::text then raise exception 'bad photo'; end if;
  me1 := auth.uid() = m.p1;
  if me1 then
    if m.v1 is distinct from 'bad' or m.rs1 >= 1 then raise exception 'cannot resubmit'; end if;
    update rank_matches set sc1=p_score, ph1=p_photo, sub1=now(), v1=null, rs1=1, confirm_deadline = now() + interval '5 minutes' where id=m.id;
  else
    if m.v2 is distinct from 'bad' or m.rs2 >= 1 then raise exception 'cannot resubmit'; end if;
    update rank_matches set sc2=p_score, ph2=p_photo, sub2=now(), v2=null, rs2=1, confirm_deadline = now() + interval '5 minutes' where id=m.id;
  end if;
end $$;

-- 나가기: 수락 단계에서는 취소, 플레이 중에는 패배
create or replace function rank_forfeit(p_match uuid) returns void language plpgsql security definer as $$
declare m rank_matches; other uuid;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  other := case when auth.uid() = m.p1 then m.p2 else m.p1 end;
  if m.status = 'accepting' then
    update rank_matches set status='void', reason='declined', ended_at=now() where id=m.id;
    perform _rank_strike(auth.uid(), 'noaccept', m.id);
    if (case when auth.uid() = m.p1 then m.a2 else m.a1 end) then
      insert into rank_queue(profile_id, rating) select other, rating from profiles where id=other on conflict do nothing;
    end if;
  elsif m.status = 'playing' then
    perform _rank_finish(m.id, other, false, 'forfeit');
    perform _rank_strike(auth.uid(), 'forfeit', m.id);
  else raise exception 'cannot leave now';
  end if;
end $$;

-- 마스킹된 매치 보기. 상대 점수·사진은 양쪽 제출(또는 종료) 이후에만.
create or replace function rank_view(p_match uuid) returns jsonb language plpgsql security definer as $$
declare m rank_matches; me1 boolean; reveal boolean; o profiles; me profiles;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  me1 := auth.uid() = m.p1;
  select * into o from profiles where id = case when me1 then m.p2 else m.p1 end;
  select * into me from profiles where id = auth.uid();
  reveal := m.status in ('confirming','disputed','done');
  return jsonb_build_object(
    'id', m.id, 'status', m.status, 'me1', me1,
    'opp', jsonb_build_object('id', o.id, 'name', o.display_name, 'rating', case when m.status in ('accepting','playing') then o.rating else coalesce(case when me1 then m.r2b else m.r1b end, o.rating) end),
    'me_rating', me.rating,
    'accepted_me', case when me1 then m.a1 else m.a2 end, 'accepted_opp', case when me1 then m.a2 else m.a1 end,
    'accept_deadline', m.accept_deadline,
    'song_no', m.song_no, 'diff', m.diff, 'started_at', m.started_at, 'deadline_at', m.deadline_at, 'confirm_deadline', m.confirm_deadline,
    'my_sc', case when me1 then m.sc1 else m.sc2 end, 'my_ph', case when me1 then m.ph1 else m.ph2 end,
    'my_submitted', (case when me1 then m.sc1 else m.sc2 end) is not null,
    'opp_submitted', (case when me1 then m.sc2 else m.sc1 end) is not null,
    'opp_sc', case when reveal then (case when me1 then m.sc2 else m.sc1 end) end,
    'opp_ph', case when reveal then (case when me1 then m.ph2 else m.ph1 end) end,
    'my_judged_opp', case when me1 then m.v2 else m.v1 end,      -- 내가 상대 제출에 내린 판정
    'opp_judged_me', case when me1 then m.v1 else m.v2 end,      -- 상대가 내 제출에 내린 판정
    'my_resubmits', case when me1 then m.rs1 else m.rs2 end,
    'winner', m.winner, 'draw', m.draw, 'reason', m.reason,
    'my_before', case when me1 then m.r1b else m.r2b end, 'my_after', case when me1 then m.r1a else m.r2a end,
    'now', now());
end $$;

create or replace function rank_me() returns jsonb language plpgsql security definer as $$
declare p profiles; w int; d int; l int; pos int;
begin
  select * into p from profiles where id = auth.uid();
  select count(*) filter (where winner = auth.uid()), count(*) filter (where draw), count(*) filter (where winner is not null and winner <> auth.uid())
    into w, d, l from rank_matches where status='done' and (p1 = auth.uid() or p2 = auth.uid());
  select count(*) + 1 into pos from profiles where rank_games >= 5 and rating > p.rating and not is_dummy;
  return jsonb_build_object('name', p.display_name, 'rating', p.rating, 'games', p.rank_games, 'banned_until', case when p.rank_banned_until > now() then p.rank_banned_until end,
    'w', w, 'd', d, 'l', l, 'pos', case when p.rank_games >= 5 then pos end, 'week', rank_week(), 'active', _rank_active(auth.uid()),
    'queued', exists(select 1 from rank_queue where profile_id = auth.uid()));
end $$;

create or replace function rank_history(p_limit int default 30) returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(x order by (x->>'ended_at') desc), '[]'::jsonb) from (
    select jsonb_build_object('id', m.id, 'ended_at', m.ended_at, 'song_no', m.song_no, 'diff', m.diff, 'reason', m.reason,
      'opp', (select display_name from profiles where id = case when m.p1 = auth.uid() then m.p2 else m.p1 end),
      'my_sc', case when m.p1 = auth.uid() then m.sc1 else m.sc2 end, 'opp_sc', case when m.p1 = auth.uid() then m.sc2 else m.sc1 end,
      'result', case when m.draw then 'draw' when m.winner = auth.uid() then 'win' else 'loss' end,
      'before', case when m.p1 = auth.uid() then m.r1b else m.r2b end, 'after', case when m.p1 = auth.uid() then m.r1a else m.r2a end) as x
    from rank_matches m where m.status='done' and auth.uid() in (m.p1, m.p2) order by m.ended_at desc limit greatest(1, least(coalesce(p_limit,30), 100))
  ) t $$;

create or replace function rank_top() returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', display_name, 'rating', rating, 'games', rank_games) order by rating desc, rank_games desc), '[]'::jsonb) from (
    select display_name, rating, rank_games from profiles where rank_games >= 5 and not is_dummy and status='approved' order by rating desc, rank_games desc limit 50) t $$;

create or replace function rank_pool_get() returns jsonb language sql stable security definer as $$
  select jsonb_build_object('week', w, 'items', coalesce((select jsonb_agg(jsonb_build_object('song_no', song_no, 'diff', diff) order by song_no) from rank_pool where week = w), '[]'::jsonb))
  from (select coalesce((select max(week) from rank_pool where week = rank_week()), (select max(week) from rank_pool), rank_week()) w) q $$;

create or replace function my_notices() returns jsonb language sql security definer as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'body', body, 'created_at', created_at, 'read', read_at is not null) order by created_at desc), '[]'::jsonb)
  from (select * from notices where profile_id = auth.uid() order by created_at desc limit 20) t $$;
create or replace function notice_read(p_id uuid default null) returns void language sql security definer as $$
  update notices set read_at = now() where profile_id = auth.uid() and read_at is null and (p_id is null or id = p_id) $$;

-- ───────── 운영진 ─────────
create or replace function admin_set_rank_pool(p_week date, p_items jsonb) returns void language plpgsql security definer as $$
declare i jsonb; n int := 0;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if extract(isodow from p_week) <> 1 then raise exception 'week must be a Monday'; end if;
  if jsonb_array_length(p_items) > 20 then raise exception 'too many songs'; end if;
  delete from rank_pool where week = p_week;
  for i in select * from jsonb_array_elements(p_items) loop
    if not exists(select 1 from songs where song_no = (i->>'song_no')::int) then raise exception 'unknown song %', i->>'song_no'; end if;
    insert into rank_pool(week, song_no, diff) values (p_week, (i->>'song_no')::int, i->>'diff') on conflict do nothing;
  end loop;
end $$;

create or replace function admin_rank_list() returns jsonb language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'status', m.status, 'p1', m.p1, 'p2', m.p2,
      'n1', (select display_name from profiles where id = m.p1), 'n2', (select display_name from profiles where id = m.p2),
      'sc1', m.sc1, 'sc2', m.sc2, 'ph1', m.ph1, 'ph2', m.ph2, 'v1', m.v1, 'v2', m.v2, 'rs1', m.rs1, 'rs2', m.rs2,
      'song_no', m.song_no, 'diff', m.diff, 'started_at', m.started_at, 'sub1', m.sub1, 'sub2', m.sub2, 'reason', m.reason, 'note', m.note,
      'winner', m.winner, 'draw', m.draw, 'created_at', m.created_at) order by (m.status = 'disputed') desc, m.created_at desc), '[]'::jsonb)
    from (select * from rank_matches where status = 'disputed' or created_at > now() - interval '7 days' order by created_at desc limit 80) m);
end $$;

-- 분쟁 처리: 점수를 정정하거나 무효 처리. 레이팅은 이 시점에 반영.
create or replace function admin_rank_resolve(p_match uuid, p_sc1 int, p_sc2 int, p_void boolean, p_note text default null) returns void
language plpgsql security definer as $$
declare m rank_matches;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select * into m from rank_matches where id=p_match for update;
  if m.id is null then raise exception 'not found'; end if;
  if m.status not in ('disputed','confirming','playing') then raise exception 'already finished'; end if;
  if p_void then
    update rank_matches set status='void', reason='admin void', note=p_note, resolved_by=auth.uid(), ended_at=now() where id=m.id;
  else
    update rank_matches set sc1=p_sc1, sc2=p_sc2, note=p_note, resolved_by=auth.uid() where id=m.id;
    perform _rank_by_score(m.id, 'admin resolved');
    update rank_matches set resolved_by=auth.uid() where id=m.id;
  end if;
  perform _notice(m.p1, '랭크 매치 분쟁이 운영진에 의해 처리되었습니다.' || coalesce(' (' || p_note || ')', ''));
  perform _notice(m.p2, '랭크 매치 분쟁이 운영진에 의해 처리되었습니다.' || coalesce(' (' || p_note || ')', ''));
end $$;

-- 랭크 매칭 제한 (p_hours null = 영구). 피해자에게 알림.
create or replace function admin_rank_ban(p_profile uuid, p_hours int, p_reason text, p_victim uuid default null) returns void
language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  insert into sanctions(profile_id, kind, reason, until) values (p_profile, 'rank_ban', p_reason,
    case when p_hours is null then now() + interval '100 years' else now() + make_interval(hours => least(p_hours, 24*3650)) end);
  perform _sanction_recompute(p_profile);
  delete from rank_queue where profile_id = p_profile;
  perform _notice(p_profile, '랭크 매칭이 제한되었습니다. 사유: ' || coalesce(p_reason, '-'));
  if p_victim is not null then perform _notice(p_victim, '상대방의 부정 행위가 확인되어 제재 조치했습니다. 불편을 드려 죄송합니다.'); end if;
end $$;

-- ───────── 사진 권한/정리 ─────────
create or replace function can_view_photo(p_name text) returns boolean language sql stable security definer as $$
  select exists(select 1 from submissions s where s.photo_path = p_name and (in_room(s.room_id) or s.profile_id = auth.uid()))
         or exists(select 1 from hiroba_snapshots h where h.image_path = p_name and h.profile_id = auth.uid())
         or exists(select 1 from rank_matches m where (m.ph1 = p_name or m.ph2 = p_name) and auth.uid() in (m.p1, m.p2)
                   and (m.status in ('confirming','disputed','done') or (m.ph1 = p_name and auth.uid() = m.p1) or (m.ph2 = p_name and auth.uid() = m.p2)))
         or is_admin() $$;

create or replace function can_delete_photo(p_name text) returns boolean language sql stable security definer as $$
  select is_admin() and (exists(select 1 from submissions s where s.photo_path = p_name)
    or exists(select 1 from rank_matches m where m.ph1 = p_name or m.ph2 = p_name)) $$;

-- 7일 지난 종료 매치 사진은 기존 purge-photos 함수가 함께 지움 (id = 매치 id)
create or replace function purgeable_photos() returns table(id uuid, photo_path text) language sql security definer as $$
  select s.id, s.photo_path from submissions s
  where s.photo_path is not null and s.purged_at is null and s.uploaded_at < now() - interval '7 days'
    and not exists (select 1 from reports r where r.room_id = s.room_id and r.status = 'open')
  union all
  select m.id, p from rank_matches m, lateral (values (m.ph1), (m.ph2)) v(p)
  where p is not null and m.status in ('done','void') and m.ended_at < now() - interval '7 days' $$;
revoke execute on function purgeable_photos() from public, anon, authenticated;
grant execute on function purgeable_photos() to service_role;

create or replace function mark_purged(p_ids uuid[]) returns void language sql security definer as $$
  update submissions set purged_at=now(), photo_path=null where id=any(p_ids);
  update rank_matches set ph1=null, ph2=null where id=any(p_ids) $$;
revoke execute on function mark_purged(uuid[]) from public, anon, authenticated;
grant execute on function mark_purged(uuid[]) to service_role;

revoke execute on function _rank_advance(uuid), _rank_finish(uuid,uuid,boolean,text), _rank_by_score(uuid,text), _rank_strike(uuid,text,uuid), _notice(uuid,text), _rank_active(uuid), rank_advance_all() from public, anon, authenticated;
grant execute on function rank_week(), rank_join(), rank_leave(), rank_poll(), rank_accept(uuid), rank_submit(uuid,int,text), rank_confirm(uuid,boolean),
  rank_resubmit(uuid,int,text), rank_forfeit(uuid), rank_view(uuid), rank_me(), rank_history(int), rank_top(), rank_pool_get(), my_notices(), notice_read(uuid),
  admin_set_rank_pool(date,jsonb), admin_rank_list(), admin_rank_resolve(uuid,int,int,boolean,text), admin_rank_ban(uuid,int,text,uuid) to authenticated;

do $$ begin
  perform cron.schedule('rank-advance', '* * * * *', $c$ select rank_advance_all() $c$);
exception when others then null; end $$;
