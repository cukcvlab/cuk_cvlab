/* ── 내 정보 수정 · 탈퇴 ────────────────────────────
   여러 번 실행해도 안전하고 기존 데이터는 그대로입니다. */

-- 이메일이 바뀌면(메일 인증을 마친 뒤) 구성원 정보의 이메일도 따라 바꿉니다.
create or replace function sync_member_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email then
    update members set email = coalesce(new.email, '') where uid = new.id;
  end if;
  return new;
end $$;
drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function sync_member_email();

-- 허용된 도메인이 아닌 이메일로는 바꿀 수 없습니다.
create or replace function check_email_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email is distinct from old.email and not _email_allowed(new.email) then
    raise exception '@% 이메일로만 바꿀 수 있습니다.', signup_domain();
  end if;
  return new;
end $$;
drop trigger if exists before_auth_user_email_change on auth.users;
create trigger before_auth_user_email_change
  before update of email on auth.users
  for each row execute function check_email_change();

-- 내 정보 보기: 이름, 이메일, 탈퇴할 수 있는지(없으면 이유)
create or replace function my_account() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m members := _me(); why text := '';
begin
  if exists (select 1 from attendance where uid = m.uid and fee > 0 and not waived and pay_status <> '완료') then
    why := '아직 내지 않은 지각비가 있어요. 납부를 마친 뒤에 탈퇴할 수 있어요.';
  elsif m.is_admin and not exists (select 1 from members where is_admin and active and uid <> m.uid) then
    why := '마지막 관리자는 탈퇴할 수 없어요. 다른 사람을 관리자로 지정한 뒤에 탈퇴해 주세요.';
  end if;
  return jsonb_build_object('name', m.name, 'email', m.email, 'leave_block', why);
end $$;

-- 이름 바꾸기
create or replace function set_my_name(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me(); n text := btrim(coalesce(p_name, ''));
begin
  if n = '' or length(n) > 30 then raise exception '이름은 1~30자로 입력해 주세요.'; end if;
  update members set name = n where uid = m.uid;
  return '{}'::jsonb;
end $$;

-- 탈퇴: 로그인 계정을 지우고, 이름·이메일·위치 같은 개인정보를 없앱니다.
-- 출석·지각비 기록은 장부가 맞도록 이름 없이 남깁니다.
create or replace function withdraw_me() returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me(); a jsonb := my_account();
begin
  if a ->> 'leave_block' <> '' then raise exception '%', a ->> 'leave_block'; end if;
  update attendance set lat = null, lng = null, accuracy = null, dist = null where uid = m.uid;
  update overtime   set lat = null, lng = null, accuracy = null, dist = null where uid = m.uid;
  if to_regclass('public.events') is not null then
    execute 'delete from events where uid = $1 and day_to >= (now() at time zone ''Asia/Seoul'')::date' using m.uid;
  end if;
  update members set name = '탈퇴한 구성원', email = '', active = false, is_admin = false where uid = m.uid;
  delete from auth.users where id = m.uid;
  return '{}'::jsonb;
end $$;

revoke execute on function my_account(), set_my_name(text), withdraw_me() from public, anon, authenticated;
grant execute on function my_account(), set_my_name(text), withdraw_me() to authenticated;
revoke execute on function sync_member_email(), check_email_change() from public, anon, authenticated;
