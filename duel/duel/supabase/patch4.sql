-- patch4: admin user management. Run AFTER patch3.sql.
create policy sanctions_read on sanctions for select using (profile_id = auth.uid() or is_admin());

create or replace function admin_sanction(p_profile uuid, p_kind text, p_days int default 7, p_reason text default null)
returns void language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_kind not in ('warning','suspend','ban','lift') then raise exception 'bad kind'; end if;
  if p_profile = auth.uid() then raise exception 'cannot sanction yourself'; end if;
  if p_kind = 'lift' then
    update profiles set status='approved', suspended_until=null where id=p_profile;
  else
    insert into sanctions(profile_id,kind,reason,until)
    values (p_profile,p_kind,p_reason,case when p_kind='suspend' then now()+make_interval(days=>p_days) end);
    if p_kind='suspend' then update profiles set status='suspended', suspended_until=now()+make_interval(days=>p_days) where id=p_profile;
    elsif p_kind='ban' then update profiles set status='banned', suspended_until=null where id=p_profile; end if;
  end if;
end $$;

create or replace function admin_set_role(p_profile uuid, p_role text) returns void
language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  if p_role not in ('user','admin') then raise exception 'bad role'; end if;
  if p_profile = auth.uid() then raise exception 'cannot change your own role'; end if;
  update profiles set role=p_role where id=p_profile;
end $$;
grant execute on function admin_sanction(uuid,text,int,text), admin_set_role(uuid,text) to authenticated;
