-- 곡 정보 자동 동기화 (매일 새벽 4시 KST = 19:00 UTC). <CRON_SECRET 값>은 purge-photos와 같은 값.
select cron.schedule('sync-songs-daily', '0 19 * * *', $$
  select net.http_post(
    url := 'https://ejfdohqpytqadocbkorg.supabase.co/functions/v1/sync-songs',
    headers := jsonb_build_object('x-cron-secret', '<CRON_SECRET 값>')
  ) $$);
