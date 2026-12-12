-- 비속어 필터: 채팅·방 이름에 들어간 금칙어를 서버에서 ***로 바꿔 저장
create table if not exists bad_words(word text primary key, wb boolean not null default false);
alter table bad_words enable row level security;   -- 정책 없음 = 일반 사용자 접근 불가
grant all on bad_words to service_role;

insert into bad_words(word, wb) values
 -- 한국어
 ('시발',false),('씨발',false),('씨바',false),('시바',false),('쉬발',false),('씨팔',false),('시팔',false),('ㅅㅂ',false),('ㅆㅂ',false),
 ('병신',false),('ㅂㅅ',false),('븅신',false),('지랄',false),('ㅈㄹ',false),('좆',false),('존나',false),('졸라',false),('ㅈㄴ',false),
 ('개새끼',false),('개색',false),('쌔끼',false),('새키',false),('씹새',false),('씹년',false),('씹할',false),('씹창',false),
 ('미친놈',false),('미친년',false),('미친새',false),('느금',false),('니미',false),('니애미',false),('니애비',false),('엠창',false),('엿먹',false),
 ('섹스',false),('창녀',false),('창년',false),('한남충',false),('김치녀',false),('된장녀',false),('맘충',false),('틀딱',false),('급식충',false),
 -- 日本語
 ('死ね',false),('しね',true),('殺すぞ',false),('くたばれ',false),('ガイジ',false),('キチガイ',false),('ちんこ',false),('チンコ',false),('まんこ',false),('マンコ',false),
 -- English
 ('fuck',false),('shit',false),('bitch',false),('cunt',false),('nigger',false),('nigga',false),('faggot',false),('retard',false),('whore',false),('slut',false),('asshole',false),('bastard',false),
 ('dick',true),('cock',true),('pussy',true),('ass',true)
on conflict do nothing;

create or replace function profanity_mask(t text) returns text
language plpgsql stable security definer as $$
declare w record; pat text; r text := t;
begin
  if r is null or r = '' then return r; end if;
  for w in select word, wb from bad_words loop
    pat := (select string_agg(c, '[[:space:]._*~!@#^,-]*') from unnest(string_to_array(w.word, null)) c);
    if w.wb then pat := '\m' || pat || '\M'; end if;
    r := regexp_replace(r, pat, '***', 'gi');
  end loop;
  return r;
end $$;

create or replace function trg_mask_msg() returns trigger language plpgsql as $$
begin new.body := profanity_mask(new.body); return new; end $$;
drop trigger if exists mask_msg on messages;
create trigger mask_msg before insert on messages for each row execute function trg_mask_msg();

create or replace function trg_mask_room() returns trigger language plpgsql as $$
begin new.name := profanity_mask(new.name); return new; end $$;
drop trigger if exists mask_room on rooms;
create trigger mask_room before insert or update of name on rooms for each row execute function trg_mask_room();
