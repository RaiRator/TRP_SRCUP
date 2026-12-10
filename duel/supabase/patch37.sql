-- patch37: 기권 + 경기 종료 시 결과만 남기고 바로 대기방으로. patch36 이후 실행.
alter table rooms add column if not exists last_result jsonb;
alter table submissions add column if not exists forfeit boolean not null default false;

-- 끝난 경기를 기록 방(보관용)으로 옮기고, 원래 방은 결과 요약만 남긴 채 대기 상태로 되돌린다
create or replace function archive_done(p_room uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare old rooms; ar rooms; pr room_players; snap jsonb;
begin
  select * into old from rooms where id=p_room for update;
  if old.id is null or old.status<>'done' or old.closed then return; end if;
  ar := old;
  ar.id := gen_random_uuid();
  ar.code := upper(substr(md5(random()::text),1,5));
  ar.closed := true; ar.next_room := null; ar.series := coalesce(old.series, old.id); ar.last_result := null;
  snap := jsonb_build_object('arch', ar.id, 'at', now(), 'mode', old.mode, 'win', coalesce(old.config->>'win','score'),
    'players', coalesce((select jsonb_agg(jsonb_build_object('id',p.profile_id,'name',pf.display_name) order by p.seat)
                from room_players p join profiles pf on pf.id=p.profile_id where p.room_id=old.id and p.status in ('joined','ready')),'[]'::jsonb),
    'songs', coalesce((select jsonb_agg(jsonb_build_object('ord',s.ord,'no',s.song_no,'diff',s.difficulty,'by',s.picked_by) order by s.ord)
                from room_songs s where s.room_id=old.id and s.deadline_at is not null),'[]'::jsonb),
    'subs', coalesce((select jsonb_agg(jsonb_build_object('ord',x.ord,'pid',x.profile_id,'score',x.score,'ok',x.ok,'ng',x.ng,'ff',x.forfeit))
                from submissions x where x.room_id=old.id and x.ord>0),'[]'::jsonb));
  insert into rooms values (ar.*);
  update room_songs  set room_id=ar.id where room_id=old.id;
  update submissions set room_id=ar.id where room_id=old.id;
  update reports     set room_id=ar.id where room_id=old.id;
  begin update room_picks set room_id=ar.id where room_id=old.id; exception when undefined_table then null; end;
  for pr in select * from room_players where room_id=old.id loop
    pr.room_id := ar.id; insert into room_players values (pr.*);
  end loop;
  delete from reroll_votes where room_id=old.id;
  update room_players set status='joined' where room_id=old.id and status='ready';
  update rooms set status='waiting', forfeit_by=null, pick_deadline_at=null, next_room=null, last_result=snap where id=old.id;
  insert into events(room_id,type) values (old.id,'match_archived');
end $$;
revoke execute on function archive_done(uuid) from public, anon, authenticated;

-- 제출/기권 직후 라운드·경기 종료 판정
create or replace function check_round_end(p_room uuid) returns void
language plpgsql security definer as $$
declare rm rooms; n_songs int; n_done int;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'playing' then return; end if;
  select count(*) into n_songs from room_songs where room_id=p_room;
  select count(*) into n_done from (
    select ord from submissions where room_id=p_room and ord>0 group by ord
    having count(distinct profile_id) >= (select count(*) from room_players where room_id=p_room and status in ('joined','ready'))
  ) t;
  if n_songs >= coalesce((rm.config->>'song_count')::int,2) and n_done >= n_songs then
    update rooms set status='done' where id=p_room;
    insert into events(room_id,type) values (p_room,'finished');
    perform archive_done(p_room);
  elsif rm.mode in ('free','queue') then
    perform round_advance(p_room);
  end if;
end $$;
revoke execute on function check_round_end(uuid) from public, anon, authenticated;

create or replace function submit_result(p_room uuid, p_ord int, p_photo text, p_score int, p_good int, p_ok int, p_ng int)
returns void language plpgsql security definer as $$
declare dl timestamptz;
begin
  if not in_room(p_room) then raise exception 'not in room'; end if;
  if exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status='spectator') then raise exception 'spectator'; end if;
  select deadline_at into dl from room_songs where room_id=p_room and ord=p_ord;
  if dl is null or now() > dl then raise exception 'deadline passed'; end if;
  insert into submissions(room_id,ord,profile_id,photo_path,score,good,ok,ng)
  values (p_room,p_ord,auth.uid(),p_photo,p_score,p_good,p_ok,p_ng);
  insert into events(room_id,type,actor,payload) values (p_room,'submitted',auth.uid(),jsonb_build_object('ord',p_ord));
  perform check_round_end(p_room);
