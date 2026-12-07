-- patch25: ① 계속하기 = 같은 방에서 이어서 (지난 경기는 같은 방 기록으로 묶임)  ② 검수 후 사진은 7일 뒤 삭제
-- patch24 이후 실행. (patch24 의 새 방 방식은 쓰지 않게 됩니다)

-- ① 같은 방 이어하기 -------------------------------------------------------
alter table rooms add column if not exists series uuid;   -- 지난 경기 기록 방이 가리키는 "원래 방"

create or replace function continue_room(p_room uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare old rooms; ar rooms; pr room_players;
begin
  select * into old from rooms where id=p_room;
  if old.id is null or old.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if old.status not in ('done','void') or old.closed then raise exception 'cannot continue'; end if;
  -- 끝난 경기를 기록 방으로 옮긴다 (목록에는 안 보이고, 대전 내역에서 원래 방으로 묶여 보임)
  ar := old;
  ar.id := gen_random_uuid();
  ar.code := upper(substr(md5(random()::text),1,5));
  ar.closed := true; ar.next_room := null; ar.series := coalesce(old.series, old.id);
  insert into rooms values (ar.*);
  update room_songs  set room_id=ar.id where room_id=old.id;
  update submissions set room_id=ar.id where room_id=old.id;
  update reports     set room_id=ar.id where room_id=old.id;
  begin update room_picks set room_id=ar.id where room_id=old.id; exception when undefined_table then null; end;
  for pr in select * from room_players where room_id=old.id loop
    pr.room_id := ar.id; insert into room_players values (pr.*);
  end loop;
  delete from reroll_votes where room_id=old.id;
  update rooms set status='waiting', forfeit_by=null, pick_deadline_at=null, next_room=null where id=old.id;
  insert into events(room_id,type,actor) values (old.id,'settings_changed',auth.uid());
end $$;
grant execute on function continue_room(uuid) to authenticated;

-- 대전 내역: 같은 방에서 이어한 경기를 하나로 묶을 수 있게 series 를 같이 내려준다
create or replace function public_matches(p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_play() then raise exception 'not approved'; end if;
  return coalesce((select jsonb_agg(m order by (m->>'at') desc) from (
    select jsonb_build_object(
      'id', r.id, 'series', coalesce(r.series, r.id), 'name', r.name, 'mode', r.mode, 'win', coalesce(r.config->>'win','score'), 'n', coalesce((r.config->>'song_count')::int, 2),
      'at', r.created_at,
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.profile_id, 'name', pr.display_name) order by p.seat), '[]') from room_players p join profiles pr on pr.id = p.profile_id where p.room_id = r.id and p.status not in ('kicked')),
      'songs', (select coalesce(jsonb_agg(jsonb_build_object('ord', s.ord, 'no', s.song_no, 'diff', s.difficulty) order by s.ord), '[]') from room_songs s where s.room_id = r.id),
      'subs', (select coalesce(jsonb_agg(jsonb_build_object('ord', x.ord, 'pid', x.profile_id, 'score', x.score, 'good', x.good, 'ok', x.ok, 'ng', x.ng)), '[]') from submissions x where x.room_id = r.id)
    ) as m
    from rooms r where r.status = 'done' order by r.created_at desc limit greatest(1, least(p_limit, 100))
  ) t), '[]'::jsonb);
end $$;
grant execute on function public_matches(int) to authenticated;

-- ② 검수 후 7일 뒤 삭제 (검수 전에는 타이머가 돌지 않고, 기존 30일 자동 삭제만 적용) -------
alter table submissions add column if not exists delete_after timestamptz;

create or replace function review_submission(p_id uuid) returns void language plpgsql security definer as $$
declare rm uuid;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select room_id into rm from submissions where id=p_id;
  if exists(select 1 from reports where room_id=rm and status='open') then raise exception 'open report in this room'; end if;
  update submissions set reviewed_at=now(), delete_after=coalesce(delete_after, now()+interval '7 days') where id=p_id;
end $$;
grant execute on function review_submission(uuid) to authenticated;

create or replace function purgeable_photos() returns table(id uuid, photo_path text) language sql security definer as $$
  select s.id, s.photo_path from submissions s
  where s.photo_path is not null and s.purged_at is null
    and ((s.delete_after is not null and s.delete_after < now())
      or (s.reviewed_at is null and s.uploaded_at < now() - interval '30 days'))
    and not exists (select 1 from reports r where r.room_id = s.room_id and r.status = 'open') $$;
revoke execute on function purgeable_photos() from public, anon, authenticated;
grant execute on function purgeable_photos() to service_role;
