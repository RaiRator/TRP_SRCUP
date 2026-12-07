-- 디스코드 웹훅 주소를 등록합니다. <웹훅 주소> 를 채워서 실행하세요. (이 파일을 채팅·저장소에 올리지 마세요)
insert into app_secrets(key, value) values ('report_webhook', '<웹훅 주소>')
on conflict (key) do update set value = excluded.value;
