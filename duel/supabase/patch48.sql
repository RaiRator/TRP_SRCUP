-- 점수 입력 상한 110만점 (기존 데이터는 그대로 두고 새 입력부터 적용)
do $$ begin
  alter table submissions add constraint submissions_score_cap check (score <= 1100000) not valid;
exception when duplicate_object then null; end $$;
