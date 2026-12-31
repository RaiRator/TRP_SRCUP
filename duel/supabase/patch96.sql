-- patch96: 완주(clear) 목표도 못 깼어도 기록은 반영한다. (patch77 이후 실행)
--  - 제출한 사진·점수·가·불가가 있으면 목표 달성 여부와 상관없이 기록으로 인정(검수 대기). goal_met 에만 달성 여부를 남긴다.
--  - (patch77 원문) 목표 달성과 기록 인정을 분리한다.
--  - drills.success  = 기록으로 인정(검수 대기→승인되면 스탯에 반영). 목표에 못 미쳐도 사진과 가/불가가 있으면 인정.
--  - drills.goal_met = 목표 달성 여부 (화면의 "목표 달성!" 표시용)
-- 기존 기록은 그대로 둔다 (이전에 목표 미달로 처리된 기록은 계속 제외).
alter table drills add column if not exists goal_met boolean;
drop function if exists drill_submit(uuid,int,int,boolean,text,text,int);
create or replace function drill_submit(p_id uuid, p_miss int, p_bad int, p_cleared boolean, p_photo text, p_hash text default null, p_score int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d drills; ok boolean; rec boolean; fc boolean; pf boolean;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into d from drills where id = p_id and profile_id = auth.uid() for update;
  if not found then raise exception 'not found'; end if;
  if d.status <> 'running' then raise exception 'already finished'; end if;
  if now() > d.started_at + make_interval(mins => d.timer_min) + interval '4 minutes' then
    update drills set status = 'expired' where id = d.id;
    raise exception 'time over';
  end if;
  if now() < d.started_at + interval '60 seconds' then raise exception 'too early'; end if;
  if p_photo is null or (storage.foldername(p_photo))[1] <> auth.uid()::text or p_photo not like auth.uid()::text || '/drill/%' then
    raise exception 'bad photo';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'results' and o.name = p_photo) then raise exception 'photo missing'; end if;
  if p_hash is not null and (length(p_hash) <> 64 or p_hash !~ '^[0-9a-f]+$') then raise exception 'bad hash'; end if;
  if p_hash is not null and exists (select 1 from drills x where x.profile_id = auth.uid() and x.photo_hash = p_hash and x.id <> d.id) then raise exception 'duplicate photo'; end if;
  if p_score is not null and (p_score < 0 or p_score > 1100000) then raise exception 'bad score'; end if;
  if coalesce(p_miss, 0) < 0 or coalesce(p_bad, 0) < 0 or coalesce(p_miss, 0) > 3000 or coalesce(p_bad, 0) > 3000 then raise exception 'bad count'; end if;

  if d.goal_kind = 'clear' then
    ok := coalesce(p_cleared, false);
  else
    if p_miss is null or p_bad is null then raise exception 'bad count'; end if;
    ok := p_miss <= d.goal_miss and p_bad <= d.goal_bad;
  end if;
  -- 기록 인정(rec)과 목표 달성(ok)을 나눈다: 목표에 못 미쳐도 사진·가·불가가 있으면 기록으로는 인정(검수 대기).
  -- '완주' 목표도 마찬가지: 완주 체크를 못 했어도 제출한 기록은 인정한다.
  rec := true;
  fc := rec and p_bad is not null and p_bad = 0;
  pf := rec and p_bad is not null and p_miss is not null and p_bad = 0 and p_miss = 0;

  update drills set status = 'done', score = p_score, miss = p_miss, bad = p_bad, cleared = p_cleared, photo_path = p_photo, photo_hash = p_hash,
         xp = 0, success = rec, goal_met = ok, submitted_at = now(),
         verified_at = case when rec then null else now() end
   where id = d.id;
  return jsonb_build_object('success', ok, 'recorded', rec, 'pending', rec, 'fc', fc, 'perfect', pf);
end $$;
grant execute on function drill_submit(uuid,int,int,boolean,text,text,int) to authenticated;
