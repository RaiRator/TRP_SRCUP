-- patch21: 랜덤 선곡 사이트와 같은 "곡 조건"(오니/우라, 레벨 1~10, 8·9·10렙 서열등급, 카테고리)을 방 설정으로. patch20 이후 실행.
-- 곡 조건은 rooms.config.filter 에 저장: {"pool":"oni|ura|any","levels":[..],"grades":{"8":[..],"9":[..],"10":[..]},"cats":[..]}
-- 비어 있는 항목 = 제한 없음.

-- 1) songs 확장 (서열등급은 sync-songs 를 다시 배포하고 한 번 실행하면 채워짐)
alter table songs add column if not exists oni_rank text;
alter table songs add column if not exists ura_rank text;
alter table songs add column if not exists cats text[];

-- 카테고리는 지금 있는 category 문자열에서 바로 채운다 (sync-songs 도 같은 규칙으로 채움)
update songs set cats = array(
  select v.k from (values
    ('남코오리지널', array['남코 오리지널','남코오리지널']),
    ('게임뮤직', array['게임 뮤직','게임뮤직']),
    ('보컬로이드', array['보컬로이드']),
    ('버라이어티', array['버라이어티']),
    ('동요', array['동요/키즈','동요','키즈']),
    ('애니메이션', array['애니메이션']),
    ('클래식', array['클래식']),
    ('팝', array['J-POP/POPS','J-POP','POPS','팝'])
  ) v(k, ls)
  where exists (select 1 from unnest(string_to_array(coalesce(songs.category,''), '/')) t where trim(t) = any(v.ls))
);

-- 2) 레벨/등급 통과 여부 (랜덤 선곡 사이트의 matchesDifficultyFilter 와 같은 규칙)
create or replace function filter_ok(lv int, rk text, cfg jsonb) returns boolean
language sql immutable as $$
  select coalesce(
    (jsonb_typeof(cfg->'levels') is distinct from 'array' or jsonb_array_length(cfg->'levels')=0 or (cfg->'levels') @> to_jsonb(lv))
    and (lv not in (8,9,10)
         or jsonb_typeof(cfg->'grades'->(lv::text)) is distinct from 'array'
         or jsonb_array_length(cfg->'grades'->(lv::text))=0
         or (cfg->'grades'->(lv::text)) @> to_jsonb(coalesce(nullif(rk,''),'등급없음'))),
    false)
$$;

-- 3) 조건에 맞는 (곡, 난이도) 후보
create or replace function filter_candidates(cfg jsonb, excl int default null) returns table(song_no int, diff text)
language sql stable security definer set search_path = public as $$
  with f as (select coalesce(cfg->>'pool','oni') as pool),
  c as (
    select s.song_no, 'oni'::text as d from songs s, f
      where s.oni is not null and f.pool in ('oni','any') and filter_ok(s.oni, s.oni_rank, cfg)
        and (jsonb_typeof(cfg->'cats') is distinct from 'array' or jsonb_array_length(cfg->'cats')=0
             or coalesce(s.cats,'{}') && array(select jsonb_array_elements_text(cfg->'cats')))
        and s.song_no is distinct from excl
    union all
    select s.song_no, 'ura' from songs s, f
      where s.ura is not null and f.pool in ('ura','any') and filter_ok(s.ura, s.ura_rank, cfg)
        and (jsonb_typeof(cfg->'cats') is distinct from 'array' or jsonb_array_length(cfg->'cats')=0
             or coalesce(s.cats,'{}') && array(select jsonb_array_elements_text(cfg->'cats')))
        and s.song_no is distinct from excl
  )
  select song_no, d from c
$$;

-- 한 곡 뽑기: 곡을 먼저 균등하게 고르고, 오니·우라 둘 다 조건에 맞으면 50:50
create or replace function pick_by_filter(cfg jsonb, excl int default null) returns table(song_no int, diff text)
language sql volatile security definer set search_path = public as $$
  select x.song_no, x.d from (
    select distinct on (c.song_no) c.song_no, c.diff as d from filter_candidates(cfg, excl) c order by c.song_no, random()
  ) x order by random() limit 1
$$;

-- 화면에 "조건에 맞는 곡 N곡" 을 보여주기 위한 개수
create or replace function count_filter(p_cfg jsonb) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct song_no)::int from filter_candidates(p_cfg, null)
$$;

