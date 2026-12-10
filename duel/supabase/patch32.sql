-- patch32: 영어 곡명 + 수록 환경(NAC 아케이드 / DF 동더풀 / NS2 스위치2) 필터. patch31 이후 실행.
-- 이후 sync-songs 함수를 다시 배포하고 한 번 실행하면 시트의 L·M 열이 채워집니다.
alter table songs add column if not exists title_en text;
alter table songs add column if not exists platforms text[];

-- 곡 조건 filter.plat = ["NAC","DF","NS2"] 중 하나라도 수록된 곡만 (비어 있으면 제한 없음, 수록 정보가 비어 있는 곡은 통과)
create or replace function plat_ok(pl text[], cfg jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(cfg->'plat') is distinct from 'array' or jsonb_array_length(cfg->'plat')=0
      or coalesce(array_length(pl,1),0)=0
      or pl && array(select jsonb_array_elements_text(cfg->'plat'))
$$;

create or replace function filter_candidates(cfg jsonb, excl int default null) returns table(song_no int, diff text)
language sql stable security definer set search_path = public as $$
  with f as (select coalesce(cfg->>'pool','oni') as pool),
  c as (
    select s.song_no, 'oni'::text as d from songs s, f
      where s.oni is not null and f.pool in ('oni','any') and filter_ok(s.oni, s.oni_rank, cfg)
        and (jsonb_typeof(cfg->'cats') is distinct from 'array' or jsonb_array_length(cfg->'cats')=0
             or coalesce(s.cats,'{}') && array(select jsonb_array_elements_text(cfg->'cats')))
        and plat_ok(s.platforms, cfg)
        and s.song_no is distinct from excl
    union all
    select s.song_no, 'ura' from songs s, f
      where s.ura is not null and f.pool in ('ura','any') and filter_ok(s.ura, s.ura_rank, cfg)
        and (jsonb_typeof(cfg->'cats') is distinct from 'array' or jsonb_array_length(cfg->'cats')=0
             or coalesce(s.cats,'{}') && array(select jsonb_array_elements_text(cfg->'cats')))
        and plat_ok(s.platforms, cfg)
        and s.song_no is distinct from excl
  )
  select song_no, d from c
$$;

create or replace function set_filter(p_room uuid, p_filter jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if coalesce(p_filter->>'pool','oni') not in ('oni','ura','any') then raise exception 'bad pool'; end if;
  if (p_filter ? 'levels') and jsonb_typeof(p_filter->'levels')<>'array' then raise exception 'bad levels'; end if;
  if (p_filter ? 'cats') and jsonb_typeof(p_filter->'cats')<>'array' then raise exception 'bad cats'; end if;
  if (p_filter ? 'plat') and jsonb_typeof(p_filter->'plat')<>'array' then raise exception 'bad plat'; end if;
  if (p_filter ? 'grades') and jsonb_typeof(p_filter->'grades')<>'object' then raise exception 'bad grades'; end if;
  if length(p_filter::text) > 2000 then raise exception 'filter too large'; end if;
  update rooms set config = config || jsonb_build_object('filter', p_filter) where id=p_room;
end $$;
