-- CUK CVLab : 출석체크 + 비품 청구 Supabase 스키마 (v3: Supabase Auth 이메일 인증, 동명이인 허용)
-- 이전 버전(v1)을 실행한 적이 있다면 reset.sql 을 먼저 한 번 실행하세요.
-- Supabase 대시보드 > SQL Editor 에 이 파일 전체를 붙여넣고 Run 하세요. 여러 번 실행해도 됩니다.
--
-- 구조: 모든 테이블은 잠가 두고(RLS, 권한 없음), 앱은 아래 함수(RPC)로만 접근합니다.
--       위치 판정·시각·지각비 계산은 모두 이 함수 안(서버)에서 합니다.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

/* ── 테이블 ───────────────────────────────────────── */
-- 구성원은 이메일 인증을 마친 가입자입니다. (Supabase Auth 의 auth.users 와 uid 로 연결)
-- 구성원은 이메일 인증을 마친 가입자입니다. (Supabase Auth 의 auth.users 와 uid 로 연결)
-- 이름은 겹쳐도 됩니다. 계정은 uid(이메일)로 구분합니다.
create table if not exists members (
  seq        bigint generated always as identity,
  uid        uuid primary key,
  name       text not null check (length(btrim(name)) > 0),
  email      text not null default '',
  is_admin   boolean not null default false,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists settings (
  key   text primary key,
  value text not null
);

create table if not exists holidays (
  day  date primary key,
  name text not null default ''
);

create table if not exists attendance (
  day        date not null,
  uid        uuid not null references members(uid) on delete cascade,
  at_time    time(0) not null,
  late_min   int not null default 0,
  fee        int not null default 0,
  waived     boolean not null default false,
  pay_status text not null default '' check (pay_status in ('', '확인중', '완료')),
  extra_min  int not null default 0,      -- 야근으로 인정된 분
  lat double precision, lng double precision, accuracy int, dist int,
  primary key (day, uid)
);

create table if not exists overtime (
  day     date not null,
  uid     uuid not null references members(uid) on delete cascade,
  at_time time(0) not null,
  minutes int not null,                    -- 자정부터 흐른 분
  lat double precision, lng double precision, accuracy int, dist int,
  primary key (day, uid)
);

create table if not exists pay_requests (
  id           bigint generated always as identity primary key,
  uid          uuid not null references members(uid) on delete cascade,
  days         date[] not null,
  amount       int not null,
  requested_at timestamptz not null default now(),
  confirmed    boolean not null default false,
  confirmed_at timestamptz
);

create table if not exists supply_requests (
  id         bigint generated always as identity primary key,
  uid        uuid not null references members(uid) on delete cascade,
  item       text not null,
  qty        int not null default 1,
  unit_price int,
  reason     text not null default '',
  link       text not null default '',
  status     text not null default '요청' check (status in ('요청','승인','반려','구매완료','수령')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists attendance_uid_day on attendance (uid, day);
create index if not exists supply_uid on supply_requests (uid, created_at desc);

-- 테이블은 전부 잠급니다. (정책이 없으면 앱 키로는 아무것도 읽거나 쓸 수 없습니다.)
alter table members         enable row level security;
alter table settings        enable row level security;
alter table holidays        enable row level security;
alter table attendance      enable row level security;
alter table overtime        enable row level security;
alter table pay_requests    enable row level security;
alter table supply_requests enable row level security;
revoke all on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

/* ── 기본 설정 ────────────────────────────────────── */
insert into settings (key, value) values
  ('lab_lat', '37.486214'), ('lab_lng', '126.801168'), ('lab_radius', '30'),
  ('fee_per_min', '50'), ('signup_domain', 'catholic.ac.kr'),
  ('pay_account', '○○은행 000-0000-0000 (예금주: 총무)'), ('pay_link', 'https://example.com/pay')
on conflict (key) do nothing;

insert into holidays (day, name) values
 ('2026-01-01','1월 1일'),('2026-02-16','설날 전날'),('2026-02-17','설날'),('2026-02-18','설날 다음 날'),
 ('2026-03-01','3ㆍ1절'),('2026-03-02','대체공휴일(3ㆍ1절)'),('2026-05-01','노동절'),('2026-05-05','어린이날'),
 ('2026-05-24','부처님 오신 날'),('2026-05-25','대체공휴일(부처님 오신 날)'),('2026-06-03','전국동시지방선거'),
 ('2026-06-06','현충일'),('2026-07-17','제헌절'),('2026-08-15','광복절'),('2026-08-17','대체공휴일(광복절)'),
 ('2026-09-24','추석 전날'),('2026-09-25','추석'),('2026-09-26','추석 다음 날'),('2026-10-03','개천절'),
 ('2026-10-05','대체공휴일(개천절)'),('2026-10-09','한글날'),('2026-12-25','기독탄신일'),
 ('2027-01-01','1월 1일'),('2027-02-06','설날 전날'),('2027-02-07','설날'),('2027-02-08','설날 다음 날'),
 ('2027-02-09','대체공휴일(설날)'),('2027-03-01','3ㆍ1절'),('2027-05-01','노동절'),('2027-05-03','대체공휴일(노동절)'),
 ('2027-05-05','어린이날'),('2027-05-13','부처님 오신 날'),('2027-06-06','현충일'),('2027-07-17','제헌절'),
 ('2027-07-19','대체공휴일(제헌절)'),('2027-08-15','광복절'),('2027-08-16','대체공휴일(광복절)'),
 ('2027-09-14','추석 전날'),('2027-09-15','추석'),('2027-09-16','추석 다음 날'),('2027-10-03','개천절'),
 ('2027-10-04','대체공휴일(개천절)'),('2027-10-09','한글날'),('2027-10-11','대체공휴일(한글날)'),
 ('2027-12-25','기독탄신일'),('2027-12-27','대체공휴일(기독탄신일)')
on conflict (day) do nothing;

/* ── 내부 도우미 (앱에서 직접 부를 수 없음) ─────────── */
create or replace function _now() returns timestamp language sql stable
as $$ select now() at time zone 'Asia/Seoul' $$;

create or replace function _setting(p_key text) returns text language sql stable security definer
set search_path = public as $$ select value from settings where key = p_key $$;

create or replace function _workday(p_day date) returns boolean language sql stable security definer
set search_path = public as $$
  select extract(isodow from p_day) < 6 and not exists (select 1 from holidays where day = p_day)
$$;

create or replace function _dist(a double precision, b double precision, c double precision, d double precision)
returns int language sql immutable as $$
  select round(12742000 * asin(sqrt(
    sin(radians(c - a) / 2) ^ 2 + cos(radians(a)) * cos(radians(c)) * sin(radians(d - b) / 2) ^ 2
  )))::int
$$;

create or replace function _me() returns members
language plpgsql security definer set search_path = public as $$
declare m members;
begin
  select * into m from members where uid = auth.uid() and active;
  if not found then
    raise exception '로그인해 주세요.' using errcode = '28000';
  end if;
  return m;
end $$;

create or replace function _admin() returns members
language plpgsql security definer set search_path = public as $$
declare m members := _me();
begin
  if not m.is_admin then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  return m;
end $$;

-- 위치가 정확하고 연구실 반경 안일 때만 통과합니다. 거리(m)를 돌려줍니다.
create or replace function _inside_lab(p_lat double precision, p_lng double precision, p_acc double precision)
returns int language plpgsql security definer set search_path = public as $$
declare d int; r int := round(p_acc);
begin
  if p_lat is null or p_lng is null or p_acc is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 or p_acc < 0 then
    raise exception '위치 정보가 없어 처리할 수 없습니다.';
  end if;
  if r > 100 then
    raise exception '위치 오차가 %m로 큽니다. 와이파이를 켜고 다시 시도하세요.', r;
  end if;
  d := _dist(_setting('lab_lat')::double precision, _setting('lab_lng')::double precision, p_lat, p_lng);
  if d > _setting('lab_radius')::double precision then
    raise exception '연구실에서 너무 멀리 떨어져 있어요.';
  end if;
  return d;
end $$;

create or replace function _month_board(p_month text, p_uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'days', cnt, 'me', uid = p_uid) order by cnt desc, name, seq), '[]'::jsonb)
  from (
    select mm.uid, mm.name, mm.seq,
           (select count(*) from attendance a where a.uid = mm.uid and to_char(a.day, 'YYYY-MM') = p_month)::int as cnt
      from members mm where mm.active
  ) t
$$;

create or replace function _supplies(p_uid uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'name', m.name, 'item', r.item, 'qty', r.qty, 'price', r.unit_price, 'reason', r.reason, 'link', r.link,
    'status', r.status, 'note', r.admin_note, 'at', to_char(r.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD')
  ) order by r.created_at desc), '[]'::jsonb)
  from supply_requests r join members m on m.uid = r.uid
  where p_uid is null or r.uid = p_uid
