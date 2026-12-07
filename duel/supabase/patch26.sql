-- patch26: 사진은 올린 지 7일 뒤 자동 삭제. 운영진은 저장된 사진을 훑어보고 바로 삭제할 수 있다. patch25 이후 실행.
-- 신고 처리 중인 방의 사진은 처리가 끝날 때까지 자동 삭제에서 제외(증거 보관). 운영진의 수동 삭제는 언제든 가능.

create or replace function purgeable_photos() returns table(id uuid, photo_path text) language sql security definer as $$
  select s.id, s.photo_path from submissions s
  where s.photo_path is not null and s.purged_at is null and s.uploaded_at < now() - interval '7 days'
    and not exists (select 1 from reports r where r.room_id = s.room_id and r.status = 'open') $$;
revoke execute on function purgeable_photos() from public, anon, authenticated;
grant execute on function purgeable_photos() to service_role;

-- 운영진은 신고 여부와 관계없이 사진 파일을 지울 수 있다
create or replace function can_delete_photo(p_name text) returns boolean language sql stable security definer as $$
  select is_admin() and exists(select 1 from submissions s where s.photo_path = p_name) $$;
grant execute on function can_delete_photo(text) to authenticated;

-- 파일을 지운 뒤 기록에서 사진을 비운다(점수 기록은 그대로)
create or replace function admin_purge_submission(p_id uuid) returns void language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update submissions set purged_at=now(), photo_path=null, reviewed_at=coalesce(reviewed_at, now()), delete_after=null where id=p_id;
end $$;
grant execute on function admin_purge_submission(uuid) to authenticated;
