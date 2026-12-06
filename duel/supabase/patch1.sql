-- patch1: songs table, room/profile functions, photo bucket. Run AFTER schema.sql.
create table if not exists songs (
  song_no int primary key, title text not null, title_ko text,
  category text, oni int, ura int
);
alter table songs enable row level security;
create policy songs_read on songs for select using (true);

create or replace function ensure_profile(p_discord_id text, p_name text, p_in_guild boolean)
returns profiles language plpgsql security definer as $$
declare r profiles;
begin
  if not p_in_guild then raise exception 'not a guild member'; end if;
  insert into profiles(id,discord_id,display_name,status)
  values (auth.uid(),p_discord_id,p_name,'approved')
  on conflict (id) do update set display_name=excluded.display_name, guild_checked_at=now()
  returning * into r;
  update profiles set guild_checked_at=now() where id=auth.uid();
  select * into r from profiles where id=auth.uid();
  return r;
end $$;

create or replace function create_room(p_mode text) returns rooms
language plpgsql security definer as $$
declare r rooms; c text;
begin
  if not exists(select 1 from profiles where id=auth.uid() and status='approved') then raise exception 'not approved'; end if;
  c := upper(substr(md5(random()::text),1,5));
  insert into rooms(code,host_id,mode) values (c,auth.uid(),p_mode) returning * into r;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),1);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r;
end $$;

create or replace function join_room(p_code text) returns uuid
language plpgsql security definer as $$
declare r rooms; n int;
begin
  if not exists(select 1 from profiles where id=auth.uid() and status='approved') then raise exception 'not approved'; end if;
  select * into r from rooms where code=upper(p_code);
  if r.id is null then raise exception 'room not found'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status<>'kicked') then return r.id; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status='kicked') then raise exception 'kicked'; end if;
  select count(*) into n from room_players where room_id=r.id and status in ('joined','ready');
  if n>=2 or r.status<>'waiting' then raise exception 'room full'; end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),2);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r.id;
end $$;

create or replace function kick_player(p_room uuid, p_target uuid) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  update room_players set status='kicked' where room_id=p_room and profile_id=p_target;
  insert into room_kicks(room_id,target_id,by_profile_id) values (p_room,p_target,auth.uid());
  insert into events(room_id,type,actor,payload) values (p_room,'kicked',auth.uid(),jsonb_build_object('target',p_target));
end $$;

-- server-side random draw; host starts each song
create or replace function draw_song(p_room uuid, p_ord int) returns void
language plpgsql security definer as $$
declare lim int; s songs; rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() then raise exception 'host only'; end if;
  if rm.mode<>'random' then raise exception 'not random mode'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  if p_ord>1 and not exists(select 1 from room_songs where room_id=p_room and ord=p_ord-1) then raise exception 'previous song missing'; end if;
  select * into s from songs where oni is not null order by random() limit 1;
  lim := (rm.config->'time_limits_sec'->>(p_ord-1))::int;
  insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at)
  values (p_room,p_ord,s.song_no,'oni',null,now(),now()+make_interval(secs=>lim));
  update rooms set status='playing' where id=p_room;
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('ord',p_ord,'song_no',s.song_no));
end $$;

create or replace function finish_room(p_room uuid, p_void boolean) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  update rooms set status=case when p_void then 'void' else 'done' end where id=p_room;
  insert into events(room_id,type,actor) values (p_room,case when p_void then 'void' else 'finished' end,auth.uid());
end $$;

create or replace function reset_room(p_room uuid) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  delete from room_songs where room_id=p_room;
  update rooms set status='waiting' where id=p_room;
end $$;

-- photo bucket (private); files must live under <uid>/...
insert into storage.buckets(id,name,public) values ('results','results',false) on conflict do nothing;
create policy results_insert on storage.objects for insert to authenticated
  with check (bucket_id='results' and (storage.foldername(name))[1]=auth.uid()::text);
create policy results_read on storage.objects for select to authenticated
  using (bucket_id='results' and ((storage.foldername(name))[1]=auth.uid()::text or is_admin()));