$$;

/* ── 상태 ─────────────────────────────────────────── */
create or replace function app_state(p_year text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m members := _me();
  ts timestamp := _now();
  today date := ts::date;
  yr text := case when p_year ~ '^\d{4}$' then p_year else to_char(ts, 'YYYY') end;
begin
  return jsonb_build_object(
    'name', m.name,
    'admin', m.is_admin,
    'today', to_char(today, 'YYYY-MM-DD'),
    'year', yr,
    'months', coalesce((select jsonb_agg(mo order by mo desc)
        from (select distinct to_char(day, 'YYYY-MM') as mo from attendance where uid = m.uid) x), '[]'::jsonb),
    'night', extract(hour from ts) < 6,
    'workday', _workday(today),
    'overtime', (select jsonb_build_object('at', to_char(at_time, 'HH24:MI'), 'minutes', minutes)
                   from overtime where day = today and uid = m.uid),
    'records', coalesce((select jsonb_agg(jsonb_build_object(
        'day', to_char(day, 'YYYY-MM-DD'), 'at', to_char(at_time, 'HH24:MI'), 'late', late_min,
        'fee', fee, 'waived', waived, 'pay', pay_status, 'extra', extra_min) order by day desc)
        from attendance
       where uid = m.uid and day >= make_date(yr::int, 1, 1) and day < make_date(yr::int + 1, 1, 1)), '[]'::jsonb),
    -- 지난해의 미납도 낼 수 있게 모든 해에서 찾습니다.
    'unpaid', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'fee', fee) order by day)
        from attendance where uid = m.uid and fee > 0 and not waived and pay_status = ''), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'fee', fee) order by day)
        from attendance where uid = m.uid and fee > 0 and not waived and pay_status = '확인중'), '[]'::jsonb),
    'payInfo', jsonb_build_object('account', _setting('pay_account'), 'link', _setting('pay_link')),
    'supplies', _supplies(m.uid),
    -- 관리자에게만: 처리할 일의 개수 (상단 알림용)
    'todo', case when m.is_admin then jsonb_build_object(
        'pay', (select count(*) from pay_requests where not confirmed),
        'supply', (select count(*) from supply_requests where status in ('요청', '승인'))) end,
    'board', jsonb_build_object(
      'today', coalesce((select jsonb_agg(jsonb_build_object('name', mm.name, 'me', mm.uid = m.uid, 'at', coalesce(to_char(a.at_time, 'HH24:MI'), ''))
                                           order by mm.seq)
          from members mm left join attendance a on a.uid = mm.uid and a.day = today
         where mm.active), '[]'::jsonb),
      'month', _month_board(to_char(today, 'YYYY-MM'), m.uid),
      'months', (select jsonb_agg(mo order by mo desc) from (
          select to_char(today, 'YYYY-MM') as mo
          union select distinct to_char(day, 'YYYY-MM') from attendance) x)
    )
  );
