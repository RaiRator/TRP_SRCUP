-- patch18: 랜덤 선곡 미리 뽑기 + 전원 찬성 리롤 + 채팅. patch16 이후 실행.

-- 1) 리롤 투표
create table if not exists reroll_votes (
  room_id uuid references rooms on delete cascade,
  profile_id uuid references profiles,
  primary key (room_id, profile_id)
);
alter table reroll_votes enable row level security;
drop policy if exists rv_read on reroll_votes;
create policy rv_read on reroll_votes for select using (in_room(room_id) or is_admin());

-- 2) 곡 뽑기: 경기 시작 전에 미리 뽑아 둔다(타이머 시작 안 함)
create or replace function draw_song(p_room uuid, p_ord int) returns void
language plpgsql security definer as $$
declare s songs; rm rooms; d text;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() then raise exception 'host only'; end if;
  if rm.mode<>'random' then raise exception 'not random mode'; end if;
  if rm.status<>'waiting' then raise exception 'not waiting'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  if exists(select 1 from room_songs where room_id=p_room) then raise exception 'already drawn'; end if;
  select * into s from songs where oni is not null order by random() limit 1;
  d := 'oni';
  if coalesce(rm.config->>'diff','oni')='any' and s.ura is not null and random()<0.5 then d := 'ura'; end if;
  insert into room_songs(room_id,ord,song_no,difficulty,picked_by,revealed_at,deadline_at)
  values (p_room,1,s.song_no,d,null,now(),null);
  insert into events(room_id,type,actor,payload) values (p_room,'song_revealed',auth.uid(),jsonb_build_object('ord',1,'song_no',s.song_no));
end $$;

-- 3) 리롤 투표 (전원 찬성 시 곡 교체). p_on=false 면 투표 취소
create or replace function vote_reroll(p_room uuid, p_on boolean default true) returns void
language plpgsql security definer as $$
declare rm rooms; cur room_songs; s songs; d text; n int; v int;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'waiting' or not in_room(p_room) then raise exception 'cannot vote'; end if;
  select * into cur from room_songs where room_id=p_room and ord=1;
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
    update room_songs set song_no=s.song_no, difficulty=d, revealed_at=now() where room_id=p_room and ord=1;
    delete from reroll_votes where room_id=p_room;
    insert into events(room_id,type,actor,payload) values (p_room,'rerolled',auth.uid(),jsonb_build_object('song_no',s.song_no));
  end if;
end $$;

-- 4) 경기 시작 (방장). 이때부터 제한 시간이 흐른다
create or replace function start_play(p_room uuid) returns void
language plpgsql security definer as $$
declare rm rooms; lim int;
begin
  select * into rm from rooms where id=p_room;
  if rm.host_id<>auth.uid() or rm.status<>'waiting' then raise exception 'host only'; end if;
  if (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))<2 then raise exception 'need 2 players'; end if;
  if not exists(select 1 from room_songs where room_id=p_room and ord=1) then raise exception 'no song'; end if;
  lim := (rm.config->'time_limits_sec'->>0)::int;
  update room_songs set deadline_at=now()+make_interval(secs=>lim), revealed_at=now() where room_id=p_room and ord=1;
  delete from reroll_votes where room_id=p_room;
  update rooms set status='playing' where id=p_room;
  insert into events(room_id,type,actor) values (p_room,'game_started',auth.uid());
end $$;

-- 5) 방 설정이 바뀌면 미리 뽑은 곡·투표 초기화
create or replace function reset_preview() returns trigger language plpgsql security definer as $$
begin
  if old.status='waiting' and new.status='waiting' then
    delete from room_songs where room_id=new.id;
    delete from reroll_votes where room_id=new.id;
  end if;
  return new;
end $$;
drop trigger if exists rooms_reset_preview on rooms;
create trigger rooms_reset_preview after update of config, mode on rooms
  for each row when (old.config is distinct from new.config or old.mode is distinct from new.mode) execute function reset_preview();

-- 6) 채팅
create table if not exists messages (
  id bigserial primary key,
  room_id uuid not null references rooms on delete cascade,
  profile_id uuid not null references profiles,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists messages_room_idx on messages(room_id, id);
alter table messages enable row level security;
drop policy if exists msg_read on messages;
create policy msg_read on messages for select using (in_room(room_id) or is_admin());

create or replace function send_chat(p_room uuid, p_body text) returns void
language plpgsql security definer as $$
declare b text := btrim(coalesce(p_body,''));
begin
  if not can_play() or not in_room(p_room) then raise exception 'cannot chat'; end if;
  if char_length(b)=0 or char_length(b)>200 then raise exception 'bad length'; end if;
  if exists(select 1 from messages where room_id=p_room and profile_id=auth.uid() and created_at>now()-interval '1 second') then raise exception 'too fast'; end if;
  insert into messages(room_id,profile_id,body) values (p_room,auth.uid(),b);
end $$;
grant execute on function draw_song(uuid,int), vote_reroll(uuid,boolean), start_play(uuid), send_chat(uuid,text) to authenticated;
