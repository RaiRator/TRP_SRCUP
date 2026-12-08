-- patch27: 방장이 무효 처리(reset_room)하면 이전 제출 기록이 다음 라운드에 섞이던 문제 수정. patch26 이후 실행.
-- 기존 제출은 지우지 않고 ord를 음수로 바꿔 집계·제출 중복 검사에서 빼둔다(사진은 7일 뒤 자동 삭제되고 운영진이 볼 수 있음).
create or replace function reset_room(p_room uuid) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  update submissions set ord = -(ord * 1000000 + (extract(epoch from now())::bigint % 1000000)::int) where room_id=p_room and ord > 0;
  delete from room_songs where room_id=p_room;
  update rooms set status='waiting' where id=p_room;
end $$;
