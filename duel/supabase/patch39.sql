-- patch39: 디스코드 알림 메시지 현황판(인원 갱신 / 방이 사라지면 메시지 삭제). patch38 이후 실행.
-- 방이 삭제돼도 메시지 ID를 잃지 않도록 방과 별도 테이블에 보관합니다(서비스 롤 전용).
create table if not exists discord_msgs(
  room_id uuid primary key,
  msg_id text not null,
  sig text,
  created_at timestamptz default now()
);
alter table discord_msgs enable row level security;  -- 정책 없음 = 일반 사용자 접근 불가, Edge Function(service role)만 사용

-- (선택) 1분마다 서버가 스스로 정리: 아무도 접속해 있지 않아도 사라진 방의 메시지를 지웁니다.
-- Supabase 대시보드 > Database > Extensions 에서 pg_net 을 켠 뒤, 아래 <PROJECT_REF> 와 <ANON_KEY> 를 바꿔 실행하세요.
-- select cron.schedule('discord-sync','* * * * *', $$
--   select net.http_post(
--     url:='https://<PROJECT_REF>.supabase.co/functions/v1/notify-room',
--     headers:='{"Content-Type":"application/json","Authorization":"Bearer <ANON_KEY>"}'::jsonb,
--     body:='{"sync":true}'::jsonb) $$);
