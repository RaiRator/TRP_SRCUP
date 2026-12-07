-- patch9: 마이페이지 기준 성적(스냅샷) 제출 + 운영진 승인. Run AFTER patch8.sql.
create or replace function can_view_photo(p_name text) returns boolean language sql stable security definer as $$
  select exists(select 1 from submissions s where s.photo_path = p_name and (in_room(s.room_id) or s.profile_id = auth.uid()))
         or exists(select 1 from hiroba_snapshots h where h.image_path = p_name and h.profile_id = auth.uid())
         or is_admin() $$;

create or replace function can_delete_photo(p_name text) returns boolean language sql stable security definer as $$
  select is_admin() and (
    (exists(select 1 from submissions s where s.photo_path = p_name)
      and not exists(select 1 from submissions s join reports r on r.room_id = s.room_id and r.status = 'open' where s.photo_path = p_name))
    or exists(select 1 from hiroba_snapshots h where h.image_path = p_name)) $$;

create or replace function submit_snapshot(p_nick text, p_dan text, p_title text, p_image text) returns uuid
language plpgsql security definer as $$
declare v uuid;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if coalesce(trim(p_nick),'') = '' then raise exception 'nickname required'; end if;
  if p_image is not null and (storage.foldername(p_image))[1] <> auth.uid()::text then raise exception 'bad path'; end if;
  delete from hiroba_snapshots where profile_id = auth.uid() and approved_by is null; -- replace pending one
  insert into hiroba_snapshots(profile_id,image_path,nickname,dan,title) values (auth.uid(),p_image,trim(p_nick),p_dan,p_title) returning id into v;
  return v;
end $$;

-- admin: approve (image already deleted from storage by the admin client) or reject
create or replace function review_snapshot(p_id uuid, p_approve boolean) returns void
language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_approve then
    update hiroba_snapshots set approved_by = auth.uid(), image_path = null where id = p_id;
  else
    delete from hiroba_snapshots where id = p_id;
  end if;
end $$;

grant execute on function submit_snapshot(text,text,text,text), review_snapshot(uuid,boolean), can_view_photo(text), can_delete_photo(text) to authenticated;
grant select on hiroba_snapshots to authenticated;
