-- 주의: 이 앱의 테이블과 함수를 모두 지웁니다. (출석·납부·비품 기록이 사라집니다.)
-- 이전 버전(이름+비밀번호 방식)을 실행해 본 프로젝트를 깨끗하게 되돌릴 때 한 번만 실행하세요.
drop table if exists supply_requests, pay_requests, overtime, attendance, holidays, settings, sessions, members cascade;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'app\_%' or p.proname like 'admin\_%' or p.proname like 'supply\_%'
              or p.proname in ('_now','_setting','_workday','_dist','_me','_admin','_inside_lab','_month_board','_supplies',
                               'name_available','handle_confirmed_user','signup_domain','_email_allowed','check_signup_domain')) loop
    execute 'drop function if exists ' || r.sig || ' cascade';
  end loop;
end $$;
drop trigger if exists on_auth_user_confirmed on auth.users;
drop trigger if exists before_auth_user_created on auth.users;