end $$;

create or replace function app_month(p_month text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me();
begin
  if p_month !~ '^\d{4}-\d{2}$' then raise exception '잘못된 월입니다.'; end if;
  return _month_board(p_month, m.uid);
end $$;

/* ── 출석 · 야근 ──────────────────────────────────── */
create or replace function app_checkin(p_lat double precision, p_lng double precision, p_accuracy double precision)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m members := _me();
  ts timestamp := _now();
  d date := ts::date;
  mins int := extract(hour from ts)::int * 60 + extract(minute from ts)::int;
  dist int; extra int; late int;
begin
  if mins < 360 then raise exception '오전 6시부터 출석할 수 있습니다.'; end if;
  perform 1 from members where uid = m.uid for update;   -- 같은 사람의 동시 요청을 차례로 처리
  if exists (select 1 from attendance where day = d and uid = m.uid) then
    raise exception '이미 출석했습니다.';
  end if;
  dist := _inside_lab(p_lat, p_lng, p_accuracy);
  extra := coalesce((select minutes from overtime where day = d and uid = m.uid), 0);
  late := case when _workday(d) then greatest(0, least(mins, 1080) - 600 - extra) else 0 end;
  insert into attendance (day, uid, at_time, late_min, fee, extra_min, lat, lng, accuracy, dist)
  values (d, m.uid, date_trunc('minute', ts)::time, late, late * _setting('fee_per_min')::int, extra,
          p_lat, p_lng, round(p_accuracy), dist);
  return jsonb_build_object('at', to_char(ts, 'HH24:MI'));
end $$;

create or replace function app_overtime(p_lat double precision, p_lng double precision, p_accuracy double precision)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m members := _me();
  ts timestamp := _now();
  dist int;
begin
  if extract(hour from ts) >= 6 then
    raise exception '야근시간 적립은 자정부터 오전 6시 전까지만 기록할 수 있습니다.';
  end if;
  perform 1 from members where uid = m.uid for update;
  dist := _inside_lab(p_lat, p_lng, p_accuracy);
  -- 다시 누르면 마지막 시각으로 바뀝니다. (누적되지 않음)
  insert into overtime (day, uid, at_time, minutes, lat, lng, accuracy, dist)
  values (ts::date, m.uid, date_trunc('minute', ts)::time,
          extract(hour from ts)::int * 60 + extract(minute from ts)::int, p_lat, p_lng, round(p_accuracy), dist)
  on conflict (day, uid) do update
    set at_time = excluded.at_time, minutes = excluded.minutes, lat = excluded.lat, lng = excluded.lng,
        accuracy = excluded.accuracy, dist = excluded.dist;
  return jsonb_build_object('at', to_char(ts, 'HH24:MI'));
end $$;

/* ── 납부 ─────────────────────────────────────────── */
create or replace function app_pay(p_days text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m members := _me();
  days date[];
  amount int;
  n int;
begin
  select array_agg(distinct x::date) into days from unnest(coalesce(p_days, '{}')) x;
  if days is null or cardinality(days) = 0 then raise exception '납부할 날짜를 선택해 주세요.'; end if;
  perform 1 from members where uid = m.uid for update;
  select count(*), coalesce(sum(fee), 0) into n, amount from attendance
   where uid = m.uid and day = any(days) and fee > 0 and not waived and pay_status = '';
  if n <> cardinality(days) then
    raise exception '이미 처리됐거나 납부할 수 없는 날짜가 있습니다. 새로고침해 주세요.';
  end if;
  update attendance set pay_status = '확인중' where uid = m.uid and day = any(days);
  insert into pay_requests (uid, days, amount) values (m.uid, days, amount);
  return jsonb_build_object('amount', amount);
end $$;

/* ── 비품 청구 ────────────────────────────────────── */
create or replace function supply_request(p_item text, p_qty int, p_price int default null,
                                          p_reason text default '', p_link text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me(); new_id bigint;
begin
  if length(btrim(coalesce(p_item, ''))) = 0 or length(p_item) > 100 then raise exception '품목을 입력해 주세요. (100자 이내)'; end if;
  if p_qty is null or p_qty < 1 or p_qty > 9999 then raise exception '수량은 1 이상이어야 합니다.'; end if;
  if p_price is not null and (p_price < 0 or p_price > 1000000000) then raise exception '단가가 올바르지 않습니다.'; end if;
  if length(coalesce(p_reason, '')) > 500 or length(coalesce(p_link, '')) > 500 then raise exception '사유와 링크는 500자 이내로 입력해 주세요.'; end if;
  insert into supply_requests (uid, item, qty, unit_price, reason, link)
  values (m.uid, btrim(p_item), p_qty, p_price, btrim(coalesce(p_reason, '')), btrim(coalesce(p_link, '')))
  returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

create or replace function supply_cancel(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me();
begin
  delete from supply_requests where id = p_id and uid = m.uid and status = '요청';
  if not found then raise exception '취소할 수 없는 요청입니다. 이미 처리됐을 수 있습니다.'; end if;
  return '{}'::jsonb;
end $$;

create or replace function supply_receive(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me();
begin
  update supply_requests set status = '수령', updated_at = now() where id = p_id and uid = m.uid and status = '구매완료';
  if not found then raise exception '수령 처리할 수 없는 요청입니다.'; end if;
  return '{}'::jsonb;
end $$;

/* ── 관리자 ───────────────────────────────────────── */
create or replace function admin_state() returns jsonb
language plpgsql security definer set search_path = public as $$
declare a members := _admin(); today date := _now()::date;
begin
  return jsonb_build_object(
    'me', a.uid,
    'members', coalesce((select jsonb_agg(jsonb_build_object('uid', uid, 'name', name, 'email', email,
                 'admin', is_admin, 'active', active) order by seq) from members), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'name', m.name, 'email', m.email,
                 'days', (select jsonb_agg(to_char(x, 'YYYY-MM-DD') order by x) from unnest(r.days) x),
                 'amount', r.amount, 'confirmed', r.confirmed,
                 'at', to_char(r.requested_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI')) order by r.confirmed, r.id desc)
                 from (select * from pay_requests order by confirmed, id desc limit 60) r join members m on m.uid = r.uid), '[]'::jsonb),
    'supplies', coalesce((select jsonb_agg(s order by case when (s->>'status') in ('요청','승인','구매완료') then 0 else 1 end,
                 (s->>'id')::bigint desc) from (select jsonb_array_elements(_supplies(null)) s) t), '[]'::jsonb),
    'settings', (select jsonb_object_agg(key, value) from settings),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(day, 'YYYY-MM-DD'), 'name', name) order by day)
                 from holidays where day >= today), '[]'::jsonb)
  );
end $$;

create or replace function admin_confirm_pay(p_id bigint, p_done boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r pay_requests;
begin
  perform _admin();
  select * into r from pay_requests where id = p_id for update;
  if not found then raise exception '요청을 찾을 수 없습니다.'; end if;
  update pay_requests set confirmed = p_done, confirmed_at = case when p_done then now() end where id = p_id;
  update attendance set pay_status = case when p_done then '완료' else '확인중' end
   where uid = r.uid and day = any(r.days);
  return '{}'::jsonb;
end $$;

-- 입금이 확인되지 않은 요청을 반려하면 해당 날짜가 다시 미납이 됩니다.
create or replace function admin_reject_pay(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r pay_requests;
begin
  perform _admin();
  select * into r from pay_requests where id = p_id for update;
  if not found then raise exception '요청을 찾을 수 없습니다.'; end if;
  if r.confirmed then raise exception '이미 확인된 요청입니다. 확인을 먼저 취소해 주세요.'; end if;
  update attendance set pay_status = '' where uid = r.uid and day = any(r.days) and pay_status = '확인중';
  delete from pay_requests where id = p_id;
  return '{}'::jsonb;
end $$;

-- p_action: waive(면제) / unwaive(면제 해제) / paid(현금 등으로 납부 완료) / unpaid(미납으로 되돌리기)
create or replace function admin_record(p_uid uuid, p_day date, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin();
  if p_action not in ('waive', 'unwaive', 'paid', 'unpaid') then raise exception '알 수 없는 작업입니다.'; end if;
  update attendance set
    waived = case p_action when 'waive' then true when 'unwaive' then false else waived end,
    pay_status = case p_action when 'paid' then '완료' when 'unpaid' then '' else pay_status end
   where uid = p_uid and day = p_day;
  if not found then raise exception '해당 날짜의 출석 기록이 없습니다.'; end if;
  return '{}'::jsonb;
end $$;

create or replace function admin_set_member(p_uid uuid, p_admin boolean, p_active boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a members := _admin();
begin
  if p_uid = a.uid and not (p_admin and p_active) then
    raise exception '자신의 관리자 권한이나 사용 상태는 바꿀 수 없습니다.';
  end if;
  update members set is_admin = p_admin, active = p_active where uid = p_uid;
  if not found then raise exception '구성원을 찾을 수 없습니다.'; end if;
  return '{}'::jsonb;
end $$;

-- 동명이인 등으로 이름을 바꿔야 할 때 (출석·납부·비품 기록의 이름도 함께 바뀝니다)
create or replace function admin_rename_member(p_uid uuid, p_new text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_new, ''));
begin
  perform _admin();
  if n = '' or length(n) > 30 then raise exception '이름은 1~30자로 입력해 주세요.'; end if;
  update members set name = n where uid = p_uid;
  if not found then raise exception '구성원을 찾을 수 없습니다.'; end if;
  return '{}'::jsonb;
end $$;

create or replace function admin_set_setting(p_key text, p_value text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(p_value, ''));
begin
  perform _admin();
  if p_key not in ('lab_lat', 'lab_lng', 'lab_radius', 'fee_per_min', 'pay_account', 'pay_link', 'signup_domain') then
    raise exception '바꿀 수 없는 설정입니다.';
  end if;
  if p_key in ('lab_lat', 'lab_lng', 'lab_radius', 'fee_per_min') then
    if v !~ '^-?\d+(\.\d+)?$' then raise exception '숫자로 입력해 주세요.'; end if;
    if p_key = 'lab_lat' and abs(v::numeric) > 90 then raise exception '위도가 올바르지 않습니다.'; end if;
    if p_key = 'lab_lng' and abs(v::numeric) > 180 then raise exception '경도가 올바르지 않습니다.'; end if;
    if p_key in ('lab_radius', 'fee_per_min') and (v::numeric < 0 or v::numeric > 100000) then raise exception '값이 올바르지 않습니다.'; end if;
    if p_key = 'fee_per_min' and v !~ '^\d+$' then raise exception '정수로 입력해 주세요.'; end if;
  elsif p_key = 'signup_domain' then
    v := lower(v);
    if v <> '' and v !~ '^([a-z0-9-]+\.)+[a-z]{2,}$' then raise exception '도메인 형식이 올바르지 않습니다. 예: catholic.ac.kr'; end if;
  elsif length(v) > 300 then
    raise exception '300자 이내로 입력해 주세요.';
  end if;
  insert into settings (key, value) values (p_key, v) on conflict (key) do update set value = excluded.value;
  return '{}'::jsonb;
end $$;

create or replace function admin_holiday(p_day date, p_name text default '', p_on boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin();
  if p_on then
    insert into holidays (day, name) values (p_day, btrim(coalesce(p_name, ''))) on conflict (day) do update set name = excluded.name;
  else
    delete from holidays where day = p_day;
  end if;
  return '{}'::jsonb;
end $$;

-- 비품 처리: 요청→승인/반려, 승인→구매완료/반려, 구매완료→수령. p_price는 실제 단가(선택).
create or replace function admin_supply(p_id bigint, p_status text, p_note text default '', p_price int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r supply_requests;
begin
  perform _admin();
  select * into r from supply_requests where id = p_id for update;
  if not found then raise exception '요청을 찾을 수 없습니다.'; end if;
  if not ((r.status = '요청' and p_status in ('승인', '반려'))
       or (r.status = '승인' and p_status in ('구매완료', '반려'))
       or (r.status = '구매완료' and p_status = '수령')) then
    raise exception '% 상태에서는 %(으)로 바꿀 수 없습니다.', r.status, p_status;
  end if;
  update supply_requests set status = p_status, admin_note = coalesce(nullif(btrim(p_note), ''), admin_note),
         unit_price = coalesce(p_price, unit_price), updated_at = now() where id = p_id;
  return '{}'::jsonb;
end $$;

/* ── 가입: 이메일 인증을 마친 사람만 구성원이 됩니다 ───── */
-- 가입을 허용하는 이메일 도메인 (비어 있으면 제한 없음)
create or replace function signup_domain() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select lower(btrim(value)) from settings where key = 'signup_domain'), '')
$$;

create or replace function _email_allowed(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select signup_domain() = '' or split_part(lower(coalesce(p_email, '')), '@', 2) = signup_domain()
$$;

-- 허용되지 않은 도메인은 가입(인증 메일 발송)부터 막습니다.
create or replace function check_signup_domain() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not _email_allowed(new.email) then
    raise exception '@% 이메일로만 가입할 수 있습니다.', signup_domain();
  end if;
  return new;
end $$;

drop trigger if exists before_auth_user_created on auth.users;
create trigger before_auth_user_created
  before insert on auth.users
  for each row execute function check_signup_domain();

create or replace function handle_confirmed_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from members where uid = new.id) or not _email_allowed(new.email) then return new; end if;
  insert into members (uid, name, email)
  values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)), 30), coalesce(new.email, ''));
  return new;
