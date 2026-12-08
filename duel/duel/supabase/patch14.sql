-- patch14: 새 신고가 들어오면 운영진 디스코드 채널에 알림. Run AFTER patch13.sql.
create extension if not exists pg_net;

create table if not exists app_secrets (key text primary key, value text not null);
alter table app_secrets enable row level security;           -- 정책 없음 = 클라이언트에서 접근 불가
revoke all on app_secrets from anon, authenticated;

create or replace function notify_report() returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare url text; rc text; a text; b text; msg text;
begin
  begin
    select value into url from app_secrets where key = 'report_webhook';
    if url is null then return new; end if;
    select code into rc from rooms where id = new.room_id;
    select display_name into a from profiles where id = new.reporter_id;
    select display_name into b from profiles where id = new.target_id;
    msg := '🚨 새 신고 접수 · 방 ' || coalesce(rc,'?') || E'\n' || coalesce(a,'?') || ' → ' || coalesce(b,'?')
        || E'\n사유: ' || left(coalesce(new.reason,''), 200)
        || E'\n처리: https://rairator.github.io/TRP_SRCUP/duel/admin.html';
    perform net.http_post(url := url, body := jsonb_build_object('content', msg, 'allowed_mentions', jsonb_build_object('parse', jsonb_build_array())),
                          headers := jsonb_build_object('Content-Type', 'application/json'));
  exception when others then null;   -- 알림 실패가 신고 접수를 막지 않게
  end;
  return new;
end $$;
drop trigger if exists trg_notify_report on reports;
create trigger trg_notify_report after insert on reports for each row execute function notify_report();
