-- patch13: 경기 전체 제한 시간 하나로 통합(자선곡 대결도 두 곡 합산). Run AFTER patch12.sql.
create or replace function room_config(p_mode text, p_t1 int, p_t2 int, p_pick int) returns jsonb
language sql immutable as $$
  select jsonb_build_object('win_rule','sum',
    'song_count', case when p_mode='random' then 1 else 2 end,
    'time_limits_sec', jsonb_build_array(p_t1 + case when p_mode='pick' then p_t2 else 0 end),
    'pick_secs', p_pick) $$;

create or replace function pick_song(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs; total int; p1 uuid; p2 uuid; a room_picks; b room_picks;
begin
  select * into rm from rooms where id=p_room;
  if not in_room(p_room) or rm.status<>'picking' or now()>rm.pick_deadline_at then raise exception 'cannot pick'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff='ura' and s.ura is null then raise exception 'no ura'; end if;
  if p_diff='oni' and s.oni is null then raise exception 'no oni'; end if;
  insert into room_picks(room_id,profile_id,song_no,difficulty) values (p_room,auth.uid(),p_song,p_diff)
    on conflict (room_id,profile_id) do update set song_no=excluded.song_no, difficulty=excluded.difficulty;
  insert into events(room_id,type,actor) values (p_room,'picked',auth.uid());
  if (select count(*) from room_picks where room_id=p_room)=2 then
    select profile_id into p1 from room_players where room_id=p_room and seat=1;
    select profile_id into p2 from room_players where room_id=p_room and seat=2;
    select * into a from room_picks where room_id=p_room and profile_id=p1;
    select * into b from room_picks where room_id=p_room and profile_id=p2;
    select sum(x::int) into total from jsonb_array_elements_text(rm.config->'time_limits_sec') x;
    insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at) values
      (p_room,1,a.song_no,a.difficulty,p1,now(),now()+make_interval(secs=>total)),
      (p_room,2,b.song_no,b.difficulty,p2,now(),now()+make_interval(secs=>total));
    update rooms set status='playing' where id=p_room;
    insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',null,jsonb_build_object('ord',1,'song_no',a.song_no));
    insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',null,jsonb_build_object('ord',2,'song_no',b.song_no));
  end if;
end $$;
grant execute on function pick_song(uuid,int,text) to authenticated;
update rooms set config = room_config(mode, 300, 240, coalesce((config->>'pick_secs')::int,120)) || jsonb_build_object('diff', coalesce(config->>'diff','oni'), 'win', coalesce(config->>'win','score')) where status='waiting';
