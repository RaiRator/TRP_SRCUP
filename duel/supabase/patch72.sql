-- patch72: 랭크 매치·사설방 기록도 스탯에 반영. patch71 이후 실행.
--
--  · 랭크: 결과 제출에 가/불가를 필수로 받는다. 상대가 확인('ok')했거나 무응답으로 자동 확인된 기록만 반영한다.
--          (운영진이 분쟁을 판정한 매치, 연습 매치, 이 패치 이전 매치는 반영하지 않는다)
--  · 사설방: 가/불가가 입력된 제출 중 운영진이 승인한 것만 반영한다.
--          점수 방식 방도 가/불가를 (선택으로) 적을 수 있게 했다.
--  · 사진은 7일 뒤 삭제되므로 사설방 기록은 그 안에 승인해야 한다.
--  · 같은 곡이면 출처(도전/랭크/사설방)와 관계없이 정확도가 가장 높은 기록 하나만 쓴다.

-- 1) 랭크: 가/불가 열 + 제출 함수
alter table rank_matches add column if not exists m1 int, add column if not exists b1 int, add column if not exists m2 int, add column if not exists b2 int;

drop function if exists rank_submit(uuid,int,text);
create or replace function rank_submit(p_match uuid, p_score int, p_photo text, p_miss int, p_bad int) returns void
language plpgsql security definer as $$
declare m rank_matches; me1 boolean;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.status <> 'playing' then raise exception 'not playing'; end if;
  if p_score is null or p_score < 0 or p_score > 1100000 then raise exception 'bad score'; end if;
  if p_miss is null or p_bad is null or p_miss < 0 or p_bad < 0 or p_miss > 3000 or p_bad > 3000 then raise exception 'bad count'; end if;
  if p_photo is null or (storage.foldername(p_photo))[1] <> auth.uid()::text then raise exception 'bad photo'; end if;
  me1 := auth.uid() = m.p1;
  if (me1 and m.sc1 is not null) or (not me1 and m.sc2 is not null) then raise exception 'already submitted'; end if;
  if me1 then update rank_matches set sc1=p_score, ph1=p_photo, m1=p_miss, b1=p_bad, sub1=now() where id=m.id;
  else update rank_matches set sc2=p_score, ph2=p_photo, m2=p_miss, b2=p_bad, sub2=now() where id=m.id; end if;
  if m.practice then
    update rank_matches set sc2 = least(1100000, greatest(0, round(p_score * (0.85 + random() * 0.3) / 10) * 10))::int, sub2 = now(), v1 = 'ok' where id=m.id;
  end if;
  update rank_matches set status='confirming', confirm_deadline = now() + interval '5 minutes'
    where id=m.id and sc1 is not null and sc2 is not null;
end $$;

drop function if exists rank_resubmit(uuid,int,text);
create or replace function rank_resubmit(p_match uuid, p_score int, p_photo text, p_miss int, p_bad int) returns void
language plpgsql security definer as $$
declare m rank_matches; me1 boolean;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.status <> 'confirming' then raise exception 'not confirming'; end if;
  if p_score is null or p_score < 0 or p_score > 1100000 then raise exception 'bad score'; end if;
  if p_miss is null or p_bad is null or p_miss < 0 or p_bad < 0 or p_miss > 3000 or p_bad > 3000 then raise exception 'bad count'; end if;
  if p_photo is null or (storage.foldername(p_photo))[1] <> auth.uid()::text then raise exception 'bad photo'; end if;
  me1 := auth.uid() = m.p1;
  if me1 then
    if m.v1 is distinct from 'bad' or m.rs1 >= 1 then raise exception 'cannot resubmit'; end if;
    update rank_matches set sc1=p_score, ph1=p_photo, m1=p_miss, b1=p_bad, sub1=now(), v1=null, rs1=1, confirm_deadline = now() + interval '5 minutes' where id=m.id;
  else
    if m.v2 is distinct from 'bad' or m.rs2 >= 1 then raise exception 'cannot resubmit'; end if;
    update rank_matches set sc2=p_score, ph2=p_photo, m2=p_miss, b2=p_bad, sub2=now(), v2=null, rs2=1, confirm_deadline = now() + interval '5 minutes' where id=m.id;
  end if;
end $$;
grant execute on function rank_submit(uuid,int,text,int,int), rank_resubmit(uuid,int,text,int,int) to authenticated;

-- 2) 사설방: 운영진 승인 열
alter table submissions add column if not exists verified_at timestamptz, add column if not exists verified_by uuid references profiles(id) on delete set null,
  add column if not exists stat_void boolean not null default false;

