-- patch20: 최대 16인 방, 일반 모드(방장이 곡을 1곡씩 고름), 슬롯 열기/닫기, 방장 이전.
-- patch19 이후 실행. 전적(승패) 대신 대전 내역만 보여줍니다(DB 변경 없음).

-- 1) 제약 풀기: 모드에 'free' 추가, 자리 번호 1~16
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid='rooms'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%mode%' loop
    execute format('alter table rooms drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint where conrelid='room_players'::regclass and contype in ('c','u') and pg_get_constraintdef(oid) ilike '%seat%' loop
    execute format('alter table room_players drop constraint %I', c.conname);
  end loop;
end $$;
alter table rooms add constraint rooms_mode_check check (mode in ('random','free','pick'));
alter table room_players add constraint room_players_seat_check check (seat between 1 and 16);

-- 2) 설정 기본값: free = 곡당 제한 시간, 라운드 수 제한 없음
create or replace function room_config(p_mode text, p_t1 int, p_t2 int, p_pick int) returns jsonb
language sql immutable as $$
  select jsonb_build_object('win_rule','sum',
    'song_count', case when p_mode='random' then 1 when p_mode='free' then 99 else 2 end,
    'time_limits_sec', jsonb_build_array(p_t1 + case when p_mode='pick' then p_t2 else 0 end),
    'pick_secs', p_pick) $$;

-- 3) 설정이 바뀌면 "미리 뽑아 둔 곡"만 초기화 (끝난 라운드는 보존). 슬롯(closed) 변경은 무시
create or replace function reset_preview() returns trigger language plpgsql security definer as $$
begin
  if old.status='waiting' and new.status='waiting' then
    delete from room_songs where room_id=new.id and deadline_at is null;
    delete from reroll_votes where room_id=new.id;
  end if;
  return new;
end $$;
drop trigger if exists rooms_reset_preview on rooms;
create trigger rooms_reset_preview after update of config, mode on rooms
  for each row when ((old.config - 'closed') is distinct from (new.config - 'closed') or old.mode is distinct from new.mode)
  execute function reset_preview();

-- 4) 빈 자리 찾기 (닫히지 않은 가장 낮은 번호)
create or replace function free_seat(p_room uuid) returns int language sql stable security definer as $$
  select min(s) from generate_series(1,16) s
  where s not in (select seat from room_players where room_id=p_room and status in ('joined','ready'))
    and s not in (select (v)::int from rooms r, jsonb_array_elements_text(coalesce(r.config->'closed','[]'::jsonb)) v where r.id=p_room) $$;

-- 5) 방 만들기: p_slots = 열어 둘 자리 수(2~16). 자선곡 듀얼은 2 고정
drop function if exists create_room(text, text, text);
create or replace function create_room(p_mode text, p_password text default null, p_name text default null, p_slots int default 2) returns rooms
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; c text; nm text; sl int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  if p_mode not in ('random','free','pick') then raise exception 'bad mode'; end if;
  c := upper(substr(md5(random()::text),1,5));
  nm := nullif(trim(coalesce(p_name,'')),'');
  if nm is not null and length(nm)>30 then raise exception 'name too long'; end if;
  sl := case when p_mode='pick' then 2 else greatest(2, least(coalesce(p_slots,2),16)) end;
  insert into rooms(code,host_id,mode,locked,name,config)
  values (c,auth.uid(),p_mode,coalesce(length(p_password),0)>0,nm,
    room_config(p_mode,300,240,120) || jsonb_build_object('closed', (select coalesce(jsonb_agg(s),'[]'::jsonb) from generate_series(sl+1,16) s)))
  returning * into r;
  if coalesce(length(p_password),0)>0 then
    insert into room_secrets(room_id,pw_hash) values (r.id, crypt(p_password, gen_salt('bf')));
  end if;
  insert into room_players(room_id,profile_id,seat) values (r.id,auth.uid(),1);
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r;
end $$;
grant execute on function create_room(text,text,text,int) to authenticated;

-- 6) 참가: 빈 자리가 있을 때만
create or replace function join_room(p_room uuid, p_password text default null) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare r rooms; h text; sx int;
begin
  if not can_play() then raise exception 'not approved'; end if;
  select * into r from rooms where id=p_room;
  if r.id is null then raise exception 'room not found'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status='kicked') then raise exception 'kicked'; end if;
  if exists(select 1 from room_players where room_id=r.id and profile_id=auth.uid() and status in ('joined','ready')) then
    update room_players set last_seen=now() where room_id=r.id and profile_id=auth.uid(); return r.id; end if;
  if r.locked then
    select pw_hash into h from room_secrets where room_id=r.id;
    if p_password is null or crypt(p_password,h)<>h then raise exception 'wrong password'; end if;
  end if;
  if r.status<>'waiting' then raise exception 'room full'; end if;
  sx := free_seat(r.id);
  if sx is null then raise exception 'room full'; end if;
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (r.id,auth.uid(),sx,'joined',now())
    on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (r.id,'joined',auth.uid());
  return r.id;
