-- patch36: 방 생성 디스코드 알림용. patch35 이후 실행.
-- 방장 본인이 만든 대기 중인 방만, 방당 1회, 방장당 60초에 1번만 알림을 보낼 수 있습니다.
alter table rooms add column if not exists notified_at timestamptz;

create or replace function notify_claim(p_room uuid) returns jsonb
language plpgsql security definer as $$
declare r rooms; hn text;
begin
  select * into r from rooms where id=p_room for update;
  if r.id is null or r.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if r.status<>'waiting' then raise exception 'not now'; end if;
  if r.notified_at is not null then raise exception 'already notified'; end if;
  if exists(select 1 from rooms where host_id=auth.uid() and notified_at > now()-interval '60 seconds') then raise exception 'too soon'; end if;
  update rooms set notified_at=now() where id=p_room;
  select display_name into hn from profiles where id=auth.uid();
  return jsonb_build_object('id',r.id,'name',r.name,'mode',r.mode,'locked',r.locked,'host',hn,
    'slots',16-coalesce(jsonb_array_length(r.config->'closed'),0));
end $$;
grant execute on function notify_claim(uuid) to authenticated;