-- 승인 대기 목록: 사진이 있고, 아직 처리하지 않았고, 사진이 아직 남아 있는 제출 (가/불가는 비어 있어도 목록에 올린다)
create or replace function admin_room_subs(p_limit int default 60) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'user', p.display_name, 'profile_id', x.profile_id, 'room_id', x.room_id,
      'song_no', rs.song_no, 'title', coalesce(sg.title_ko, sg.title), 'diff', rs.difficulty, 'score', x.score, 'ok', x.ok, 'ng', x.ng,
      'photo', x.photo_path, 'at', x.uploaded_at, 'notes', g.notes) order by x.uploaded_at desc)
    from (select * from submissions s where s.photo_path is not null and s.purged_at is null and not s.forfeit and not s.stat_void and s.verified_at is null
          order by s.uploaded_at desc limit greatest(least(p_limit, 200), 1)) x
    join profiles p on p.id = x.profile_id
    join room_songs rs on rs.room_id = x.room_id and rs.ord = x.ord
    left join songs sg on sg.song_no = rs.song_no
    left join song_grades g on g.song_no = rs.song_no and g.diff = rs.difficulty), '[]'::jsonb);
end $$;

-- 승인: 가/불가를 사진대로 넣어서 승인 (둘 다 있어야 한다)
create or replace function admin_verify_sub(p_id uuid, p_ok int, p_ng int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_ok is null or p_ng is null or p_ok < 0 or p_ng < 0 or p_ok > 3000 or p_ng > 3000 then raise exception 'bad count'; end if;
  update submissions set ok = p_ok, ng = p_ng, verified_at = now(), verified_by = auth.uid()
   where id = p_id and not forfeit and not stat_void and verified_at is null;
end $$;
-- 스탯에 쓰지 않음 (사진이 다르거나 가/불가를 알 수 없을 때). 대기 목록에서 사라진다.
create or replace function admin_skip_sub(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update submissions set stat_void = true where id = p_id and verified_at is null;
end $$;
grant execute on function admin_room_subs(int), admin_verify_sub(uuid,int,int), admin_skip_sub(uuid) to authenticated;

-- 3) 스탯: 세 출처를 합쳐서 곡별 최고 정확도 1개
drop function if exists _stat_recs(uuid,timestamptz,timestamptz);
create or replace function _stat_recs(p_profile uuid, p_as_of timestamptz, p_since timestamptz default null)
returns table(song_no int, diff text, acc numeric, miss int, bad int, notes int, g_proc text, g_stam text, g_tech text, src text)
language sql stable security definer set search_path = public as $$
  with src as (
    select d.song_no, d.diff, d.miss, d.bad, d.submitted_at at, 'drill'::text src
      from drills d where d.profile_id = p_profile and d.status = 'done' and d.success and d.verified_at is not null
    union all
    select m.song_no, m.diff, case when m.p1 = p_profile then m.m1 else m.m2 end, case when m.p1 = p_profile then m.b1 else m.b2 end, coalesce(m.ended_at, m.created_at), 'rank'
      from rank_matches m
     where m.status = 'done' and not m.practice and m.song_no is not null
       and ((m.p1 = p_profile and m.v1 = 'ok' and m.sc1 is not null and m.m1 is not null and m.b1 is not null)
         or (m.p2 = p_profile and m.v2 = 'ok' and m.sc2 is not null and m.m2 is not null and m.b2 is not null))
    union all
    select rs.song_no, rs.difficulty, s.ok, s.ng, s.uploaded_at, 'room'
      from submissions s join room_songs rs on rs.room_id = s.room_id and rs.ord = s.ord
     where s.profile_id = p_profile and s.verified_at is not null and not s.stat_void and not s.forfeit and s.ok is not null and s.ng is not null)
  select distinct on (x.song_no, x.diff) x.song_no, x.diff,
    case when x.miss is null and x.bad is null then 0.80::numeric
         else greatest(0::numeric, 1 - (0.5 * coalesce(x.miss, 0) + coalesce(x.bad, 0)) / g.notes) end as acc,
    x.miss, x.bad, g.notes, g.g_proc, g.g_stam, g.g_tech, x.src
  from src x join song_grades g on g.song_no = x.song_no and g.diff = x.diff
  where x.at <= p_as_of and (p_since is null or x.at >= p_since)
  order by x.song_no, x.diff, 3 desc, x.at desc $$;
revoke execute on function _stat_recs(uuid,timestamptz,timestamptz) from public, anon, authenticated;

-- 축별 상위 기록 목록 (출처 표시 추가)
create or replace function stat_top(p_axis text, p_profile uuid default null, p_limit int default 50) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare pid uuid := coalesce(p_profile, auth.uid());
begin
  if not can_play() then raise exception 'not approved'; end if;
  if pid <> auth.uid() and not is_admin() then raise exception 'forbidden'; end if;
  if p_axis not in ('proc','stam','tech') then raise exception 'bad axis'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('song_no', x.song_no, 'title', coalesce(s.title_ko, s.title), 'diff', x.diff,
      'grade', x.gr, 'acc', round(x.acc * 100, 2), 'score', round(x.sc, 1), 'miss', x.miss, 'bad', x.bad, 'src', x.src) order by x.sc desc)
    from (select r.*, case p_axis when 'proc' then r.g_proc when 'stam' then r.g_stam else r.g_tech end gr,
                 grade_points(case p_axis when 'proc' then r.g_proc when 'stam' then r.g_stam else r.g_tech end) * r.acc sc
          from _stat_recs(pid, now()) r order by sc desc limit greatest(least(p_limit, 50), 1)) x
    left join songs s on s.song_no = x.song_no), '[]'::jsonb);