end $$;
grant execute on function join_room(uuid,text) to authenticated;

create or replace function join_rematch(p_old uuid) returns uuid
language plpgsql security definer as $$
declare old rooms; nr rooms; sx int;
begin
  select * into old from rooms where id=p_old;
  if old.id is null or old.next_room is null or not exists(select 1 from room_players where room_id=p_old and profile_id=auth.uid() and status in ('joined','ready')) then raise exception 'cannot join'; end if;
  select * into nr from rooms where id=old.next_room;
  if nr.id is null or nr.status<>'waiting' then raise exception 'room gone'; end if;
  if exists(select 1 from room_players where room_id=nr.id and profile_id=auth.uid() and status in ('joined','ready')) then return nr.id; end if;
  sx := free_seat(nr.id);
  if sx is null then raise exception 'room full'; end if;
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (nr.id,auth.uid(),sx,'joined',now())
    on conflict (room_id,profile_id) do update set status='joined', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (nr.id,'joined',auth.uid());
  return nr.id;
end $$;
grant execute on function join_rematch(uuid) to authenticated;

-- 7) 빈 슬롯 닫기/열기 (방장, 대기 중). 자리에 사람이 있으면 불가, 열린 자리는 최소 2개
create or replace function toggle_slot(p_room uuid, p_seat int) returns void
language plpgsql security definer as $$
declare rm rooms; cur jsonb; nxt jsonb;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if p_seat not between 1 and 16 then raise exception 'bad seat'; end if;
  if exists(select 1 from room_players where room_id=p_room and seat=p_seat and status in ('joined','ready')) then raise exception 'seat occupied'; end if;
  cur := coalesce(rm.config->'closed','[]'::jsonb);
  if cur @> to_jsonb(p_seat) then
    if rm.mode='pick' and p_seat>2 then raise exception 'duel is 2 players'; end if;
    nxt := (select coalesce(jsonb_agg(v),'[]'::jsonb) from jsonb_array_elements(cur) v where (v)::int<>p_seat);
  else
    nxt := cur || to_jsonb(p_seat);
    if 16 - jsonb_array_length(nxt) < 2 then raise exception 'need at least 2 slots'; end if;
  end if;
  update rooms set config=jsonb_set(config,'{closed}',nxt) where id=p_room;
end $$;

-- 8) 설정 저장 (슬롯 정보 보존, 모드 free 허용, 자선곡은 2인만)
create or replace function update_room(p_room uuid, p_name text, p_mode text, p_password text default null,
  p_clear_password boolean default false, p_t1 int default 300, p_t2 int default 240, p_pick int default 120,
  p_diff text default null, p_win text default null) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare rm rooms; nm text; keep_diff text; keep_win text; closed jsonb;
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
  update rooms set name=nm, mode=p_mode,
    config=room_config(p_mode,p_t1,p_t2,p_pick) || jsonb_build_object('diff',keep_diff,'win',keep_win,'closed',closed) where id=p_room;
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

-- 9) 나가기: 방장이 나가면 바로 아래 번호 참가자가 방장 (없으면 맨 위 번호). 혼자면 방 정리
create or replace function leave_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms; ms int; nxt uuid;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null then return; end if;
  select seat into ms from room_players where room_id=p_room and profile_id=auth.uid();
  if rm.host_id = auth.uid() then
    select profile_id into nxt from room_players
      where room_id=p_room and status in ('joined','ready') and profile_id<>auth.uid()
      order by (seat > coalesce(ms,0)) desc, seat limit 1;
    update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
    if nxt is not null then
      update rooms set host_id=nxt where id=p_room;
      insert into events(room_id,type,actor,payload) values (p_room,'host_transferred',auth.uid(),jsonb_build_object('to',nxt,'auto',true));
      return;
    end if;
    if rm.status in ('waiting','picking') then delete from rooms where id=p_room;
    elsif rm.status='playing' then update rooms set status='void', closed=true where id=p_room;
    else update rooms set closed=true where id=p_room; end if;
    return;
  end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='waiting' and not exists (select 1 from room_players where room_id=p_room and status in ('joined','ready')) then
    delete from rooms where id=p_room;
  end if;
end $$;

