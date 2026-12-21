/* ── 직위 ──────────────────────────────────────────
   가입할 때 고르는 직위입니다. 여러 번 실행해도 안전하고 기존 데이터는 그대로입니다. */
alter table members add column if not exists rank text;
alter table members drop constraint if exists members_rank_check;
alter table members add constraint members_rank_check
  check (rank is null or rank in ('석사과정','석박통합과정','박사과정','학석사연계과정','학부생'));

-- 인증을 마친 가입자를 구성원으로 만들 때, 가입 화면에서 고른 직위도 함께 저장합니다.
create or replace function handle_confirmed_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := nullif(btrim(new.raw_user_meta_data ->> 'rank'), '');
begin
  if exists (select 1 from members where uid = new.id) or not _email_allowed(new.email) then return new; end if;
  if r is not null and r not in ('석사과정','석박통합과정','박사과정','학석사연계과정','학부생') then r := null; end if;
  insert into members (uid, name, email, rank)
  values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)), 30), coalesce(new.email, ''), r);
  return new;
end $$;

-- 내 직위 (없으면 빈 문자열)
create or replace function my_rank() returns text
language plpgsql stable security definer set search_path = public as $$
declare m members := _me();
begin
  return coalesce(m.rank, '');
end $$;

-- 본인은 직위를 바꿀 수 없습니다. (예전에 쓰던 함수가 있으면 지웁니다)
drop function if exists set_my_rank(text);

-- 관리자: 구성원의 직위 지정 (예전에 가입해서 직위가 없는 사람용)
create or replace function admin_set_rank(p_uid uuid, p_rank text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin();
  if p_rank not in ('석사과정','석박통합과정','박사과정','학석사연계과정','학부생') then
    raise exception '직위를 골라 주세요.';
  end if;
  update members set rank = p_rank where uid = p_uid;
  if not found then raise exception '구성원을 찾을 수 없습니다.'; end if;
  return '{}'::jsonb;
end $$;

-- 관리자: 구성원별 직위 { uid: 직위 }
create or replace function admin_ranks() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform _admin();
  return coalesce((select jsonb_object_agg(uid::text, rank) from members where rank is not null), '{}'::jsonb);
end $$;

revoke execute on function my_rank(), admin_set_rank(uuid, text), admin_ranks() from public, anon, authenticated;
grant execute on function my_rank(), admin_set_rank(uuid, text), admin_ranks() to authenticated;
