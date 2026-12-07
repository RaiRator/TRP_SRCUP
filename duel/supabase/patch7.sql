-- patch7: participants can view each other's result photos, 랜덤 선곡 difficulty setting, server-side guild check support.
-- Run AFTER patch6.sql.

-- 1) photos: room participants (and admins, and the uploader) can read
create or replace function can_view_photo(p_name text) returns boolean language sql stable security definer as $$
  select exists(select 1 from submissions s where s.photo_path = p_name and (in_room(s.room_id) or s.profile_id = auth.uid()))
         or is_admin() $$;
drop policy if exists results_read on storage.objects;
create policy results_read on storage.objects for select to authenticated
  using (bucket_id='results' and can_view_photo(name));
grant execute on function can_view_photo(text) to authenticated;

-- 2) 랜덤 선곡 difficulty: config.diff = 'oni' (default) | 'any' (우라가 있는 곡은 우라도 후보)
drop function if exists update_room(uuid,text,text,text,boolean,int,int,int);
create or replace function update_room(p_room uuid, p_name text, p_mode text, p_password text default null,
  p_clear_password boolean default false, p_t1 int default 300, p_t2 int default 240, p_pick int default 120, p_diff text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare rm rooms; nm text; keep_diff text;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if p_mode not in ('random','pick') then raise exception 'bad mode'; end if;
  if p_t1 not between 30 and 3600 or p_t2 not between 30 and 3600 or p_pick not between 15 and 600 then raise exception 'bad time'; end if;
  if p_diff is not null and p_diff not in ('oni','any') then raise exception 'bad diff'; end if;
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  keep_diff := coalesce(p_diff, rm.config->>'diff', 'oni');
  update rooms set name=nm, mode=p_mode, config=room_config(p_mode,p_t1,p_t2,p_pick) || jsonb_build_object('diff',keep_diff) where id=p_room;
  if p_clear_password then
    delete from room_secrets where room_id=p_room; update rooms set locked=false where id=p_room;
  elsif coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (p_room, crypt(p_password, gen_salt('bf')))
      on conflict (room_id) do update set pw_hash=excluded.pw_hash;
    update rooms set locked=true where id=p_room;
  end if;
  insert into events(room_id,type,actor) values (p_room,'settings_changed',auth.uid());
end $$;
grant execute on function update_room(uuid,text,text,text,boolean,int,int,int,text) to authenticated;

create or replace function draw_song(p_room uuid, p_ord int) returns void
language plpgsql security definer as $$
declare lim int; s songs; rm rooms; d text;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() then raise exception 'host only'; end if;
  if rm.mode<>'random' then raise exception 'not random mode'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  if p_ord>1 and not exists(select 1 from room_songs where room_id=p_room and ord=p_ord-1) then raise exception 'previous song missing'; end if;
  select * into s from songs where oni is not null order by random() limit 1;
  d := 'oni';
  if coalesce(rm.config->>'diff','oni')='any' and s.ura is not null and random()<0.5 then d := 'ura'; end if;
  lim := (rm.config->'time_limits_sec'->>(p_ord-1))::int;
  insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at)
  values (p_room,p_ord,s.song_no,d,null,now(),now()+make_interval(secs=>lim));
  update rooms set status='playing' where id=p_room;
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('ord',p_ord,'song_no',s.song_no));
end $$;

-- 3) server-side guild verification (used by the verify-guild edge function)
create or replace function register_profile(p_uid uuid, p_discord_id text, p_name text) returns profiles
language plpgsql security definer as $$
declare r profiles;
begin
  insert into profiles(id,discord_id,display_name,status) values (p_uid,p_discord_id,p_name,'approved')
  on conflict (id) do update set display_name=excluded.display_name, guild_checked_at=now();
  update profiles set status='approved', suspended_until=null
    where id=p_uid and status='suspended' and suspended_until is not null and suspended_until<now();
  select * into r from profiles where id=p_uid;
  return r;
end $$;
revoke execute on function register_profile(uuid,text,text) from public, anon, authenticated;
grant execute on function register_profile(uuid,text,text) to service_role;