end $$;

drop trigger if exists on_auth_user_confirmed on auth.users;
create trigger on_auth_user_confirmed
  after insert or update of email_confirmed_at on auth.users
  for each row when (new.email_confirmed_at is not null)
  execute function handle_confirmed_user();

-- 이미 이메일 인증을 마친 계정은 구성원으로 등록합니다. (다시 설치해도 로그인 가능)
insert into members (uid, name, email)
select u.id, left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)), 30), coalesce(u.email, '')
  from auth.users u
 where u.email_confirmed_at is not null and _email_allowed(u.email)
   and not exists (select 1 from members m where m.uid = u.id);

/* ── 관리자 통계 ─────────────────────────────────── */
create or replace function admin_stats(p_month text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a members := _admin();
  today date := _now()::date;
  m0 date := date_trunc('month', case when p_month ~ '^\d{4}-\d{2}$' then (p_month || '-01')::date else today end)::date;
  m1 date := (m0 + interval '1 month')::date;
  upto date;
  wd int; nmem int; cnt int;
  res jsonb;
begin
  upto := least(m1 - 1, today);
  select count(*) into wd from generate_series(m0::timestamp, upto::timestamp, interval '1 day') d where _workday(d::date);
  select count(*) into nmem from members where active;
  select count(*) into cnt from attendance t join members m on m.uid = t.uid and m.active where t.day >= m0 and t.day < m1;

  res := jsonb_build_object(
    'month', to_char(m0, 'YYYY-MM'),
    'workdays', wd, 'members', nmem, 'attend', cnt,
    'trend', (select coalesce(jsonb_agg(jsonb_build_object(
        'month', to_char(s, 'YYYY-MM'),
        'fee',    coalesce((select sum(fee) from attendance where day >= s::date and day < (s + interval '1 month')::date and not waived), 0),
        'late',   (select count(*) from attendance where day >= s::date and day < (s + interval '1 month')::date and late_min > 0),
        'attend', (select count(*) from attendance where day >= s::date and day < (s + interval '1 month')::date),
        'supply', coalesce((select sum(qty * coalesce(unit_price, 0)) from supply_requests
                             where status in ('구매완료', '수령')
                               and (created_at at time zone 'Asia/Seoul') >= s and (created_at at time zone 'Asia/Seoul') < s + interval '1 month'), 0)
      ) order by s), '[]'::jsonb)
      from generate_series(m0::timestamp - interval '5 months', m0::timestamp, interval '1 month') s),
    'today', jsonb_build_object(
      'workday', _workday(today),
      'attended', (select count(*) from attendance t join members m on m.uid = t.uid and m.active where t.day = today),
      'total', nmem,
      'absent', coalesce((select jsonb_agg(m.name order by m.seq) from members m
                           where m.active and not exists (select 1 from attendance t where t.uid = m.uid and t.day = today)), '[]'::jsonb)),
    'people', coalesce((select jsonb_agg(p order by (p->>'fee')::int desc, (p->>'late')::int desc, p->>'name') from (
        select jsonb_build_object('name', m.name,
          'days',   count(t.day),
          'late',   count(t.day) filter (where t.late_min > 0),
          'late_min', coalesce(sum(t.late_min), 0),
          'fee',    coalesce(sum(t.fee) filter (where not t.waived), 0),
          'unpaid', coalesce(sum(t.fee) filter (where not t.waived and t.pay_status <> '완료'), 0)) p
          from members m left join attendance t on t.uid = m.uid and t.day >= m0 and t.day < m1
         where m.active group by m.uid, m.name) x), '[]'::jsonb),
    'pay', (select jsonb_build_object(
        'total',      coalesce(sum(fee) filter (where not waived), 0),
        'paid',       coalesce(sum(fee) filter (where not waived and pay_status = '완료'), 0),
        'confirming', coalesce(sum(fee) filter (where not waived and pay_status = '확인중'), 0),
        'unpaid',     coalesce(sum(fee) filter (where not waived and pay_status = ''), 0),
        'waived',     coalesce(sum(fee) filter (where waived), 0))
      from attendance where day >= m0 and day < m1),
    'supply', jsonb_build_object(
      'spend', (select coalesce(sum(qty * coalesce(unit_price, 0)), 0) from supply_requests
                 where status in ('구매완료', '수령') and (created_at at time zone 'Asia/Seoul') >= m0 and (created_at at time zone 'Asia/Seoul') < m1),
      'status', coalesce((select jsonb_object_agg(status, n) from (
                 select status, count(*) n from supply_requests
                  where (created_at at time zone 'Asia/Seoul') >= m0 and (created_at at time zone 'Asia/Seoul') < m1 group by status) s), '{}'::jsonb),
      'by_member', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'amount', amount) order by amount desc) from (
                 select m.name, sum(r.qty * coalesce(r.unit_price, 0)) amount from supply_requests r join members m on m.uid = r.uid
                  where r.status in ('구매완료', '수령') and (r.created_at at time zone 'Asia/Seoul') >= m0 and (r.created_at at time zone 'Asia/Seoul') < m1
                  group by m.uid, m.name) x), '[]'::jsonb),
      'by_item', coalesce((select jsonb_agg(jsonb_build_object('item', item, 'qty', qty, 'amount', amount) order by amount desc) from (
                 select r.item, sum(r.qty) qty, sum(r.qty * coalesce(r.unit_price, 0)) amount from supply_requests r
                  where r.status in ('구매완료', '수령') and (r.created_at at time zone 'Asia/Seoul') >= m0 and (r.created_at at time zone 'Asia/Seoul') < m1
                  group by r.item order by 3 desc limit 5) x), '[]'::jsonb))
  );
  return res;
end $$;

/* ── 권한: 아래 함수만 앱에서 부를 수 있습니다 ─────── */
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function signup_domain() to anon, authenticated;
grant execute on function
  app_state(text), app_month(text),
  app_checkin(double precision, double precision, double precision),
  app_overtime(double precision, double precision, double precision),
  app_pay(text[]),
  supply_request(text, int, int, text, text), supply_cancel(bigint), supply_receive(bigint),
  admin_state(), admin_confirm_pay(bigint, boolean), admin_reject_pay(bigint),
  admin_record(uuid, date, text), admin_set_member(uuid, boolean, boolean), admin_rename_member(uuid, text), admin_set_setting(text, text),
  admin_holiday(date, text, boolean), admin_supply(bigint, text, text, int),
  admin_stats(text)
to authenticated;

/* ── 첫 관리자 지정 (가입·이메일 인증을 마친 뒤, 이메일을 바꿔서 한 번 실행) ─────
update members set is_admin = true where email = '내이메일@example.com';
─────────────────────────────────────────────────────── */
