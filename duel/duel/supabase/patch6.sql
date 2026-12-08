-- patch6: finish the match as soon as everyone has submitted. Run AFTER patch5.sql.
create or replace function submit_result(p_room uuid, p_ord int, p_photo text, p_score int, p_good int, p_ok int, p_ng int)
returns void language plpgsql security definer as $$
declare dl timestamptz; rm rooms; n_songs int; n_done int;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  select deadline_at into dl from room_songs where room_id=p_room and ord=p_ord;
  if dl is null or now() > dl then raise exception 'deadline passed'; end if;
  insert into submissions(room_id,ord,profile_id,photo_path,score,good,ok,ng)
  values (p_room,p_ord,auth.uid(),p_photo,p_score,p_good,p_ok,p_ng);
  insert into events(room_id,type,actor,payload) values (p_room,'submitted',auth.uid(),jsonb_build_object('ord',p_ord));
  select * into rm from rooms where id=p_room;
  select count(*) into n_songs from room_songs where room_id=p_room;
  select count(*) into n_done from (
    select ord from submissions where room_id=p_room group by ord
    having count(distinct profile_id) >= (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))
  ) t;
  if rm.status='playing' and n_songs >= coalesce((rm.config->>'song_count')::int,2) and n_done >= n_songs then
    update rooms set status='done' where id=p_room;
    insert into events(room_id,type) values (p_room,'finished');
  end if;
end $$;
grant execute on function submit_result(uuid,int,text,int,int,int,int) to authenticated;