end $$;
grant execute on function stat_top(text,uuid,int) to authenticated;

-- 승인 대기 수에 사설방 제출은 포함하지 않는다(이용자가 볼 수 없는 운영 큐).

-- 4) 사진 자동 확인 (휴대폰에서 사진 속 良·가·불가를 읽어 입력값과 맞으면 운영진 확인 없이 반영) ---------------
--    통과 못 한 기록만 운영진 대기열에 남는다. 휴대폰이 보낸 "통과" 신호는 조작될 수 있으므로,
--    통과한 기록 중 일부(기본 10%)는 일부러 운영진 대기열로 보내 표본 검사를 하고, 자동 승인 목록에서도 무효 처리할 수 있다.
alter table drills add column if not exists auto_ok boolean not null default false;
alter table submissions add column if not exists auto_ok boolean not null default false;

create or replace function _ocr_sample() returns numeric language sql immutable as $$ select 0.10::numeric $$;

create or replace function stat_ocr_pass(p_kind text, p_id uuid default null, p_room uuid default null, p_ord int default null) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if random() < _ocr_sample() then return 'review'; end if;       -- 표본 검사: 운영진 확인으로
  if p_kind = 'drill' then
    update drills set verified_at = now(), verified_by = null, auto_ok = true
     where id = p_id and profile_id = auth.uid() and status = 'done' and success and verified_at is null
       and miss is not null and bad is not null and submitted_at > now() - interval '10 minutes';
  elsif p_kind = 'room' then
    update submissions set verified_at = now(), verified_by = null, auto_ok = true
     where room_id = p_room and ord = p_ord and profile_id = auth.uid() and verified_at is null and not stat_void and not forfeit
       and ok is not null and ng is not null and uploaded_at > now() - interval '10 minutes';
  else raise exception 'bad kind'; end if;
  get diagnostics n = row_count;
  return case when n > 0 then 'auto' else 'review' end;
end $$;
grant execute on function stat_ocr_pass(text,uuid,uuid,int) to authenticated;

-- 사설방 목록: pending = 승인 대기, auto = 자동 승인된 최근 기록(표본 검사용)
drop function if exists admin_room_subs(int);
create or replace function admin_room_subs(p_limit int default 60, p_mode text default 'pending') returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'user', p.display_name, 'profile_id', x.profile_id, 'room_id', x.room_id,
      'song_no', rs.song_no, 'title', coalesce(sg.title_ko, sg.title), 'diff', rs.difficulty, 'score', x.score, 'ok', x.ok, 'ng', x.ng,
      'photo', x.photo_path, 'at', x.uploaded_at, 'notes', g.notes, 'auto', x.auto_ok) order by x.uploaded_at desc)
    from (select * from submissions s where s.photo_path is not null and s.purged_at is null and not s.forfeit and not s.stat_void
            and ((p_mode = 'pending' and s.verified_at is null) or (p_mode = 'auto' and s.auto_ok and s.verified_at is not null))
          order by s.uploaded_at desc limit greatest(least(p_limit, 200), 1)) x
    join profiles p on p.id = x.profile_id
    join room_songs rs on rs.room_id = x.room_id and rs.ord = x.ord
    left join songs sg on sg.song_no = rs.song_no
    left join song_grades g on g.song_no = rs.song_no and g.diff = rs.difficulty), '[]'::jsonb);
end $$;
-- 자동 승인된 기록을 되돌린다 (스탯에서 제외)
create or replace function admin_void_sub(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update submissions set stat_void = true where id = p_id;
end $$;
grant execute on function admin_room_subs(int,text), admin_void_sub(uuid) to authenticated;

-- 도전 기록 목록에 자동 승인 표시
create or replace function admin_drills(p_limit int default 80) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', d.id, 'user', p.display_name, 'profile_id', d.profile_id, 'song_no', d.song_no, 'title', coalesce(s.title_ko, s.title),
      'diff', d.diff, 'level', d.level, 'grade', d.grade, 'status', d.status, 'kind', d.goal_kind, 'tier', d.tier,
      'goal_miss', d.goal_miss, 'goal_bad', d.goal_bad, 'miss', d.miss, 'bad', d.bad, 'cleared', d.cleared, 'timer', d.timer_min,
      'photo', d.photo_path, 'unit', d.unit, 'at', d.submitted_at, 'note', d.note, 'verified', d.verified_at is not null, 'auto', d.auto_ok,
      'notes', g.notes, 'started_at', d.started_at) order by (d.status = 'done' and d.verified_at is null) desc, d.submitted_at desc nulls last)
    from (select * from drills where (status = 'done' and success) or status = 'void'
          order by (status = 'done' and verified_at is null) desc, submitted_at desc nulls last
          limit greatest(least(p_limit, 300), 1)) d
    join profiles p on p.id = d.profile_id left join songs s on s.song_no = d.song_no
    left join song_grades g on g.song_no = d.song_no and g.diff = d.diff), '[]'::jsonb);
end $$;
grant execute on function admin_drills(int) to authenticated;
