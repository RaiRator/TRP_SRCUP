-- patch53: 랭크 매치 라이브 관전 (점수·사진은 두 사람이 모두 제출한 뒤에만 점수만 공개). Run AFTER patch52.sql.
create or replace function rank_live() returns jsonb language plpgsql security definer as $$
begin
  if not can_play() then raise exception 'not approved'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'status', m.status, 'song_no', m.song_no, 'diff', m.diff, 'deadline_at', m.deadline_at, 'confirm_deadline', m.confirm_deadline, 'ended_at', m.ended_at,
      'n1', (select display_name from profiles where id = m.p1), 'n2', (select display_name from profiles where id = m.p2),
      'r1', coalesce(m.r1b, (select rating from profiles where id = m.p1)), 'r2', coalesce(m.r2b, (select rating from profiles where id = m.p2)),
      'mine', auth.uid() in (m.p1, m.p2)) order by m.created_at desc), '[]'::jsonb)
    from rank_matches m
    where m.status in ('playing','confirming','disputed') or (m.status = 'done' and m.ended_at > now() - interval '10 minutes'));
end $$;

create or replace function rank_spectate(p_match uuid) returns jsonb language plpgsql security definer as $$
declare m rank_matches; reveal boolean;
begin
  if not can_play() then raise exception 'not approved'; end if;
  perform _rank_advance(p_match);
  select * into m from rank_matches where id = p_match;
  if m.id is null or m.status in ('accepting','void') then raise exception 'not found'; end if;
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
grant execute on function rank_live(), rank_spectate(uuid) to authenticated;
