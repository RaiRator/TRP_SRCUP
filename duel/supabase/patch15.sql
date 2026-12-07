-- patch15: 신고 연타 방지 — 방마다 한 사람이 한 번만 신고할 수 있다. Run AFTER patch14.sql.
delete from reports a using reports b
  where a.room_id = b.room_id and a.reporter_id = b.reporter_id and (a.created_at, a.id) > (b.created_at, b.id);
create unique index if not exists reports_one_per_reporter on reports(room_id, reporter_id);

create or replace function file_report(p_room uuid, p_target uuid, p_reason text) returns void
language plpgsql security definer as $$
declare last_sub timestamptz;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  if p_target = auth.uid() or not exists(select 1 from room_players where room_id = p_room and profile_id = p_target) then raise exception 'bad target'; end if;
  if coalesce(length(trim(p_reason)),0) = 0 or length(p_reason) > 500 then raise exception 'bad reason'; end if;
  if exists(select 1 from reports where room_id = p_room and reporter_id = auth.uid()) then raise exception 'already reported'; end if;
  select max(uploaded_at) into last_sub from submissions where room_id = p_room;
  if last_sub is null or now() > last_sub + interval '24 hours' then raise exception 'report window closed'; end if;
  insert into reports(room_id,reporter_id,target_id,reason) values (p_room,auth.uid(),p_target,trim(p_reason));
  insert into events(room_id,type,actor) values (p_room,'reported',auth.uid());
end $$;
grant execute on function file_report(uuid,uuid,text) to authenticated;
