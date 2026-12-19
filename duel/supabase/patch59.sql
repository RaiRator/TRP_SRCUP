-- patch59: 랭크 티어 아바타 테두리(프레임). 해금 = 랭크 최고 티어(배치 5판 이후), 선택은 본인. Run AFTER patch58.
alter table profiles add column if not exists rank_peak int not null default 0;     -- 배치(5판) 이후 도달한 최고 레이팅
alter table profiles add column if not exists frame_id text;
alter table profiles drop constraint if exists profiles_frame_chk;
alter table profiles add constraint profiles_frame_chk check (frame_id is null or frame_id in ('bronze','silver','gold','platinum','diamond','master'));

-- 최고 레이팅 자동 갱신 (랭크 함수를 건드리지 않음)
create or replace function _rank_peak_trg() returns trigger language plpgsql as $$
begin
  if new.rank_games >= 5 and new.rating > coalesce(old.rank_peak, 0) then new.rank_peak := new.rating; end if;
  return new;
end $$;
drop trigger if exists rank_peak_trg on profiles;
create trigger rank_peak_trg before update of rating, rank_games on profiles for each row execute function _rank_peak_trg();
update profiles set rank_peak = rating where rank_games >= 5 and rank_peak < rating;

-- 티어 해금 기준 (js/titles 의 rank.html TIERS 와 동일)
create or replace function _frames_for(p_peak int, p_games int) returns text[] language sql immutable as $$
  select case when p_games < 5 and p_peak <= 0 then '{}'::text[] else array_remove(array[
    'bronze',
    case when p_peak >= 1350 then 'silver' end,
    case when p_peak >= 1500 then 'gold' end,
    case when p_peak >= 1650 then 'platinum' end,
    case when p_peak >= 1800 then 'diamond' end,
    case when p_peak >= 1950 then 'master' end], null) end
$$;

create or replace function my_frames() returns jsonb language sql stable security definer as $$
  select jsonb_build_object('unlocked', to_jsonb(_frames_for(p.rank_peak, p.rank_games)), 'equipped', p.frame_id, 'peak', p.rank_peak)
  from profiles p where p.id = auth.uid()
$$;

create or replace function set_frame(p_id text) returns text language plpgsql security definer as $$
declare p profiles;
begin
  select * into p from profiles where id = auth.uid();
  if p_id is not null and not (p_id = any(_frames_for(p.rank_peak, p.rank_games))) then raise exception 'frame locked'; end if;
  update profiles set frame_id = p_id where id = auth.uid();
  return p_id;
end $$;
grant execute on function my_frames(), set_frame(text) to authenticated;
