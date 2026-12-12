-- patch45: 방 인원수 설정(슬롯 추가/축소) + 제재 이력 수정/해제. patch44 이후 실행.

-- 1) 방 인원수 설정: 현재 참가 인원보다 작게는 설정 불가. 위쪽 번호에 앉은 사람은 빈 낮은 번호로 자동 이동.
create or replace function set_slots(p_room uuid, p_slots int) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms; cnt int; sl int; r record; f int;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if rm.mode='pick' then raise exception 'duel is 2 players'; end if;
  sl := greatest(2, least(coalesce(p_slots,2),16));
  select count(*) into cnt from room_players where room_id=p_room and status in ('joined','ready');
  if sl < cnt then raise exception 'too few slots'; end if;
  for r in select profile_id from room_players where room_id=p_room and status in ('joined','ready') and seat>sl order by seat loop
    select s into f from generate_series(1,sl) s
      where not exists(select 1 from room_players x where x.room_id=p_room and x.seat=s and x.status in ('joined','ready'))
      order by s limit 1;
    update room_players set seat=f where room_id=p_room and profile_id=r.profile_id;
  end loop;
  update rooms set config=jsonb_set(config,'{closed}',(select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(sl+1,16) s)) where id=p_room;
end $$;
grant execute on function set_slots(uuid,int) to authenticated;

-- 2) 제재 이력: 수정/해제 기록 칼럼
alter table sanctions add column if not exists edited_by uuid references profiles;
alter table sanctions add column if not exists edited_at timestamptz;
alter table sanctions add column if not exists edit_note text;
alter table sanctions add column if not exists revoked_at timestamptz;
alter table sanctions add column if not exists revoked_by uuid references profiles;

-- 이용자의 현재 상태를 (해제되지 않은) 제재 이력으로 다시 계산
create or replace function _sanction_recompute(p_profile uuid) returns void
language plpgsql security definer as $$
declare u timestamptz;
begin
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

-- 사유/기간 수정 (정지는 처음 제재한 시각 기준으로 p_days 일). 수정자·시각·이전 내용 기록.
create or replace function admin_sanction_edit(p_id uuid, p_reason text, p_days int default null) returns void
language plpgsql security definer as $$
declare s sanctions;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select * into s from sanctions where id=p_id;
  if s.id is null then raise exception 'not found'; end if;
  update sanctions set
    reason = p_reason,
    until = case when kind='suspend' and p_days is not null then created_at + make_interval(days=>greatest(1,least(p_days,3650))) else until end,
    edited_by = auth.uid(), edited_at = now(),
    edit_note = left(coalesce(edit_note||E'\n','') || to_char(now() at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI') || ' 이전 사유: ' || coalesce(s.reason,'-'), 1000)
  where id=p_id;
  perform _sanction_recompute(s.profile_id);
end $$;

-- 해제(이력은 남김)
create or replace function admin_sanction_revoke(p_id uuid) returns void
language plpgsql security definer as $$
declare s sanctions;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select * into s from sanctions where id=p_id;
  if s.id is null then raise exception 'not found'; end if;
  update sanctions set revoked_at=now(), revoked_by=auth.uid() where id=p_id and revoked_at is null;
  perform _sanction_recompute(s.profile_id);
end $$;
grant execute on function admin_sanction_edit(uuid,text,int), admin_sanction_revoke(uuid) to authenticated;
