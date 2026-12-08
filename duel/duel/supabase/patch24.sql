-- patch24: 방장이 "계속하기"를 누르면 방에 있던 모두가 같은 설정의 새 대기실로 함께 이동. patch23 이후 실행.
-- 지난 경기 기록은 옛 방에 그대로 남는다. 자리 번호는 옛 순서대로 다시 배정.
create or replace function rematch_room(p_room uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare old rooms; nr rooms; h text; pr record; sx int;
begin
  select * into old from rooms where id=p_room;
  if old.id is null or old.host_id<>auth.uid() or old.status not in ('done','void') or old.closed then raise exception 'cannot rematch'; end if;
  if old.next_room is not null then return old.next_room; end if;
  select * into nr from create_room(old.mode, null, old.name);
  update rooms set config=old.config, locked=old.locked where id=nr.id;
  select pw_hash into h from room_secrets where room_id=old.id;
  if h is not null then insert into room_secrets(room_id,pw_hash) values (nr.id,h) on conflict (room_id) do update set pw_hash=excluded.pw_hash; end if;
  for pr in select profile_id from room_players where room_id=old.id and status in ('joined','ready') and profile_id<>auth.uid() order by seat loop
    sx := free_seat(nr.id);
    exit when sx is null;
    insert into room_players(room_id,profile_id,seat,status,last_seen) values (nr.id,pr.profile_id,sx,'joined',now())
      on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  end loop;
  update rooms set next_room=nr.id where id=old.id;
  return nr.id;
end $$;
grant execute on function rematch_room(uuid) to authenticated;
