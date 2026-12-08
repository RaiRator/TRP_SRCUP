-- patch19: 경기 후 계속하기/나가기, 방장 이전, 방 닫기, 채팅 30일 보관. patch18 이후 실행.
alter table rooms add column if not exists closed boolean not null default false;
alter table rooms add column if not exists next_room uuid references rooms(id) on delete set null;

-- 나가기: 방장이 나가면 방 폭파(대기/선곡=삭제, 진행=무효, 종료/무효=닫힘 표시)
create or replace function leave_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null then return; end if;
  if rm.host_id = auth.uid() then
    if rm.status in ('waiting','picking') then delete from rooms where id=p_room; return; end if;
    update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
    if rm.status='playing' then
      update rooms set status='void', closed=true where id=p_room;
      insert into events(room_id,type,actor) values (p_room,'host_left',auth.uid());
    else
      update rooms set closed=true where id=p_room;   -- done/void: 기록은 남기고 방만 닫음
      insert into events(room_id,type,actor) values (p_room,'host_left',auth.uid());
    end if;
    return;
  end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='waiting' and not exists (select 1 from room_players where room_id=p_room and status in ('joined','ready')) then
    delete from rooms where id=p_room;
  end if;
end $$;

-- 계속하기(방장): 같은 설정으로 새 방을 만들고 이전 방에 연결
create or replace function rematch_room(p_room uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare old rooms; nr rooms; h text;
begin
  select * into old from rooms where id=p_room;
  if old.id is null or old.host_id<>auth.uid() or old.status not in ('done','void') or old.closed then raise exception 'cannot rematch'; end if;
  if old.next_room is not null then return old.next_room; end if;
  select * into nr from create_room(old.mode, null, old.name);
  update rooms set config=old.config, locked=old.locked where id=nr.id;
  select pw_hash into h from room_secrets where room_id=old.id;
  if h is not null then insert into room_secrets(room_id,pw_hash) values (nr.id,h) on conflict (room_id) do update set pw_hash=excluded.pw_hash; end if;
  update rooms set next_room=nr.id where id=old.id;
  return nr.id;
end $$;

-- 계속하기(참가자): 이전 방에 있던 사람만 비밀번호 없이 새 방에 합류
create or replace function join_rematch(p_old uuid) returns uuid
language plpgsql security definer as $$
declare old rooms; nr rooms; sx int;
begin
  select * into old from rooms where id=p_old;
  if old.id is null or old.next_room is null or not exists(select 1 from room_players where room_id=p_old and profile_id=auth.uid() and status in ('joined','ready')) then raise exception 'cannot join'; end if;
  select * into nr from rooms where id=old.next_room;
  if nr.id is null or nr.status<>'waiting' then raise exception 'room gone'; end if;
  if exists(select 1 from room_players where room_id=nr.id and profile_id=auth.uid() and status in ('joined','ready')) then return nr.id; end if;
  if (select count(*) from room_players where room_id=nr.id and status in ('joined','ready'))>=2 then raise exception 'room full'; end if;
  sx := case when exists(select 1 from room_players where room_id=nr.id and seat=1 and status in ('joined','ready')) then 2 else 1 end;
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (nr.id,auth.uid(),sx,'joined',now())
    on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (nr.id,'joined',auth.uid());
  return nr.id;
end $$;

-- 방장 이전 (대기 중에만)
create or replace function transfer_host(p_room uuid, p_target uuid) returns void
language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=p_target and status in ('joined','ready')) or p_target=auth.uid() then raise exception 'bad target'; end if;
  update rooms set host_id=p_target where id=p_room;
  insert into events(room_id,type,actor,payload) values (p_room,'host_transferred',auth.uid(),jsonb_build_object('to',p_target));
end $$;
grant execute on function leave_room(uuid), rematch_room(uuid), join_rematch(uuid), transfer_host(uuid,uuid) to authenticated;

-- 채팅은 30일 뒤 자동 삭제 (매일 03:30 KST)
select cron.schedule('purge-chat-daily', '30 18 * * *', $$ delete from messages where created_at < now() - interval '30 days' $$);
