-- patch55: 운영자 연습 매치(더미 상대). 결과·레이팅·전적·순위·관전에 반영되지 않음. Run AFTER patch52~54.

alter table rank_matches add column if not exists practice boolean not null default false;



create or replace function _rank_finish(p_id uuid, p_winner uuid, p_draw boolean, p_reason text) returns void
language plpgsql security definer as $$
declare m rank_matches; a profiles; b profiles; ea numeric; sa numeric; ka int; kb int; da int; db int;
begin
  select * into m from rank_matches where id=p_id for update;
  if m.status in ('done','void') then return; end if;
  if m.practice then
    select * into a from profiles where id=m.p1; select * into b from profiles where id=m.p2;
    update rank_matches set status='done', winner = case when p_draw then null else p_winner end, draw = p_draw, reason = p_reason,
      r1b = a.rating, r2b = b.rating, r1a = a.rating, r2a = b.rating, ended_at = now() where id = p_id;
    return;
  end if;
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

create or replace function _rank_advance(p_id uuid) returns void
language plpgsql security definer as $$
declare m rank_matches;
begin
  select * into m from rank_matches where id=p_id for update;
  if m.id is null then return; end if;
  if m.practice then
    if m.status = 'playing' and now() > m.deadline_at then
      if m.sc1 is null then update rank_matches set status='void', reason='practice timeout', ended_at=now() where id=m.id; end if;
    elsif m.status = 'confirming' and now() > m.confirm_deadline then perform _rank_by_score(m.id, 'practice');
    end if;
    return;
  end if;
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
  if m.practice then
    update rank_matches set sc2 = least(1100000, greatest(0, round(p_score * (0.85 + random() * 0.3) / 10) * 10))::int, sub2 = now(), v1 = 'ok' where id=m.id;
  end if;
  update rank_matches set status='confirming', confirm_deadline = now() + interval '5 minutes'
    where id=m.id and sc1 is not null and sc2 is not null;
end $$;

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
  if m.practice then perform _rank_by_score(m.id, 'practice'); return; end if;
  if not p_ok then
    opp_rs := case when me1 then m.rs2 else m.rs1 end;
    if opp_rs >= 1 then update rank_matches set status='disputed' where id=m.id;
    else update rank_matches set confirm_deadline = greatest(confirm_deadline, now() + interval '5 minutes') where id=m.id; end if;
    return;
  end if;
  select * into m from rank_matches where id=m.id;
  if m.v1 = 'ok' and m.v2 = 'ok' then perform _rank_by_score(m.id, 'confirmed'); end if;
end $$;

create or replace function rank_forfeit(p_match uuid) returns void language plpgsql security definer as $$
declare m rank_matches; other uuid;
begin
  perform _rank_advance(p_match);
  select * into m from rank_matches where id=p_match for update;
  if m.id is null or auth.uid() not in (m.p1, m.p2) then raise exception 'not found'; end if;
  if m.practice then
    if m.status in ('accepting','playing') then update rank_matches set status='void', reason='practice left', ended_at=now() where id=m.id; return; end if;
    raise exception 'cannot leave now';
  end if;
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
    'id', m.id, 'status', m.status, 'me1', me1, 'practice', m.practice,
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
    into w, d, l from rank_matches where status='done' and not practice and (p1 = auth.uid() or p2 = auth.uid());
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
    from rank_matches m where m.status='done' and not m.practice and auth.uid() in (m.p1, m.p2) order by m.ended_at desc limit greatest(1, least(coalesce(p_limit,30), 100))
  ) t $$;

