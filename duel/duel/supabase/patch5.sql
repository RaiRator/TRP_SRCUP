-- patch5: host handover instead of room deletion; gentler stale-player cleanup. Run AFTER patch4.sql.
create or replace function cleanup_rooms() returns void language plpgsql security definer as $$
begin
  -- players gone for 5+ minutes (closed tab, sleeping phone) leave waiting rooms
  update room_players p set status='left'
    from rooms r where p.room_id=r.id and r.status='waiting' and p.status in ('joined','ready')
      and p.last_seen < now()-interval '5 minutes';
  -- host gone but someone is still there: that person becomes the host
  update rooms r set host_id=(
      select p.profile_id from room_players p where p.room_id=r.id and p.status in ('joined','ready') order by p.seat limit 1)
  where r.status='waiting'
    and not exists (select 1 from room_players h where h.room_id=r.id and h.profile_id=r.host_id and h.status in ('joined','ready'))
    and exists (select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready'));
  -- waiting rooms with nobody left: delete
  delete from rooms r where r.status='waiting'
    and not exists (select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready'));
  -- matches abandoned mid-way: void (records kept)
  update rooms r set status='void' where r.status in ('picking','playing') and not exists (
    select 1 from room_players p where p.room_id=r.id and p.status in ('joined','ready') and p.last_seen > now()-interval '10 minutes');
end $$;

create or replace function leave_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms; nxt uuid;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null then return; end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='waiting' then
    select profile_id into nxt from room_players where room_id=p_room and status in ('joined','ready') order by seat limit 1;
    if nxt is null then delete from rooms where id=p_room;
    elsif rm.host_id=auth.uid() then update rooms set host_id=nxt where id=p_room; end if;
  end if;
end $$;

create or replace function join_room(p_room uuid, p_password text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; n int; h text; sx int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into r from rooms where id=p_room;
  if r.id is null then raise exception 'room not found'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status='kicked') then raise exception 'kicked'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status in ('joined','ready')) then
    update room_players set last_seen=now() where room_id=r.id and profile_id=auth.uid(); return r.id; end if;
  if r.locked then
    select pw_hash into h from room_secrets where room_id=r.id;
    if p_password is null or crypt(p_password,h)<>h then raise exception 'wrong password'; end if;
  end if;
  select count(*) into n from room_players where room_id=r.id and status in ('joined','ready');
  if n>=2 or r.status<>'waiting' then raise exception 'room full'; end if;
  sx := case when exists(select 1 from room_players where room_id=r.id and seat=1 and status in ('joined','ready')) then 2 else 1 end;
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (r.id,auth.uid(),sx,'joined',now())
    on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r.id;
end $$;
grant execute on function cleanup_rooms(), leave_room(uuid), join_room(uuid,text) to authenticated;
