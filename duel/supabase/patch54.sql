-- patch54: 주간 랭크 곡 임시 20곡 + 랭크 곡 수정 권한(rank_admin). Run AFTER patch52.sql.
alter table profiles add column if not exists rank_admin boolean not null default false;
update profiles set rank_admin = true where role = 'admin';   -- 현재 운영진은 모두 권한 보유

create or replace function can_edit_rank_pool() returns boolean language sql stable security definer as $$
  select exists(select 1 from profiles where id = auth.uid() and role = 'admin' and rank_admin) $$;

create or replace function admin_set_rank_pool(p_week date, p_items jsonb) returns void language plpgsql security definer as $$
declare i jsonb;
begin
  if not can_edit_rank_pool() then raise exception 'no rank pool permission'; end if;
  if extract(isodow from p_week) <> 1 then raise exception 'week must be a Monday'; end if;
  if jsonb_array_length(p_items) > 20 then raise exception 'too many songs'; end if;
  delete from rank_pool where week = p_week;
  for i in select * from jsonb_array_elements(p_items) loop
    if not exists(select 1 from songs where song_no = (i->>'song_no')::int) then raise exception 'unknown song %', i->>'song_no'; end if;
    insert into rank_pool(week, song_no, diff) values (p_week, (i->>'song_no')::int, i->>'diff') on conflict do nothing;
  end loop;
end $$;

-- 권한 부여/해제 (권한 보유자만)
create or replace function admin_set_rank_admin(p_profile uuid, p_on boolean) returns void language plpgsql security definer as $$
begin
  if not can_edit_rank_pool() then raise exception 'no rank pool permission'; end if;
  if p_profile = auth.uid() and not p_on then raise exception 'cannot remove yourself'; end if;
  update profiles set rank_admin = p_on where id = p_profile and role = 'admin';
end $$;
grant execute on function can_edit_rank_pool(), admin_set_rank_admin(uuid,boolean) to authenticated;

-- 임시 곡 목록: 이번 주, 오니 레벨 7~10 중 무작위 20곡 (이미 이번 주 목록이 있으면 건드리지 않음)
insert into rank_pool(week, song_no, diff)
select rank_week(), song_no, 'oni' from songs
where oni between 7 and 10 and not exists (select 1 from rank_pool where week = rank_week())
order by random() limit 20;
