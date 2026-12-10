-- patch40: 운영자 전용 더미봇(혼자 테스트용). patch39 이후 실행.
-- 더미는 로그인할 수 없는 고정 계정 5개(dummy1~5)이며, 방장이면서 운영자(role='admin')인 사람만 쓸 수 있습니다.
alter table profiles add column if not exists is_dummy boolean not null default false;

create or replace function _dummy_profile(p_n int) returns uuid
language plpgsql security definer as $$
declare did uuid := ('00000000-0000-4d00-8000-00000000000' || p_n)::uuid;
begin
  if not exists(select 1 from profiles where id=did) then
    insert into auth.users(id,aud,role,email,created_at,updated_at)
      values (did,'authenticated','authenticated','dummy'||p_n||'@dummy.invalid',now(),now()) on conflict (id) do nothing;
    insert into profiles(id,discord_id,display_name,status,is_dummy)
      values (did,'dummy:'||p_n,'🤖 더미'||p_n,'approved',true) on conflict (id) do nothing;
  end if;
  return did;
end $$;
revoke execute on function _dummy_profile(int) from public, anon, authenticated;

create or replace function _dummy_guard(p_room uuid) returns rooms
language plpgsql security definer as $$
declare r rooms;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  select * into r from rooms where id=p_room;
  if r.id is null or r.host_id is distinct from auth.uid() then raise exception 'host only'; end if;
  return r;
end $$;
revoke execute on function _dummy_guard(uuid) from public, anon, authenticated;

create or replace function add_dummy(p_room uuid) returns void
language plpgsql security definer as $$
declare r rooms; n int; did uuid; sx int; i int;
begin
  r := _dummy_guard(p_room);
  if r.status<>'waiting' then raise exception 'not now'; end if;
  for i in 1..5 loop
    if not exists(select 1 from room_players where room_id=p_room and profile_id=('00000000-0000-4d00-8000-00000000000' || i)::uuid and status in ('joined','ready')) then
      n := i; exit;
    end if;
  end loop;
  if n is null then raise exception 'too many dummies'; end if;
  did := ('00000000-0000-4d00-8000-00000000000' || n)::uuid;
  sx := free_seat(p_room);
  if sx is null then raise exception 'room full'; end if;
  perform _dummy_profile(n);
  insert into room_players(room_id,profile_id,seat,status,last_seen) values (p_room,did,sx,'ready',now())
    on conflict (room_id,profile_id) do update set status='ready', seat=excluded.seat, last_seen=now();
  insert into events(room_id,type,actor) values (p_room,'joined',did);
end $$;
grant execute on function add_dummy(uuid) to authenticated;

create or replace function remove_dummy(p_room uuid, p_target uuid) returns void
language plpgsql security definer as $$
declare r rooms;
begin
  r := _dummy_guard(p_room);
  if r.status<>'waiting' then raise exception 'not now'; end if;
  if not exists(select 1 from profiles where id=p_target and is_dummy) then raise exception 'not a dummy'; end if;
  update room_players set status='left' where room_id=p_room and profile_id=p_target;
  insert into events(room_id,type,actor) values (p_room,'left',p_target);
end $$;
grant execute on function remove_dummy(uuid,uuid) to authenticated;

-- 방장 화면이 3초마다 호출: 대기 중이면 더미가 준비, 플레이 중이면 더미가 랜덤 점수를 제출
create or replace function dummy_tick(p_room uuid) returns int
language plpgsql security definer as $$
declare r rooms; d record; s record; n int := 0; acc boolean; okv int; ngv int;
begin
  r := _dummy_guard(p_room);
  update room_players set last_seen=now() where room_id=p_room and status in ('joined','ready') and profile_id in (select id from profiles where is_dummy);
  if r.status='waiting' then
    for d in select profile_id from room_players where room_id=p_room and status='joined' and profile_id in (select id from profiles where is_dummy) loop
      update room_players set status='ready' where room_id=p_room and profile_id=d.profile_id;
      insert into events(room_id,type,actor) values (p_room,'ready_changed',d.profile_id);
      n := n+1;
    end loop;
  elsif r.status='playing' then
    acc := coalesce(r.config->>'win','score')='accuracy';
    for s in select ord from room_songs where room_id=p_room and ord>0 and deadline_at is not null and now()<deadline_at order by ord loop
      for d in select profile_id from room_players where room_id=p_room and status in ('joined','ready')
          and profile_id in (select id from profiles where is_dummy)
          and not exists(select 1 from submissions x where x.room_id=p_room and x.ord=s.ord and x.profile_id=room_players.profile_id) loop
        if random() < 0.3 then
          okv := 200 + floor(random()*600)::int; ngv := floor(random()*40)::int;
          insert into submissions(room_id,ord,profile_id,photo_path,score,good,ok,ng)
            values (p_room,s.ord,d.profile_id,null, case when acc then 0 else 700000 + floor(random()*500000)::int end, null, case when acc then okv end, case when acc then ngv end);
          insert into events(room_id,type,actor,payload) values (p_room,'submitted',d.profile_id,jsonb_build_object('ord',s.ord));
          n := n+1;
        end if;
      end loop;
    end loop;
    if n>0 then perform check_round_end(p_room); end if;
  end if;
  return n;
end $$;
grant execute on function dummy_tick(uuid) to authenticated;
