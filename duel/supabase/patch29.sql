-- patch29: 대전 내역의 경기 시각을 '실제 마지막 제출 시각'으로(이어하기로 옮겨진 기록 방들이 같은 시각이라 순서가 뒤섞이던 문제). patch28 이후 실행.
create or replace function public_matches(p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_play() then raise exception 'not approved'; end if;
  return coalesce((select jsonb_agg(m order by (m->>'at') desc) from (
    select jsonb_build_object(
      'id', r.id, 'series', coalesce(r.series, r.id), 'name', r.name, 'mode', r.mode, 'win', coalesce(r.config->>'win','score'), 'n', coalesce((r.config->>'song_count')::int, 2),
      'at', coalesce((select max(x.uploaded_at) from submissions x where x.room_id = r.id and x.ord > 0), r.created_at),
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.profile_id, 'name', pr.display_name) order by p.seat), '[]') from room_players p join profiles pr on pr.id = p.profile_id where p.room_id = r.id and p.status not in ('kicked')),
      'songs', (select coalesce(jsonb_agg(jsonb_build_object('ord', s.ord, 'no', s.song_no, 'diff', s.difficulty, 'by', s.picked_by) order by s.ord), '[]') from room_songs s where s.room_id = r.id),
      'subs', (select coalesce(jsonb_agg(jsonb_build_object('ord', x.ord, 'pid', x.profile_id, 'score', x.score, 'good', x.good, 'ok', x.ok, 'ng', x.ng)), '[]') from submissions x where x.room_id = r.id)
    ) as m
    from rooms r where r.status = 'done' order by coalesce((select max(x.uploaded_at) from submissions x where x.room_id = r.id and x.ord > 0), r.created_at) desc limit greatest(1, least(p_limit, 100))
  ) t), '[]'::jsonb);
end $$;
grant execute on function public_matches(int) to authenticated;
