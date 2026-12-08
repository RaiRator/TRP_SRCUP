-- patch3: room name, 랜덤 선곡 = 단판, host-editable room settings. Run AFTER patch2.sql.
alter table rooms add column if not exists name text;

create or replace function room_config(p_mode text, p_t1 int, p_t2 int, p_pick int) returns jsonb
language sql immutable as $$
  select jsonb_build_object('win_rule','sum',
    'song_count', case when p_mode='random' then 1 else 2 end,
    'time_limits_sec', case when p_mode='random' then jsonb_build_array(p_t1) else jsonb_build_array(p_t1,p_t2) end,
    'pick_secs', p_pick) $$;

drop function if exists create_room(text, text);
create or replace function create_room(p_mode text, p_password text default null, p_name text default null) returns rooms
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; c text; nm text;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if p_mode not in ('random','pick') then raise exception 'bad mode'; end if;
  c := upper(substr(md5(random()::text),1,5));
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  insert into rooms(code,host_id,mode,locked,name,config)
  values (c,auth.uid(),p_mode,coalesce(length(p_password),0)>0,nm,room_config(p_mode,300,240,120)) returning * into r;
  if coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (r.id, crypt(p_password, gen_salt('bf')));
  end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),1);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r;
end $$;

create or replace function update_room(p_room uuid, p_name text, p_mode text, p_password text default null,
  p_clear_password boolean default false, p_t1 int default 300, p_t2 int default 240, p_pick int default 120) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare rm rooms; nm text;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if p_mode not in ('random','pick') then raise exception 'bad mode'; end if;
  if p_t1 not between 30 and 3600 or p_t2 not between 30 and 3600 or p_pick not between 15 and 600 then raise exception 'bad time'; end if;
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  update rooms set name=nm, mode=p_mode, config=room_config(p_mode,p_t1,p_t2,p_pick) where id=p_room;
  if p_clear_password then
    delete from room_secrets where room_id=p_room; update rooms set locked=false where id=p_room;
  elsif coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (p_room, crypt(p_password, gen_salt('bf')))
      on conflict (room_id) do update set pw_hash=excluded.pw_hash;
    update rooms set locked=true where id=p_room;
  end if;
  insert into events(room_id,type,actor) values (p_room,'settings_changed',auth.uid());
end $$;
grant execute on function create_room(text,text,text), update_room(uuid,text,text,text,boolean,int,int,int), room_config(text,int,int,int) to authenticated;

-- existing waiting random rooms become single-song
update rooms set config=room_config(mode,300,240,120) where status='waiting';
