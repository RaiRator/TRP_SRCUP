-- patch34: 관전 규칙 보강. patch33 이후 실행.
--  · 방장도 관전 가능(심판처럼 진행만 담당)
--  · 관전 전환·자리 이동은 대기 중에만, 준비 상태면 먼저 준비를 풀어야 함
--  · 로비에서 가득 찬/진행 중인 방에 "관전으로 참가"

create or replace function set_spectate(p_room uuid, p_on boolean) returns void
language plpgsql security definer as $$
declare rm rooms; me room_players; sx int;
begin
  select * into rm from rooms where id=p_room for update;
  if rm.id is null or rm.status<>'waiting' then raise exception 'not now'; end if;
  select * into me from room_players where room_id=p_room and profile_id=auth.uid();
  if me.profile_id is null or me.status in ('kicked','left') then raise exception 'not a player'; end if;
  if p_on then
    if me.status='spectator' then return; end if;
    if me.status='ready' then raise exception 'unready first'; end if;
    update room_players set status='spectator' where room_id=p_room and profile_id=auth.uid();
    insert into events(room_id,type,actor) values (p_room,'spectating',auth.uid());
  else
    if me.status<>'spectator' then return; end if;
    if me.seat is not null
       and not exists(select 1 from room_players where room_id=p_room and seat=me.seat and status in ('joined','ready'))
       and not (coalesce(rm.config->'closed','[]'::jsonb) @> to_jsonb(me.seat)) then
      sx := me.seat;
    else
      sx := free_seat(p_room);
    end if;
    if sx is null then raise exception 'room full'; end if;
    update room_players set status='joined', seat=sx where room_id=p_room and profile_id=auth.uid();
    insert into events(room_id,type,actor) values (p_room,'joined',auth.uid());
  end if;
end $$;
grant execute on function set_spectate(uuid,boolean) to authenticated;

-- 자리 이동: 준비를 푼 상태에서만
create or replace function seat_move(p_room uuid, p_profile uuid, p_seat int) returns void
language plpgsql security definer as $$
declare rm rooms; cur int; st text;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'waiting' then raise exception 'not now'; end if;
  if p_seat not between 1 and 16 then raise exception 'bad seat'; end if;
  if p_profile is distinct from auth.uid() then raise exception 'self only'; end if;
  select seat, status into cur, st from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready');
  if cur is null then raise exception 'not a player'; end if;
  if cur = p_seat then return; end if;
  if st='ready' then raise exception 'unready first'; end if;
  if exists(select 1 from room_players where room_id=p_room and seat=p_seat and status in ('joined','ready')) then raise exception 'seat occupied'; end if;
  if coalesce(rm.config->'closed','[]'::jsonb) @> to_jsonb(p_seat) then raise exception 'seat closed'; end if;
  update room_players set seat=p_seat where room_id=p_room and profile_id=auth.uid();
  insert into events(room_id,type,actor) values (p_room,'seat_moved',auth.uid());
end $$;
grant execute on function seat_move(uuid,uuid,int) to authenticated;

-- 방 입장: p_spectate=true 면 관전자로 (대기/진행 중 어느 방이든, 비밀번호는 동일)
drop function if exists join_room(uuid,text);
create or replace function join_room(p_room uuid, p_password text default null, p_spectate boolean default false) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; h text; sx int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into r from rooms where id=p_room;
  if r.id is null then raise exception 'room not found'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status='kicked') then raise exception 'kicked'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status in ('joined','ready','spectator')) then
    update room_players set last_seen=now() where room_id=r.id and profile_id=auth.uid(); return r.id; end if;
  if r.locked then
    select pw_hash into h from room_secrets where room_id=r.id;
    if p_password is null or crypt(p_password,h)<>h then raise exception 'wrong password'; end if;
  end if;
  if p_spectate then
    if r.status not in ('waiting','picking','playing') then raise exception 'room not found'; end if;
    if (select count(*) from room_players where room_id=r.id and status='spectator')>=30 then raise exception 'too many spectators'; end if;
    insert into room_players(room_id,profile_id,seat,status,last_seen) values (r.id,auth.uid(),1,'spectator',now())
      on conflict (room_id,profile_id) do update set status='spectator', last_seen=now();
    insert into events(room_id,type,actor) values (r.id,'spectating',auth.uid());
    return r.id;
  end if;
  if r.status<>'waiting' then raise exception 'room full'; end if;
  sx := free_seat(r.id);
  if sx is null then raise exception 'room full'; end if;
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (r.id,auth.uid(),sx,'joined',now())
    on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r.id;
end $$;
grant execute on function join_room(uuid,text,boolean) to authenticated;

-- 방 정리: 관전 중인 방장도 "방에 있음"으로 취급, 자리를 비운 지 오래된 관전자는 정리
create or replace function cleanup_rooms() returns void language plpgsql security definer as $$
begin
  update room_players p set status='left'
    from rooms r where p.room_id=r.id and r.status='waiting' and p.status in ('joined','ready','spectator')
      and p.last_seen < now()-interval '5 minutes';
  update rooms r set host_id=(
      select p.profile_id from room_players p where p.room_id=r.id and p.status in ('joined','ready','spectator')
      order by (p.status='spectator'), p.seat limit 1)
  where r.status='waiting'
    and not exists (select 1 from room_players h where h.room_id=r.id and h.profile_id=r.host_id and h.status in ('joined','ready','spectator'))
    and exists (select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready','spectator'));
  delete from rooms r where r.status='waiting'
    and not exists (select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready','spectator'));
  update rooms r set status='void' where r.status in ('picking','playing') and not exists (
    select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready') and p.last_seen > now()-interval '10 minutes')
    and not exists (select 1 from room_players p where p.room_id=r.id and p.profile_id=r.host_id and p.status='spectator' and p.last_seen > now()-interval '10 minutes');
end $$;
grant execute on function cleanup_rooms() to authenticated;