create or replace function rank_live() returns jsonb language plpgsql security definer as $$
begin
  if not can_play() then raise exception 'not approved'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'status', m.status, 'song_no', m.song_no, 'diff', m.diff, 'deadline_at', m.deadline_at, 'confirm_deadline', m.confirm_deadline, 'ended_at', m.ended_at,
      'n1', (select display_name from profiles where id = m.p1), 'n2', (select display_name from profiles where id = m.p2),
      'r1', coalesce(m.r1b, (select rating from profiles where id = m.p1)), 'r2', coalesce(m.r2b, (select rating from profiles where id = m.p2)),
      'mine', auth.uid() in (m.p1, m.p2)) order by m.created_at desc), '[]'::jsonb)
    from rank_matches m
    where not m.practice and (m.status in ('playing','confirming','disputed') or (m.status = 'done' and m.ended_at > now() - interval '10 minutes')));
end $$;

create or replace function rank_spectate(p_match uuid) returns jsonb language plpgsql security definer as $$
declare m rank_matches; reveal boolean;
begin
  if not can_play() then raise exception 'not approved'; end if;
  perform _rank_advance(p_match);
  select * into m from rank_matches where id = p_match;
  if m.id is null or m.practice or m.status in ('accepting','void') then raise exception 'not found'; end if;
  reveal := m.status in ('confirming','disputed','done');
  return jsonb_build_object('id', m.id, 'status', m.status, 'mine', auth.uid() in (m.p1, m.p2),
    'n1', (select display_name from profiles where id = m.p1), 'n2', (select display_name from profiles where id = m.p2),
    'r1', coalesce(m.r1b, (select rating from profiles where id = m.p1)), 'r2', coalesce(m.r2b, (select rating from profiles where id = m.p2)),
    'song_no', m.song_no, 'diff', m.diff, 'started_at', m.started_at, 'deadline_at', m.deadline_at, 'confirm_deadline', m.confirm_deadline,
    'sub1', m.sc1 is not null, 'sub2', m.sc2 is not null,
    'sc1', case when reveal then m.sc1 end, 'sc2', case when reveal then m.sc2 end,
    'winner', m.winner, 'draw', m.draw, 'p1', m.p1, 'p2', m.p2,
    'd1', case when m.status = 'done' then m.r1a - m.r1b end, 'd2', case when m.status = 'done' then m.r2a - m.r2b end, 'now', now());
end $$;


create or replace function rank_practice_start() returns uuid language plpgsql security definer as $$
declare d uuid; s record; mid uuid;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if _rank_active(auth.uid()) is not null then raise exception 'already in match'; end if;
  delete from rank_queue where profile_id = auth.uid();
  d := _dummy_profile(1);
  select week, song_no, diff into s from rank_pool
    where week = (select coalesce(max(week) filter (where week = rank_week()), max(week)) from rank_pool) order by random() limit 1;
  if s.song_no is null then raise exception 'no pool'; end if;
  insert into rank_matches(p1, p2, practice, a1, a2, status, song_no, diff, week, started_at, deadline_at)
    values (auth.uid(), d, true, true, true, 'playing', s.song_no, s.diff, s.week, now(), now() + interval '10 minutes') returning id into mid;
  return mid;
end $$;
grant execute on function rank_practice_start() to authenticated;
grant execute on function rank_live(), rank_spectate(uuid) to authenticated;


create or replace function admin_rank_list() returns jsonb language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'status', m.status, 'p1', m.p1, 'p2', m.p2,
      'n1', (select display_name from profiles where id = m.p1), 'n2', (select display_name from profiles where id = m.p2),
      'sc1', m.sc1, 'sc2', m.sc2, 'ph1', m.ph1, 'ph2', m.ph2, 'v1', m.v1, 'v2', m.v2, 'rs1', m.rs1, 'rs2', m.rs2,
      'song_no', m.song_no, 'diff', m.diff, 'started_at', m.started_at, 'sub1', m.sub1, 'sub2', m.sub2, 'reason', m.reason, 'note', m.note,
      'winner', m.winner, 'draw', m.draw, 'created_at', m.created_at) order by (m.status = 'disputed') desc, m.created_at desc), '[]'::jsonb)
    from (select * from rank_matches where not practice and (status = 'disputed' or created_at > now() - interval '7 days') order by created_at desc limit 80) m);
end $$;
