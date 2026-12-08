-- patch11: 운영진이 확인하지 않은 사진은 업로드 30일 후 자동 삭제. Run AFTER patch10.sql.
create or replace function purgeable_photos() returns table(id uuid, photo_path text) language sql security definer as $$
  select s.id, s.photo_path from submissions s
  where s.photo_path is not null and s.purged_at is null and s.uploaded_at < now() - interval '30 days'
    and not exists (select 1 from reports r where r.room_id = s.room_id and r.status = 'open') $$;
revoke execute on function purgeable_photos(), mark_purged(uuid[]) from public, anon, authenticated;
grant execute on function purgeable_photos(), mark_purged(uuid[]) to service_role;