end $$;
grant execute on function submit_result(uuid,int,text,int,int,int,int) to authenticated;

-- 기권: 아직 제출하지 않은 진행 중인 곡을 모두 포기 (순위에서 맨 뒤, 점수 없음)
create or replace function forfeit_round(p_room uuid) returns void
language plpgsql security definer as $$
declare rm rooms; s room_songs; n int := 0;
begin
  select * into rm from rooms where id=p_room;
  if rm.id is null or rm.status<>'playing' then raise exception 'not now'; end if;
  if not exists(select 1 from room_players where room_id=p_room and profile_id=auth.uid() and status in ('joined','ready')) then raise exception 'not a player'; end if;
  for s in select * from room_songs where room_id=p_room and deadline_at is not null and now() <= deadline_at
           and not exists(select 1 from submissions x where x.room_id=p_room and x.ord=room_songs.ord and x.profile_id=auth.uid()) loop
    insert into submissions(room_id,ord,profile_id,photo_path,score,forfeit) values (p_room,s.ord,auth.uid(),null,0,true);
    n := n + 1;
  end loop;
  if n=0 then raise exception 'nothing to forfeit'; end if;
  insert into events(room_id,type,actor) values (p_room,'forfeited',auth.uid());
  perform check_round_end(p_room);
end $$;
grant execute on function forfeit_round(uuid) to authenticated;

-- 방장이 "경기 종료하고 결과 확정"을 누르면 바로 보관 + 대기 상태로
create or replace function finish_room(p_room uuid, p_void boolean) returns void
language plpgsql security definer as $$
begin
  if not exists(select 1 from rooms where id=p_room and host_id=auth.uid()) then raise exception 'host only'; end if;
  delete from room_songs where room_id=p_room and deadline_at is null;
  delete from reroll_votes where room_id=p_room;
  update rooms set status=case when p_void then 'void' else 'done' end where id=p_room;
  insert into events(room_id,type,actor) values (p_room,case when p_void then 'void' else 'finished' end,auth.uid());
  if not p_void then perform archive_done(p_room); end if;
end $$;
grant execute on function finish_room(uuid,boolean) to authenticated;

-- 대전 내역: 기권 표시(ff), 관전자는 참가자에서 제외
create or replace function public_matches(p_limit int default 30) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not can_play() then raise exception 'not approved'; end if;
  return coalesce((select jsonb_agg(m order by (m->>'at') desc) from (
    select jsonb_build_object(
      'id', r.id, 'series', coalesce(r.series, r.id), 'name', r.name, 'mode', r.mode, 'win', coalesce(r.config->>'win','score'), 'n', coalesce((r.config->>'song_count')::int, 2),
      'at', coalesce((select max(x.uploaded_at) from submissions x where x.room_id = r.id and x.ord > 0), r.created_at),
      'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.profile_id, 'name', pr.display_name) order by p.seat), '[]') from room_players p join profiles pr on pr.id = p.profile_id where p.room_id = r.id and p.status not in ('kicked','spectator')),
      'songs', (select coalesce(jsonb_agg(jsonb_build_object('ord', s.ord, 'no', s.song_no, 'diff', s.difficulty, 'by', s.picked_by) order by s.ord), '[]') from room_songs s where s.room_id = r.id),
      'subs', (select coalesce(jsonb_agg(jsonb_build_object('ord', x.ord, 'pid', x.profile_id, 'score', x.score, 'good', x.good, 'ok', x.ok, 'ng', x.ng, 'ff', x.forfeit)), '[]') from submissions x where x.room_id = r.id)
    ) as m
    from rooms r where r.status = 'done' order by coalesce((select max(x.uploaded_at) from submissions x where x.room_id = r.id and x.ord > 0), r.created_at) desc limit greatest(1, least(p_limit, 100))
  ) t), '[]'::jsonb);
end $$;
grant execute on function public_matches(int) to authenticated;
