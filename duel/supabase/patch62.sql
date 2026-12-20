-- patch62: 랜덤 선곡 리롤을 전원 찬성 → 방장이 바로 가능하게. Run AFTER patch61.sql.
create or replace function host_reroll(p_room uuid) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms; cur room_songs; s record;
begin
  select * into rm from rooms where id = p_room;
  if rm.id is null or rm.status <> 'waiting' or rm.mode <> 'random' then raise exception 'cannot reroll'; end if;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  select * into cur from room_songs where room_id = p_room and deadline_at is null limit 1;
  if cur.song_no is null then raise exception 'no song'; end if;
  select * into s from pick_by_filter(room_filter(rm), cur.song_no);
  if s.song_no is null then raise exception 'no other song matches filter'; end if;
  update room_songs set song_no = s.song_no, difficulty = s.diff, revealed_at = now() where room_id = p_room and ord = cur.ord;
  delete from reroll_votes where room_id = p_room;
  insert into events(room_id, type, actor, payload) values (p_room, 'rerolled', auth.uid(), jsonb_build_object('song_no', s.song_no));
end $$;
grant execute on function host_reroll(uuid) to authenticated;
