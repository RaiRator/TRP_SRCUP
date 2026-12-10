-- patch42: 프로필 카드용 디스코드 아바타. patch41 이후 실행.
alter table profiles add column if not exists avatar_url text;

-- 본인 아바타 주소만 저장(디스코드 CDN 주소만 허용)
create or replace function set_avatar(p_url text) returns void
language plpgsql security definer as $$
begin
  if p_url is null or p_url !~ '^https://cdn\.discordapp\.com/[A-Za-z0-9/_.\-]+(\?[A-Za-z0-9=&_.\-]*)?$' or length(p_url)>300 then
    raise exception 'bad url';
  end if;
  update profiles set avatar_url=p_url where id=auth.uid() and avatar_url is distinct from p_url;
end $$;
grant execute on function set_avatar(text) to authenticated;
