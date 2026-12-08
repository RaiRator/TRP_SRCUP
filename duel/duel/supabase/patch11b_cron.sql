-- 하루 한 번 purge-photos 호출. 먼저 Edge Function purge-photos 를 배포하고 Secret CRON_SECRET 을 등록하세요(Verify JWT 는 끕니다).
-- 아래 <CRON_SECRET 값> 을 채운 뒤 실행 (이 파일을 채팅·저장소에 올리지 마세요).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('purge-photos-daily', '0 18 * * *', $$
  select net.http_post(
    url := 'https://ejfdohqpytqadocbkorg.supabase.co/functions/v1/purge-photos',
    headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET 값>')
  ) $$);