-- 10) 방 닫기(방장): 모두 로비로. 대기/선곡 중=삭제, 진행 중=무효, 종료/무효=닫힘 표시(기록 보존)
create or replace function close_room(p_room uuid) returns void language plpgsql security definer as $$
declare rm rooms;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.host_id<>auth.uid() then raise exception 'host only'; end if;
  if rm.status in ('waiting','picking') then delete from rooms where id=p_room; return; end if;
  update room_players set status='left' where room_id=p_room and profile_id=auth.uid();
  if rm.status='playing' then update rooms set status='void', closed=true where id=p_room;
  else update rooms set closed=true where id=p_room; end if;
  insert into events(room_id,type,actor) values (p_room,'host_left',auth.uid());
end $$;

-- 11) 리롤 투표: 미리 뽑은 곡(deadline 없음) 대상, 랜덤 선곡 전용
create or replace function vote_reroll(p_room uuid, p_on boolean default true) returns void
language plpgsql security definer as $$
declare rm rooms; cur room_songs; s songs; d text; n int; v int;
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
    select * into s from songs where oni is not null and song_no<>cur.song_no order by random() limit 1;
    d := 'oni';
    if coalesce(rm.config->>'diff','oni')='any' and s.ura is not null and random()<0.5 then d := 'ura'; end if;
    update room_songs set song_no=s.song_no, difficulty=d, revealed_at=now() where room_id=p_room and ord=cur.ord;
    delete from reroll_votes where room_id=p_room;
    insert into events(room_id,type,actor,payload) values (p_room,'rerolled',auth.uid(),jsonb_build_object('song_no',s.song_no));
  end if;
end $$;

-- 12) 경기 시작: 미리 뽑은/고른 곡의 타이머를 시작
create or replace function start_play(p_room uuid) returns void
language plpgsql security definer as $$
declare rm rooms; lim int; cur room_songs;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  select * into cur from room_songs where room_id=p_room and deadline_at is null limit 1;
  if cur.song_no is null then raise exception 'no song'; end if;
  lim := (rm.config->'time_limits_sec'->>0)::int;
  update room_songs set deadline_at=now()+make_interval(secs=>lim), revealed_at=now() where room_id=p_room and ord=cur.ord;
  delete from reroll_votes where room_id=p_room;
  update rooms set status='playing' where id=p_room;
  insert into events(room_id,type,actor) values (p_room,'game_started',auth.uid());
end $$;

-- 13) 일반 모드: 방장이 곡을 1곡씩 고른다 (이전 라운드가 끝난 뒤에만 다음 곡)
create or replace function set_song(p_room uuid, p_song int, p_diff text) returns void
language plpgsql security definer as $$
declare rm rooms; s songs; lastr room_songs; nxt int; pre room_songs;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.mode<>'free' then raise exception 'host only'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  select * into s from songs where song_no=p_song;
  if s.song_no is null then raise exception 'unknown song'; end if;
  if p_diff not in ('oni','ura') or (p_diff='ura' and s.ura is null) or (p_diff='oni' and s.oni is null) then raise exception 'bad difficulty'; end if;
  select * into pre from room_songs where room_id=p_room and deadline_at is null limit 1;
  if rm.status='playing' then
    select * into lastr from room_songs where room_id=p_room order by ord desc limit 1;
    if lastr.ord is not null and now() <= lastr.deadline_at and exists(
      select 1 from room_players p where p.room_id=p_room and p.status in ('joined','ready')
        and not exists(select 1 from submissions x where x.room_id=p_room and x.ord=lastr.ord and x.profile_id=p.profile_id)) then
      raise exception 'round not over';
    end if;
    update rooms set status='waiting' where id=p_room;
  elsif rm.status<>'waiting' then raise exception 'not now';
  end if;
  if pre.ord is not null then
    update room_songs set song_no=p_song, difficulty=p_diff, picked_by=auth.uid(), revealed_at=now() where room_id=p_room and ord=pre.ord;
  else
    select coalesce(max(ord),0)+1 into nxt from room_songs where room_id=p_room;
    if nxt>30 then raise exception 'too many rounds'; end if;
    insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at) values (p_room,nxt,p_song,p_diff,auth.uid(),now(),null);
  end if;
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('song_no',p_song));
end $$;

grant execute on function free_seat(uuid), toggle_slot(uuid,int), leave_room(uuid), close_room(uuid), vote_reroll(uuid,boolean), start_play(uuid), set_song(uuid,int,text) to authenticated;

-- 14) 경기 종료 시 미리 골라 둔(시작 안 한) 곡은 지운다
create or replace function finish_room(p_room uuid, p_void boolean) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  delete from room_songs where room_id=p_room and deadline_at is null;
  delete from reroll_votes where room_id=p_room;
  update rooms set status=case when p_void then 'void' else 'done' end where id=p_room;
  insert into events(room_id,type,actor) values (p_room,case when p_void then 'void' else 'finished' end,auth.uid());
end $$;