-- 4) 방 조건 저장 (방장, 대기 중)
create or replace function set_filter(p_room uuid, p_filter jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms; g text;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if coalesce(p_filter->>'pool','oni') not in ('oni','ura','any') then raise exception 'bad pool'; end if;
  if (p_filter ? 'levels') and jsonb_typeof(p_filter->'levels')<>'array' then raise exception 'bad levels'; end if;
  if (p_filter ? 'cats') and jsonb_typeof(p_filter->'cats')<>'array' then raise exception 'bad cats'; end if;
  if (p_filter ? 'grades') and jsonb_typeof(p_filter->'grades')<>'object' then raise exception 'bad grades'; end if;
  if length(p_filter::text) > 2000 then raise exception 'filter too large'; end if;
  update rooms set config = config || jsonb_build_object('filter', p_filter) where id=p_room;
end $$;

-- 5) update_room: 설정을 저장해도 곡 조건이 지워지지 않게 (patch20 과 같고 filter 보존만 추가)
create or replace function update_room(p_room uuid, p_name text, p_mode text, p_password text default null,
  p_clear_password boolean default false, p_t1 int default 300, p_t2 int default 240, p_pick int default 120,
  p_diff text default null, p_win text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare rm rooms; nm text; keep_diff text; keep_win text; closed jsonb; keep_filter jsonb;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  if rm.status<>'waiting' then raise exception 'settings can only change while waiting'; end if;
  if p_mode not in ('random','free','pick') then raise exception 'bad mode'; end if;
  if p_t1 not between 30 and 3600 or p_t2 not between 30 and 3600 or p_pick not between 15 and 600 then raise exception 'bad time'; end if;
  if p_diff is not null and p_diff not in ('oni','any') then raise exception 'bad diff'; end if;
  if p_win is not null and p_win not in ('score','accuracy') then raise exception 'bad win rule'; end if;
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  closed := coalesce(rm.config->'closed','[]'::jsonb);
  if p_mode='pick' then
    if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))>2 then raise exception 'duel needs 2 players'; end if;
    closed := (select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(3,16) s);
  end if;
  keep_diff := coalesce(p_diff, rm.config->>'diff', 'oni');
  keep_win := coalesce(p_win, rm.config->>'win', 'score');
  keep_filter := coalesce(rm.config->'filter', '{}'::jsonb);
  update rooms set name=nm, mode=p_mode,
    config=room_config(p_mode,p_t1,p_t2,p_pick) || jsonb_build_object('diff',keep_diff,'win',keep_win,'closed',closed,'filter',keep_filter) where id=p_room;
  if p_clear_password then
    delete from room_secrets where room_id=p_room; update rooms set locked=false where id=p_room;
  elsif coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (p_room, crypt(p_password, gen_salt('bf')))
      on conflict (room_id) do update set pw_hash=excluded.pw_hash;
    update rooms set locked=true where id=p_room;
  end if;
  insert into events(room_id,type,actor) values (p_room,'settings_changed',auth.uid());
end $$;
grant execute on function update_room(uuid,text,text,text,boolean,int,int,int,text,text) to authenticated;

-- 6) 곡 뽑기 / 리롤이 방 조건을 따른다. 예전 방(조건 없음)은 config.diff 로 동작.
create or replace function room_filter(rm rooms) returns jsonb
language sql immutable as $$
  select case when rm.config ? 'filter' and rm.config->'filter' <> '{}'::jsonb then rm.config->'filter'
              else jsonb_build_object('pool', coalesce(rm.config->>'diff','oni')) end
$$;

create or replace function draw_song(p_room uuid, p_ord int) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms; s record;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() then raise exception 'host only'; end if;
  if rm.mode<>'random' then raise exception 'not random mode'; end if;
  if rm.status<>'waiting' then raise exception 'not waiting'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  if exists(select 1 from room_songs where room_id=p_room) then raise exception 'already drawn'; end if;
  select * into s from pick_by_filter(room_filter(rm), null);
  if s.song_no is null then raise exception 'no song matches filter'; end if;
  insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at)
  values (p_room,1,s.song_no,s.diff,null,now(),null);
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('ord',1,'song_no',s.song_no));
end $$;

create or replace function vote_reroll(p_room uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare rm rooms; cur room_songs; s record; n int; v int;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'waiting' or rm.mode<>'random' or not in_room(p_room) then raise exception 'cannot vote'; end if;
  select * into cur from room_songs where room_id=p_room and deadline_at is null limit 1;
  if cur.song_no is null then raise exception 'no song'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready')) then raise exception 'not a player'; end if;
  if p_on then
    insert into reroll_votes(room_id,profile_id) values (p_room,auth.uid()) on conflict do nothing;
    insert into events(room_id,type,actor) values (p_room,'reroll_vote',auth.uid());
  else delete from reroll_votes where room_id=p_room and profile_id=auth.uid(); return; end if;
  select count(*) into n from room_players where room_id=p_room and status in ('joined','ready');
  select count(*) into v from reroll_votes rv join room_players p on p.room_id=rv.room_id and p.profile_id=rv.profile_id and p.status in ('joined','ready') where rv.room_id=p_room;
  if n>=2 and v>=n then
    select * into s from pick_by_filter(room_filter(rm), cur.song_no);
    if s.song_no is null then
      delete from reroll_votes where room_id=p_room;
      raise exception 'no other song matches filter';
    end if;
    update room_songs set song_no=s.song_no, difficulty=s.diff, revealed_at=now() where room_id=p_room and ord=cur.ord;
    delete from reroll_votes where room_id=p_room;
    insert into events(room_id,type,actor,payload) values (p_room,'rerolled',auth.uid(),jsonb_build_object('song_no',s.song_no));
  end if;
end $$;

grant execute on function count_filter(jsonb), set_filter(uuid,jsonb), draw_song(uuid,int), vote_reroll(uuid,boolean) to authenticated;
-- 내부 함수는 직접 호출하지 못하게
revoke execute on function filter_candidates(jsonb,int), pick_by_filter(jsonb,int) from public, anon, authenticated;
