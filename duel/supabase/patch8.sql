-- patch8: result photos are destroyed when an admin confirms them (not after 24h). Run AFTER patch7.sql.
-- An admin may delete a photo only if its room has no open report.
create or replace function can_delete_photo(p_name text) returns boolean language sql stable security definer as $$
  select is_admin() and exists(select 1 from submissions s where s.photo_path = p_name)
    and not exists(select 1 from submissions s join reports r on r.room_id = s.room_id and r.status = 'open' where s.photo_path = p_name) $$;
drop policy if exists results_admin_delete on storage.objects;
create policy results_admin_delete on storage.objects for delete to authenticated
  using (bucket_id='results' and can_delete_photo(name));
grant execute on function can_delete_photo(text) to authenticated;

create or replace function review_submission(p_id uuid) returns void language plpgsql security definer as $$
declare rm uuid;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select room_id into rm from submissions where id=p_id;
  if exists(select 1 from reports where room_id=rm and status='open') then raise exception 'open report in this room'; end if;
  update submissions set reviewed_at=now(), purged_at=now(), photo_path=null where id=p_id;
end $$;

-- the 24h purge job is no longer used
create or replace function purgeable_photos() returns table(id uuid, photo_path text) language sql security definer as $$
  select null::uuid, null::text where false $$;
