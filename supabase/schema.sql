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
  values (d, m.uid, date_trunc('minute', ts)::time, late, case when m.rank is not null and m.rank <> '학부생' then late * _setting('fee_per_min')::int else 0 end, extra,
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

/* ══ 기능 추가: 면제 신청 · 연구실 장부(영수증) · 내보내기 ═════════════ */
insert into settings (key, value) values
  ('ledger_accounts', '지각비,연구비'), ('ledger_categories', '비품,학회,회식,기타')
on conflict (key) do nothing;

/* ── 지각비 면제·외근 신청 ─────────────────────────── */
create table if not exists leave_requests (
  id         bigint generated always as identity primary key,
  uid        uuid not null references members(uid) on delete cascade,
  day_from   date not null,
  day_to     date not null,
  kind       text not null check (kind in ('외근','학회','수업','병원','휴가','기타')),
  reason     text not null default '',
  status     text not null default '요청' check (status in ('요청','승인','반려')),
  admin_note text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  check (day_to >= day_from)
);
create index if not exists leave_uid on leave_requests (uid, created_at desc);

/* ── 연구실 장부 (지각비·연구비 수입/지출) ─────────────── */
create table if not exists ledger (
  id          bigint generated always as identity primary key,
  day         date not null,
  account     text not null,
  kind        text not null check (kind in ('수입','지출')),
  category    text not null default '',
  amount      bigint not null check (amount > 0 and amount <= 100000000000),
  memo        text not null default '',
  receipt     text not null default '',
  created_by  uuid references members(uid) on delete set null,
  created_at  timestamptz not null default now(),
  voided      boolean not null default false,
  void_reason text not null default '',
  voided_by   uuid references members(uid) on delete set null,
  voided_at   timestamptz
);
create index if not exists ledger_day on ledger (day desc, id desc);

alter table leave_requests enable row level security;
alter table ledger         enable row level security;
revoke all on leave_requests, ledger from anon, authenticated;

create or replace function _list(p_key text) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(btrim(x)), '{}') from unnest(string_to_array(_setting(p_key), ',')) x where btrim(x) <> ''
$$;

create or replace function is_admin_me() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where uid = auth.uid() and is_admin and active)
$$;

/* ── 출석·상태·설정 함수 (면제 반영) ───────────────── */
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
  insert into attendance (day, uid, at_time, late_min, fee, waived, extra_min, lat, lng, accuracy, dist)
  values (d, m.uid, date_trunc('minute', ts)::time, late, case when m.rank is not null and m.rank <> '학부생' then late * _setting('fee_per_min')::int else 0 end,
          exists (select 1 from leave_requests where uid = m.uid and status = '승인' and d between day_from and day_to),
          extra, p_lat, p_lng, round(p_accuracy), dist);
  return jsonb_build_object('at', to_char(ts, 'HH24:MI'));
end $$;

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
    'leaves', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'from', to_char(day_from, 'YYYY-MM-DD'), 'to', to_char(day_to, 'YYYY-MM-DD'),
        'kind', kind, 'reason', reason, 'status', status, 'note', admin_note) order by created_at desc)
        from (select * from leave_requests where uid = m.uid order by created_at desc limit 20) x), '[]'::jsonb),
    -- 관리자에게만: 처리할 일의 개수 (상단 알림용)
    'todo', case when m.is_admin then jsonb_build_object(
        'pay', (select count(*) from pay_requests where not confirmed),
        'supply', (select count(*) from supply_requests where status in ('요청', '승인')),
        'leave', (select count(*) from leave_requests where status = '요청')) end,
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

create or replace function admin_set_setting(p_key text, p_value text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(p_value, ''));
begin
  perform _admin();
  if p_key not in ('lab_lat', 'lab_lng', 'lab_radius', 'fee_per_min', 'pay_account', 'pay_link', 'signup_domain', 'ledger_accounts', 'ledger_categories') then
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
  elsif p_key in ('ledger_accounts', 'ledger_categories') then
    v := btrim(regexp_replace(v, '\s*[,，]\s*', ',', 'g'), ',');
    if v = '' then raise exception '하나 이상 입력해 주세요. 쉼표(,)로 구분합니다.'; end if;
    if cardinality(string_to_array(v, ',')) > 20 or exists (select 1 from unnest(string_to_array(v, ',')) x where length(x) > 20 or x = '') then
      raise exception '20개 이하, 각 20자 이내로 입력해 주세요.';
    end if;
    if exists (select 1 from unnest(string_to_array(v, ',')) x group by x having count(*) > 1) then raise exception '같은 이름이 두 번 들어 있습니다.'; end if;
  elsif length(v) > 300 then
    raise exception '300자 이내로 입력해 주세요.';
  end if;
  insert into settings (key, value) values (p_key, v) on conflict (key) do update set value = excluded.value;
  return '{}'::jsonb;
end $$;

/* ── 면제 신청 ────────────────────────────────────── */
create or replace function leave_request(p_from date, p_to date, p_kind text, p_reason text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me(); today date := _now()::date; new_id bigint;
begin
  if p_from is null or p_to is null or p_to < p_from then raise exception '날짜를 확인해 주세요.'; end if;
  if p_to - p_from > 30 then raise exception '한 번에 31일까지 신청할 수 있습니다.'; end if;
  if p_from < today - 14 then raise exception '2주보다 이전 날짜는 신청할 수 없습니다.'; end if;
  if p_to > today + 365 then raise exception '1년 안의 날짜만 신청할 수 있습니다.'; end if;
  if p_kind not in ('외근','학회','수업','병원','휴가','기타') then raise exception '종류를 골라 주세요.'; end if;
  if length(coalesce(p_reason, '')) > 200 then raise exception '사유는 200자 이내로 적어 주세요.'; end if;
  perform 1 from members where uid = m.uid for update;
  if exists (select 1 from leave_requests where uid = m.uid and status in ('요청','승인') and day_from <= p_to and day_to >= p_from) then
    raise exception '이미 신청했거나 승인된 기간과 겹칩니다.';
  end if;
  insert into leave_requests (uid, day_from, day_to, kind, reason) values (m.uid, p_from, p_to, p_kind, btrim(coalesce(p_reason, '')))
  returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

create or replace function leave_cancel(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me();
begin
  delete from leave_requests where id = p_id and uid = m.uid and status = '요청';
  if not found then raise exception '취소할 수 없는 신청입니다.'; end if;
  return '{}'::jsonb;
end $$;

create or replace function admin_leaves() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform _admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'from', to_char(x.day_from, 'YYYY-MM-DD'),
      'to', to_char(x.day_to, 'YYYY-MM-DD'), 'kind', x.kind, 'reason', x.reason, 'status', x.status, 'note', x.admin_note)
      order by (x.status = '요청') desc, x.created_at desc)
    from (select r.*, m.name from leave_requests r join members m on m.uid = r.uid order by r.created_at desc limit 100) x), '[]'::jsonb);
end $$;

-- 승인하면 그 기간에 이미 있는 (아직 납부 전인) 지각비도 면제로 바꾸고, 앞으로 출석하는 날도 자동 면제됩니다.
create or replace function admin_leave(p_id bigint, p_status text, p_note text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare r leave_requests; n int := 0;
begin
  perform _admin();
  if p_status not in ('승인','반려') then raise exception '알 수 없는 처리입니다.'; end if;
  if length(coalesce(p_note, '')) > 200 then raise exception '메모는 200자 이내로 적어 주세요.'; end if;
  update leave_requests set status = p_status, admin_note = btrim(coalesce(p_note, '')), decided_at = now()
   where id = p_id and status = '요청' returning * into r;
  if not found then raise exception '이미 처리됐거나 없는 신청입니다.'; end if;
  if p_status = '승인' then
    update attendance set waived = true
     where uid = r.uid and day between r.day_from and r.day_to and fee > 0 and not waived and pay_status = '';
    get diagnostics n = row_count;
  end if;
  return jsonb_build_object('waived', n);
end $$;

/* ── 연구실 장부 ──────────────────────────────────── */
create or replace function ledger_state(p_month text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m members := _me();
  today date := _now()::date;
  m0 date := date_trunc('month', case when p_month ~ '^\d{4}-\d{2}$' then (p_month || '-01')::date else today end)::date;
  m1 date := (m0 + interval '1 month')::date;
  accs text[];
begin
  select coalesce(array_agg(a order by ord, a), '{}') into accs from (
    select a, min(ord) ord from (
      select btrim(x) a, o ord from unnest(string_to_array(_setting('ledger_accounts'), ',')) with ordinality t(x, o) where btrim(x) <> ''
      union all select account, 1000 from ledger) u group by a) z;
  return jsonb_build_object(
    'month', to_char(m0, 'YYYY-MM'),
    'accounts', to_jsonb(accs),
    'categories', to_jsonb(_list('ledger_categories')),
    'months', (select coalesce(jsonb_agg(mo order by mo desc), '[]'::jsonb) from (
        select to_char(today, 'YYYY-MM') mo union select to_char(day, 'YYYY-MM') from ledger) x),
    'balances', (select coalesce(jsonb_agg(jsonb_build_object('account', a, 'income', coalesce(i, 0), 'expense', coalesce(e, 0),
          'balance', coalesce(i, 0) - coalesce(e, 0)) order by ord), '[]'::jsonb)
      from (select a, ord,
              (select sum(amount) from ledger where account = a and kind = '수입' and not voided) i,
              (select sum(amount) from ledger where account = a and kind = '지출' and not voided) e
              from unnest(accs) with ordinality t(a, ord)) z),
    'month_sum', (select coalesce(jsonb_agg(jsonb_build_object('account', a, 'income', coalesce(i, 0), 'expense', coalesce(e, 0)) order by ord), '[]'::jsonb)
      from (select a, ord,
              (select sum(amount) from ledger where account = a and kind = '수입' and not voided and day >= m0 and day < m1) i,
              (select sum(amount) from ledger where account = a and kind = '지출' and not voided and day >= m0 and day < m1) e
              from unnest(accs) with ordinality t(a, ord)) z),
    'by_category', (select coalesce(jsonb_agg(jsonb_build_object('account', account, 'category', category, 'amount', amount) order by account, amount desc), '[]'::jsonb)
      from (select account, case when category = '' then '(미분류)' else category end category, sum(amount) amount
              from ledger where kind = '지출' and not voided and day >= m0 and day < m1 group by 1, 2) z),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'day', to_char(l.day, 'YYYY-MM-DD'), 'account', l.account,
          'kind', l.kind, 'category', l.category, 'amount', l.amount, 'memo', l.memo, 'receipt', l.receipt,
          'by', coalesce(cm.name, ''), 'voided', l.voided, 'void_reason', l.void_reason) order by l.day desc, l.id desc), '[]'::jsonb)
      from ledger l left join members cm on cm.uid = l.created_by where l.day >= m0 and l.day < m1),
    'fee_paid', (select coalesce(sum(fee), 0) from attendance where fee > 0 and not waived and pay_status = '완료')
  );
end $$;

create or replace function admin_ledger_add(p_day date, p_account text, p_kind text, p_category text, p_amount bigint,
                                            p_memo text default '', p_receipt text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare a members := _admin(); cat text := btrim(coalesce(p_category, '')); new_id bigint;
begin
  if p_day is null or p_day > _now()::date then raise exception '날짜를 확인해 주세요. 미래 날짜는 기록할 수 없습니다.'; end if;
  if not (p_account = any(_list('ledger_accounts'))) then raise exception '계정을 골라 주세요.'; end if;
  if p_kind not in ('수입','지출') then raise exception '수입 또는 지출을 골라 주세요.'; end if;
  if cat <> '' and not (cat = any(_list('ledger_categories'))) then raise exception '항목을 목록에서 골라 주세요.'; end if;
  if p_kind = '지출' and cat = '' then raise exception '지출은 항목을 골라 주세요.'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100000000000 then raise exception '금액이 올바르지 않습니다.'; end if;
  if length(coalesce(p_memo, '')) > 200 then raise exception '메모는 200자 이내로 적어 주세요.'; end if;
  if coalesce(p_receipt, '') <> '' and (p_receipt !~ '^[A-Za-z0-9/_.-]{1,200}$' or p_receipt like '%..%' or p_receipt like '/%') then raise exception '영수증 파일 이름이 올바르지 않습니다.'; end if;
  insert into ledger (day, account, kind, category, amount, memo, receipt, created_by)
  values (p_day, p_account, p_kind, cat, p_amount, btrim(coalesce(p_memo, '')), coalesce(p_receipt, ''), a.uid)
  returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;

-- 장부는 지우지 않고 '무효'로 표시합니다. (누가 언제 왜 무효로 했는지가 남아 투명하게 확인됩니다.)
create or replace function admin_ledger_void(p_id bigint, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a members := _admin();
begin
  if length(btrim(coalesce(p_reason, ''))) = 0 or length(p_reason) > 200 then raise exception '무효로 하는 이유를 적어 주세요. (200자 이내)'; end if;
  update ledger set voided = true, void_reason = btrim(p_reason), voided_by = a.uid, voided_at = now() where id = p_id and not voided;
  if not found then raise exception '이미 무효이거나 없는 기록입니다.'; end if;
  return '{}'::jsonb;
end $$;

/* ── 내보내기 (CSV·백업) ──────────────────────────── */
create or replace function admin_export(p_kind text, p_from date default null, p_to date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f date := coalesce(p_from, date '2000-01-01'); t date := coalesce(p_to, date '2100-01-01');
begin
  perform _admin();
  if p_kind = 'attendance' then
    return jsonb_build_object('columns', jsonb_build_array('날짜','이름','이메일','출석시각','지각(분)','지각비','면제','납부상태','야근인정(분)'),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(to_char(a.day,'YYYY-MM-DD'), m.name, m.email, to_char(a.at_time,'HH24:MI'), a.late_min, a.fee,
              case when a.waived then '면제' else '' end, case when a.pay_status = '' then '' else a.pay_status end, a.extra_min) order by a.day, m.name)
          from (select * from attendance where day between f and t order by day limit 50000) a join members m on m.uid = a.uid), '[]'::jsonb));
  elsif p_kind = 'supply' then
    return jsonb_build_object('columns', jsonb_build_array('신청일','이름','품목','수량','단가','합계','상태','사유','링크','처리메모'),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(to_char(r.created_at at time zone 'Asia/Seoul','YYYY-MM-DD'), m.name, r.item, r.qty,
              r.unit_price, r.qty * coalesce(r.unit_price, 0), r.status, r.reason, r.link, r.admin_note) order by r.created_at)
          from (select * from supply_requests where (created_at at time zone 'Asia/Seoul')::date between f and t order by created_at limit 50000) r
          join members m on m.uid = r.uid), '[]'::jsonb));
  elsif p_kind = 'ledger' then
    return jsonb_build_object('columns', jsonb_build_array('날짜','계정','구분','항목','금액','메모','영수증','입력자','무효','무효사유'),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(to_char(l.day,'YYYY-MM-DD'), l.account, l.kind, l.category, l.amount, l.memo,
              case when l.receipt <> '' then '있음' else '' end, coalesce(cm.name, ''), case when l.voided then '무효' else '' end, l.void_reason)
              order by l.day, l.id)
          from (select * from ledger where day between f and t order by day, id limit 50000) l left join members cm on cm.uid = l.created_by), '[]'::jsonb));
  elsif p_kind = 'leave' then
    return jsonb_build_object('columns', jsonb_build_array('신청일','이름','시작','종료','종류','사유','상태','메모'),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(to_char(r.created_at at time zone 'Asia/Seoul','YYYY-MM-DD'), m.name,
              to_char(r.day_from,'YYYY-MM-DD'), to_char(r.day_to,'YYYY-MM-DD'), r.kind, r.reason, r.status, r.admin_note) order by r.day_from)
          from (select * from leave_requests where day_from between f and t order by day_from limit 50000) r join members m on m.uid = r.uid), '[]'::jsonb));
  elsif p_kind = 'pay' then
    return jsonb_build_object('columns', jsonb_build_array('요청일','이름','날짜','금액','확인'),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(to_char(r.requested_at at time zone 'Asia/Seoul','YYYY-MM-DD'), m.name,
              (select string_agg(to_char(d,'YYYY-MM-DD'), ' ' order by d) from unnest(r.days) d), r.amount, case when r.confirmed then '확인' else '대기' end)
              order by r.requested_at)
          from (select * from pay_requests where (requested_at at time zone 'Asia/Seoul')::date between f and t order by requested_at limit 50000) r
          join members m on m.uid = r.uid), '[]'::jsonb));
  elsif p_kind = 'members' then
    return jsonb_build_object('columns', jsonb_build_array('이름','이메일','관리자','사용','가입일'),
      'rows', coalesce((select jsonb_agg(jsonb_build_array(name, email, case when is_admin then '관리자' else '' end,
              case when active then '사용' else '중지' end, to_char(created_at at time zone 'Asia/Seoul','YYYY-MM-DD')) order by seq) from members), '[]'::jsonb));
  end if;
  raise exception '알 수 없는 내보내기 종류입니다.';
end $$;

/* ── 영수증 사진 저장소 (Supabase Storage, 비공개) ─────
   구성원은 로그인하면 볼 수 있고, 올리는 건 관리자만 가능합니다. 올린 사진은 수정·삭제할 수 없습니다. */
do $$ begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false) on conflict (id) do nothing;
  end if;
  if to_regclass('storage.objects') is not null then
    drop policy if exists "receipts read" on storage.objects;
    create policy "receipts read" on storage.objects for select to authenticated using (bucket_id = 'receipts');
    drop policy if exists "receipts admin insert" on storage.objects;
    create policy "receipts admin insert" on storage.objects for insert to authenticated
      with check (bucket_id = 'receipts' and public.is_admin_me());
  end if;
end $$;

/* ── 권한 ─────────────────────────────────────────── */
revoke execute on function _list(text), is_admin_me(), leave_request(date, date, text, text), leave_cancel(bigint), admin_leaves(),
  admin_leave(bigint, text, text), ledger_state(text), admin_ledger_add(date, text, text, text, bigint, text, text),
  admin_ledger_void(bigint, text), admin_export(text, date, date) from public, anon, authenticated;
grant execute on function is_admin_me(), leave_request(date, date, text, text), leave_cancel(bigint), admin_leaves(),
  admin_leave(bigint, text, text), ledger_state(text), admin_ledger_add(date, text, text, text, bigint, text, text),
  admin_ledger_void(bigint, text), admin_export(text, date, date) to authenticated;
/* ── 내 출석 통계 (우상단 프로필 → 내 통계) ───────────────
   Supabase SQL Editor 에서 이 파일 전체를 한 번 실행하세요. (여러 번 실행해도 안전, 데이터 변경 없음)
   schema.sql 을 새로 실행했다면 이미 들어 있습니다. */
create or replace function my_stats(p_month text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me members := _me();
  today date := _now()::date;
  m0 date := date_trunc('month', case when p_month ~ '^\d{4}-\d{2}$' then (p_month || '-01')::date else today end)::date;
  m1 date := (m0 + interval '1 month')::date;
  start_d date := greatest(m0, (me.created_at at time zone 'Asia/Seoul')::date);
  elapsed int; att int; on_time int; late int; leave_d int; absent int;
begin
  -- 오늘 이전의 근무일(가입 전은 제외). 오늘은 출석했을 때만 근무일로 셉니다.
  select count(*) into elapsed from generate_series(start_d::timestamp, least(m1 - 1, today - 1)::timestamp, interval '1 day') d
   where _workday(d::date);
  select count(*), count(*) filter (where late_min = 0), count(*) filter (where late_min > 0)
    into att, on_time, late from attendance where uid = me.uid and day >= m0 and day < m1;
  select count(*) into leave_d from generate_series(start_d::timestamp, least(m1 - 1, today - 1)::timestamp, interval '1 day') d
   where _workday(d::date)
     and exists (select 1 from leave_requests l where l.uid = me.uid and l.status = '승인' and d::date between l.day_from and l.day_to)
     and not exists (select 1 from attendance a where a.uid = me.uid and a.day = d::date);
  select count(*) into absent from generate_series(start_d::timestamp, least(m1 - 1, today - 1)::timestamp, interval '1 day') d
   where _workday(d::date)
     and not exists (select 1 from attendance a where a.uid = me.uid and a.day = d::date)
     and not exists (select 1 from leave_requests l where l.uid = me.uid and l.status = '승인' and d::date between l.day_from and l.day_to);

  return jsonb_build_object(
    'month', to_char(m0, 'YYYY-MM'),
    'workdays', elapsed + (select count(*) from attendance where uid = me.uid and day = today and today >= m0 and today < m1 and _workday(today)),
    'attend', att, 'on_time', on_time, 'late', late, 'leave', leave_d, 'absent', absent,
    'late_min', coalesce((select sum(late_min) from attendance where uid = me.uid and day >= m0 and day < m1), 0),
    'avg_min', (select round(avg(extract(hour from at_time) * 60 + extract(minute from at_time)))::int
                  from attendance where uid = me.uid and day >= m0 and day < m1),
    'pay', (select jsonb_build_object(
        'total',      coalesce(sum(fee) filter (where not waived), 0),
        'paid',       coalesce(sum(fee) filter (where not waived and pay_status = '완료'), 0),
        'confirming', coalesce(sum(fee) filter (where not waived and pay_status = '확인중'), 0),
        'unpaid',     coalesce(sum(fee) filter (where not waived and pay_status = ''), 0),
        'waived',     coalesce(sum(fee) filter (where waived), 0))
      from attendance where uid = me.uid and day >= m0 and day < m1),
    'trend', (select coalesce(jsonb_agg(jsonb_build_object(
        'month', to_char(s, 'YYYY-MM'),
        'attend', (select count(*) from attendance where uid = me.uid and day >= s::date and day < (s + interval '1 month')::date),
        'late',   (select count(*) from attendance where uid = me.uid and day >= s::date and day < (s + interval '1 month')::date and late_min > 0),
        'fee',    coalesce((select sum(fee) from attendance where uid = me.uid and not waived and day >= s::date and day < (s + interval '1 month')::date), 0)
      ) order by s), '[]'::jsonb)
      from generate_series(m0::timestamp - interval '5 months', m0::timestamp, interval '1 month') s),
    'rank', (select jsonb_build_object('pos', pos, 'of', n) from (
        select uid, rank() over (order by cnt desc) pos, count(*) over () n from (
          select m.uid, (select count(*) from attendance a where a.uid = m.uid and a.day >= m0 and a.day < m1) cnt
            from members m where m.active) t) r where uid = me.uid)
  );
end $$;

revoke all on function my_stats(text) from public, anon;
grant execute on function my_stats(text) to authenticated;
/* ── 일정(달력) ───────────────────────────────────────
   Supabase SQL Editor 에서 이 파일 전체를 한 번 실행하세요. (여러 번 실행해도 안전, 기존 데이터는 건드리지 않음)
   schema.sql 을 새로 실행했다면 이미 들어 있습니다. */
create table if not exists events (
  id         bigint generated always as identity primary key,
  uid        uuid not null references members(uid) on delete cascade,
  title      text not null check (char_length(title) between 1 and 60),
  kind       text not null default '기타' check (kind in ('세미나','학회','마감','회의','회식','기타')),
  day_from   date not null,
  day_to     date not null,
  time_start time(0),
  place      text not null default '' check (char_length(place) <= 60),
  memo       text not null default '' check (char_length(memo) <= 300),
  remind     text[] not null default '{}',
  all_members boolean not null default true,       -- true: 구성원 전체 참여
  attendees  bigint[] not null default '{}',        -- all_members=false 일 때 참여자(members.seq)
  remind_min int check (remind_min between 1 and 1440),
  series     uuid,
  created_at timestamptz not null default now(),
  check (day_to >= day_from),
  check (remind <@ array['day_before','same_day','hour_before']::text[]),
  check (not ('hour_before' = any(remind)) or time_start is not null)
);
alter table events add column if not exists all_members boolean not null default true;
alter table events add column if not exists attendees bigint[] not null default '{}';
alter table events add column if not exists color text check (color ~ '^#[0-9a-fA-F]{6}$');  -- '기타' 일정의 직접 고른 색(없으면 기본 회색)
alter table events add column if not exists time_end time(0);  -- 종료 시간(선택, 시작 시간이 있을 때만)
alter table events add column if not exists rule jsonb;  -- 반복 규칙(같은 series 의 모든 행이 같은 값). forever=true 면 필요할 때 자동으로 이어서 만들어요.
alter table events add column if not exists series uuid;  -- 반복 일정은 같은 series 값을 공유합니다.
alter table events add column if not exists remind_min int check (remind_min between 1 and 1440);  -- 시작 몇 분 전에 알릴지(직접 입력, 시간이 있는 일정만)
-- 예전의 '1시간 전' 알림은 직접 입력 방식(60분 전)으로 옮깁니다.
update events set remind_min = 60, remind = array_remove(remind, 'hour_before') where 'hour_before' = any(remind);
create index if not exists events_day on events (day_from, day_to);
create index if not exists events_series on events (series) where series is not null;
-- 예전에 만든 반복 일정(규칙이 없는 것)은 간격이 일정하면 규칙을 되살려 둡니다. (한 번만 채우고, 이미 있으면 건드리지 않아요)
with d as (
  select series, day_from, day_from - lag(day_from) over (partition by series order by day_from) as gap
    from events where series is not null and rule is null),
s as (select series, min(day_from) as f, count(*) as n, min(gap) as g, max(gap) as g2 from d group by series)
update events e set rule = jsonb_build_object('unit', case when s.g % 7 = 0 then 'week' else 'day' end,
       'every', case when s.g % 7 = 0 then s.g / 7 else s.g end, 'weekdays', to_jsonb(array[extract(dow from s.f)::int]),
       'forever', false, 'count', s.n, 'start', s.f)
  from s where e.series = s.series and e.rule is null and s.n >= 2 and s.g > 0 and s.g = s.g2;

alter table events enable row level security;
revoke all on events from anon, authenticated;

create or replace function _event_json(e events, me members) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'kind', e.kind, 'color', e.color, 'rule', e.rule, 'n', case when e.series is null then 1 else (select count(*) from events x where x.series = e.series) end, 'from', e.day_from, 'to', e.day_to,
    'time', to_char(e.time_start, 'HH24:MI'), 'time_end', to_char(e.time_end, 'HH24:MI'), 'place', e.place, 'memo', e.memo, 'remind', to_jsonb(e.remind), 'remind_min', e.remind_min, 'repeat', (e.series is not null),
    'by', (select name from members where uid = e.uid), 'can', (e.uid = me.uid or me.is_admin),
    'all', e.all_members, 'mine', (e.all_members or me.seq = any(e.attendees)),
    'who', case when e.all_members then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('seq', m.seq, 'name', m.name) order by m.seq)
                                                                    from members m where m.active and m.seq = any(e.attendees)), '[]'::jsonb) end)
$$;

-- 반복 규칙 검증·정리 (시작일 p_from 기준)
create or replace function _event_rule(p_from date, p_repeat jsonb) returns jsonb
language plpgsql as $$
declare
  unit text := p_repeat->>'unit';
  every int := coalesce(nullif(p_repeat->>'every', '')::int, 1);
  until date := nullif(p_repeat->>'until', '')::date;
  cnt int := nullif(p_repeat->>'count', '')::int;
  forever boolean := coalesce((p_repeat->>'forever')::boolean, false);
  wds int[];
begin
  if unit is null or unit not in ('day','week','month','year') then raise exception '반복 주기를 골라 주세요.'; end if;
  if every not between 1 and 99 then raise exception '반복 간격은 1~99 사이로 입력해 주세요.'; end if;
  if forever then until := null; cnt := null; end if;
  if not forever and until is null and cnt is null then raise exception '반복이 끝나는 시점을 정해 주세요.'; end if;
  if cnt is not null and cnt not between 2 and 100 then raise exception '반복 횟수는 2~100번 사이로 입력해 주세요.'; end if;
  if until is not null and until < p_from then raise exception '반복 종료일이 시작일보다 빠를 수 없어요.'; end if;
  wds := array(select distinct x::int from jsonb_array_elements_text(coalesce(p_repeat->'weekdays', '[]'::jsonb)) x order by 1);
  if cardinality(wds) = 0 then wds := array[extract(dow from p_from)::int]; end if;
  if exists (select 1 from unnest(wds) x where x not between 0 and 6) then raise exception '요일이 올바르지 않아요.'; end if;
  return jsonb_strip_nulls(jsonb_build_object('unit', unit, 'every', every, 'weekdays', to_jsonb(wds), 'forever', forever,
                                              'until', until, 'count', cnt, 'start', p_from));
end $$;

-- 규칙대로 p_upto 까지의 날짜 목록 (p_after 보다 뒤의 날짜만)
create or replace function _event_dates(p_rule jsonb, p_upto date, p_after date default null) returns date[]
language plpgsql as $$
declare
  st date := (p_rule->>'start')::date;
  unit text := p_rule->>'unit';
  every int := (p_rule->>'every')::int;
  cnt int := nullif(p_rule->>'count', '')::int;
  until date := nullif(p_rule->>'until', '')::date;
  wds int[] := array(select x::int from jsonb_array_elements_text(p_rule->'weekdays') x);
  lim date := least(p_upto, coalesce(until, p_upto));
  ds date[] := '{}'; d date; k int := 0; ws date; w int; n int := 0;
begin
  loop
    exit when k > 2500 or (cnt is not null and n >= cnt);
    if unit = 'week' then
      ws := (st - extract(dow from st)::int) + 7 * every * k;
      exit when ws > lim;
      foreach w in array wds loop
        d := ws + w;
        if d >= st and d <= lim and (cnt is null or n < cnt) then
          n := n + 1;
          if p_after is null or d > p_after then ds := ds || d; end if;
        end if;
      end loop;
    else
      d := case unit when 'day' then st + every * k
                     when 'month' then (st + make_interval(months => every * k))::date
                     else (st + make_interval(years => every * k))::date end;
      exit when d > lim;
      n := n + 1;
      if p_after is null or d > p_after then ds := ds || d; end if;
    end if;
    k := k + 1;
  end loop;
  return ds;
end $$;

-- "계속 반복" 일정을 p_upto(최대 오늘+3년)까지 이어서 만들어 둡니다. 달력을 열 때마다 필요한 만큼만 채워요.
create or replace function _event_extend(p_upto date) returns void
language plpgsql security definer set search_path = public as $$
declare today date := _now()::date; upto date := least(p_upto, today + 1095); s events; ds date[];
begin
  if not exists (select 1 from events where (rule->>'forever')::boolean and (rule->>'gen')::date < upto) then return; end if;
  perform pg_advisory_xact_lock(77123);
  for s in select distinct on (series) * from events where (rule->>'forever')::boolean and (rule->>'gen')::date < upto order by series, day_from desc loop
    ds := _event_dates(s.rule, upto, (s.rule->>'gen')::date);
    insert into events (uid, title, kind, day_from, day_to, time_start, time_end, place, memo, remind, all_members, attendees, remind_min, series, color, rule)
    select s.uid, s.title, s.kind, x, x + (s.day_to - s.day_from), s.time_start, s.time_end, s.place, s.memo, s.remind, s.all_members, s.attendees, s.remind_min, s.series, s.color,
           s.rule || jsonb_build_object('gen', upto)
      from unnest(ds) x;
    update events set rule = rule || jsonb_build_object('gen', upto) where series = s.series;
  end loop;
end $$;

-- 한 달 일정 + 앞으로 5개 + 그 달 공휴일
create or replace function event_month(p_month text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me members := _me();
  today date := _now()::date;
  m0 date := date_trunc('month', case when p_month ~ '^\d{4}-\d{2}$' then (p_month || '-01')::date else today end)::date;
  m1 date := (m0 + interval '1 month')::date;
begin
  perform _event_extend(greatest(m1, today + 400));
  return jsonb_build_object(
    'month', to_char(m0, 'YYYY-MM'), 'today', today,
    'events', coalesce((select jsonb_agg(_event_json(e, me) order by e.day_from, e.time_start nulls first, e.id)
                          from events e where e.day_from < m1 and e.day_to >= m0), '[]'::jsonb),
    'upcoming', coalesce((select jsonb_agg(_event_json(e, me) order by e.day_from, e.time_start nulls first, e.id) from (
                  select * from (
                    select distinct on (coalesce(series::text, id::text)) * from events where day_to >= today
                     order by coalesce(series::text, id::text), day_from, time_start nulls first, id) d
                   order by day_from, time_start nulls first, id limit 5) e), '[]'::jsonb),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'name', name)) from holidays where day >= m0 and day < m1), '[]'::jsonb));
end $$;

-- 알림용: 오늘·내일 시작하고 알림이 켜진 일정
create or replace function event_notice() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me members := _me(); today date := _now()::date;
begin
  perform _event_extend(today + 400);
  return coalesce((select jsonb_agg(_event_json(e, me) order by e.day_from, e.time_start nulls first, e.id)
                     from events e where e.day_from between today and today + 1 and (cardinality(e.remind) > 0 or e.remind_min is not null)
                       and (e.all_members or me.seq = any(e.attendees))), '[]'::jsonb);
end $$;

drop function if exists event_save(bigint, text, text, date, date, text, text, text, text[]);
drop function if exists event_save(bigint, text, text, date, date, text, text, text, text[], boolean, bigint[]);
drop function if exists event_save(bigint, text, text, date, date, text, text, text, text[], boolean, bigint[], int);
drop function if exists event_save(bigint, text, text, date, date, text, text, text, text[], boolean, bigint[], int, text, jsonb);
drop function if exists event_save(bigint, text, text, date, date, text, text, text, text[], boolean, bigint[], int, text, jsonb, text);
drop function if exists event_delete(bigint);

-- 참여자 후보(활성 구성원)
create or replace function event_members() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me members := _me();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('seq', seq, 'name', name, 'me', uid = me.uid) order by seq) from members where active), '[]'::jsonb);
end $$;

/* 일정 등록·수정
   p_id null  : 새로 등록. p_repeat 가 있으면 반복 일정으로 한꺼번에 등록
                p_repeat = {"unit":"day|week|month|year","every":1,"weekdays":[1,3],"until":"2027-03-01","count":10}
   p_id 있음  : 수정(본인 또는 관리자). 반복 일정이면 p_scope = one(이 일정만) | following(이 일정과 이후) | all(전체) */
create or replace function event_save(p_id bigint, p_title text, p_kind text, p_from date, p_to date, p_time text,
                                      p_place text, p_memo text, p_remind text[], p_all boolean default true, p_attendees bigint[] default '{}',
                                      p_remind_min int default null, p_scope text default 'one', p_repeat jsonb default null, p_color text default null, p_time_end text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me members := _me();
  today date := _now()::date;
  t time(0);
  te time(0);
  rem text[] := coalesce(p_remind, '{}');
  col text := case when p_kind = '기타' then nullif(btrim(coalesce(p_color, '')), '') else null end;
  who bigint[] := '{}';
  e events; old events;
  dur int; delta int; owner events.uid%type; rl jsonb; hz date; fd date;
  ds date[] := '{}'; sid uuid;
begin
  if btrim(coalesce(p_title, '')) = '' then raise exception '제목을 입력해 주세요.'; end if;
  if char_length(btrim(p_title)) > 60 then raise exception '제목은 60자까지 쓸 수 있어요.'; end if;
  if p_kind is null or p_kind not in ('세미나','학회','마감','회의','회식','기타') then raise exception '종류를 골라 주세요.'; end if;
  if col is not null and col !~ '^#[0-9a-fA-F]{6}$' then raise exception '색을 다시 골라 주세요.'; end if;
  if p_from is null then raise exception '날짜를 골라 주세요.'; end if;
  p_to := coalesce(p_to, p_from);
  if p_to < p_from then raise exception '끝나는 날이 시작하는 날보다 빠를 수 없어요.'; end if;
  if p_to - p_from > 60 then raise exception '일정은 최대 61일까지 등록할 수 있어요.'; end if;
  if p_from < today - 31 or p_from > today + 800 then raise exception '날짜가 너무 멀어요.'; end if;
  if char_length(coalesce(p_place, '')) > 60 then raise exception '장소는 60자까지 쓸 수 있어요.'; end if;
  if char_length(coalesce(p_memo, '')) > 300 then raise exception '메모는 300자까지 쓸 수 있어요.'; end if;
  if coalesce(p_time, '') <> '' then
    if p_time !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception '시간 형식이 올바르지 않아요.'; end if;
    t := p_time::time;
  end if;
  if coalesce(p_time_end, '') <> '' then
    if t is null then raise exception '종료 시간은 시작 시간을 정해야 쓸 수 있어요.'; end if;
    if p_time_end !~ '^([01]\d|2[0-3]):[0-5]\d$' then raise exception '종료 시간 형식이 올바르지 않아요.'; end if;
    te := p_time_end::time;
    if p_to is not null and p_to = p_from and te <= t then raise exception '종료 시간은 시작 시간보다 늦어야 해요.'; end if;
  end if;
  if not (rem <@ array['day_before','same_day']::text[]) then raise exception '알림 종류가 올바르지 않아요.'; end if;
  if p_remind_min is not null then
    if p_remind_min not between 1 and 1440 then raise exception '알림 시간은 1분~24시간 전까지 정할 수 있어요.'; end if;
    if t is null then raise exception '직접 정하는 알림은 시간을 정해야 쓸 수 있어요.'; end if;
  end if;
  rem := (select coalesce(array_agg(distinct x), '{}') from unnest(rem) x);

  p_all := coalesce(p_all, true);
  if not p_all then
    who := (select coalesce(array_agg(distinct m.seq order by m.seq), '{}') from members m where m.active and m.seq = any(coalesce(p_attendees, '{}')));
    if cardinality(who) = 0 then raise exception '참여자를 한 명 이상 골라 주세요.'; end if;
    if cardinality(who) <> (select count(distinct x) from unnest(p_attendees) x) then raise exception '참여자 목록이 올바르지 않아요.'; end if;
  end if;
  dur := p_to - p_from;
  owner := me.uid;

  if p_id is not null then
    select * into old from events where id = p_id and (uid = me.uid or me.is_admin);
    if not found then raise exception '수정할 수 없는 일정이에요.'; end if;
    if p_scope is null or p_scope not in ('one','following','all') then raise exception '수정 범위가 올바르지 않아요.'; end if;
    owner := old.uid;
    if p_repeat is null then
      -- 반복 규칙은 그대로 두고 내용만 고침
      if old.series is null or p_scope = 'one' then
        update events set title = btrim(p_title), kind = p_kind, day_from = p_from, day_to = p_to, time_start = t, time_end = te,
               place = btrim(coalesce(p_place, '')), memo = btrim(coalesce(p_memo, '')), remind = rem, all_members = p_all, attendees = who, remind_min = p_remind_min, color = col
         where id = p_id returning * into e;
      else
        delta := p_from - old.day_from;
        update events set title = btrim(p_title), kind = p_kind, day_from = day_from + delta, day_to = day_from + delta + dur, time_start = t, time_end = te,
               place = btrim(coalesce(p_place, '')), memo = btrim(coalesce(p_memo, '')), remind = rem, all_members = p_all, attendees = who, remind_min = p_remind_min, color = col
         where series = old.series and (p_scope = 'all' or day_from >= old.day_from);
        select * into e from events where id = p_id;
      end if;
      return _event_json(e, me);
    end if;
    -- 반복 규칙을 바꾸는 경우: 해당 범위의 일정을 지우고 새 규칙으로 다시 만듦
    if old.series is not null and p_scope = 'one' then
      raise exception '반복 설정을 바꾸려면 "이 일정과 이후 일정" 또는 "모든 일정"을 골라 주세요.';
    end if;
    if old.series is null then
      delete from events where id = p_id;
    elsif p_scope = 'following' then
      delete from events where series = old.series and day_from >= old.day_from;
      -- 앞쪽 일정은 여기서 끝나도록 정리 (계속 반복이 다시 이어지지 않게)
      update events set rule = case when rule is null then null
                                    else (rule - 'count') || jsonb_build_object('forever', false, 'until', (select max(x.day_from) from events x where x.series = old.series)) end
       where series = old.series;
    else
      select min(day_from) into fd from events where series = old.series;
      p_from := p_from - (old.day_from - fd);
      p_to := p_from + dur;
      delete from events where series = old.series;
    end if;
  end if;

  -- 반복 날짜 만들기
  if p_repeat is null then
    ds := array[p_from];
  else
    rl := _event_rule(p_from, p_repeat);
    if (rl->>'forever')::boolean then
      hz := greatest(p_from, today) + 365;
      ds := _event_dates(rl, hz);
      rl := rl || jsonb_build_object('gen', hz);
      if cardinality(ds) > 400 then raise exception '반복 간격이 너무 짧아요. 간격을 늘려 주세요.'; end if;
    else
      ds := _event_dates(rl, today + 800);
      if cardinality(ds) > 100 then raise exception '반복은 최대 100번까지 등록할 수 있어요.'; end if;
    end if;
    if cardinality(ds) = 0 then raise exception '반복 조건에 맞는 날짜가 없어요.'; end if;
  end if;

  if (select count(*) from events where uid = owner and day_to >= today) + cardinality(ds) > 1500 then raise exception '등록한 일정이 너무 많아요.'; end if;
  sid := case when cardinality(ds) > 1 then gen_random_uuid() else null end;
  insert into events (uid, title, kind, day_from, day_to, time_start, time_end, place, memo, remind, all_members, attendees, remind_min, series, color, rule)
  select owner, btrim(p_title), p_kind, x, x + dur, t, te, btrim(coalesce(p_place, '')), btrim(coalesce(p_memo, '')), rem, p_all, who, p_remind_min, sid, col,
         case when sid is not null then rl else null end
    from unnest(ds) x;
  select * into e from events where uid = owner and day_from = ds[1] and title = btrim(p_title) order by id desc limit 1;
  return _event_json(e, me);
end $$;

-- 삭제: 반복 일정이면 p_scope = one(이 일정만) | following(이 일정과 이후) | all(전체)
create or replace function event_delete(p_id bigint, p_scope text default 'one') returns void
language plpgsql security definer set search_path = public as $$
declare me members := _me(); e events;
begin
  select * into e from events where id = p_id and (uid = me.uid or me.is_admin);
  if not found then raise exception '삭제할 수 없는 일정이에요.'; end if;
  if p_scope is null or p_scope not in ('one','following','all') then raise exception '삭제 범위가 올바르지 않아요.'; end if;
  if e.series is null or p_scope = 'one' then
    delete from events where id = p_id;
  elsif p_scope = 'following' then
    delete from events where series = e.series and day_from >= e.day_from;
    update events set rule = case when rule is null then null
                                  else (rule - 'count') || jsonb_build_object('forever', false, 'until', (select max(x.day_from) from events x where x.series = e.series)) end
     where series = e.series;
  else
    delete from events where series = e.series;
  end if;
end $$;

revoke execute on function _event_json(events, members), _event_rule(date, jsonb), _event_dates(jsonb, date, date), _event_extend(date), event_month(text), event_notice(), event_members(),
  event_save(bigint, text, text, date, date, text, text, text, text[], boolean, bigint[], int, text, jsonb, text, text), event_delete(bigint, text) from public, anon, authenticated;
grant execute on function event_month(text), event_notice(), event_members(),
  event_save(bigint, text, text, date, date, text, text, text, text[], boolean, bigint[], int, text, jsonb, text, text), event_delete(bigint, text) to authenticated;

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

-- 지각비는 직위가 있고 학부생이 아닌 사람에게만 부과합니다. (지각 시간은 기록하되 금액은 0원)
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
  insert into attendance (day, uid, at_time, late_min, fee, waived, extra_min, lat, lng, accuracy, dist)
  values (d, m.uid, date_trunc('minute', ts)::time, late, case when m.rank is not null and m.rank <> '학부생' then late * _setting('fee_per_min')::int else 0 end,
          exists (select 1 from leave_requests where uid = m.uid and status = '승인' and d between day_from and day_to),
          extra, p_lat, p_lng, round(p_accuracy), dist);
  return jsonb_build_object('at', to_char(ts, 'HH24:MI'));
end $$;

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

/* ──────────────────────────────────────────────────────────────
   장부 자동 기록 (여러 번 실행해도 안전, 기존 데이터는 지우지 않습니다)

   돈이 오가는 일이 생기면 장부에 알아서 기록됩니다.
   · 구성원이 '송금했어요' → 수입(지각비 계정)으로 기록, 메모는 '입금 확인 전'
       관리자 '입금 확인' → 메모가 '입금 확인'으로 바뀜 / '확인 취소' → 다시 '입금 확인 전'
       관리자 '반려' → 기록을 지우지 않고 '무효'(이유: 납부 요청 반려)로 표시
   · 관리자가 '납부 완료로 처리(현금 등)' → 수입(지각비 계정)으로 기록 / '미납으로 되돌리기' → 무효 처리
       (이미 송금 요청으로 기록된 날짜는 중복해서 기록하지 않습니다)
   · 비품이 '구매완료'가 되면 → 지출(연구비 계정, 항목 '비품', 금액 = 단가 × 수량)으로 기록
       단가가 없으면 장부에 기록되지 않습니다. (장부 메뉴에서 직접 추가하세요)
   · 이미 처리된 예전 건은 장부에 소급해서 넣지 않습니다.
   ────────────────────────────────────────────────────────────── */

alter table ledger add column if not exists auto_key text;   -- 자동 기록의 출처 표시 (예: pay:12)
create unique index if not exists ledger_auto_key on ledger (auto_key) where auto_key is not null and not voided;

-- 계정 이름 고르기: 원하는 이름이 목록에 있으면 그것, 없으면 첫 번째 계정
create or replace function _ledger_account(p_want text) returns text
language sql stable security definer set search_path = public as $$
  select case when p_want = any(_list('ledger_accounts')) then p_want else (_list('ledger_accounts'))[1] end
$$;

-- 같은 출처(p_key)로 이미 기록된 것이 있으면 고치고, 없으면 새로 넣습니다.
create or replace function _ledger_auto(p_key text, p_account text, p_kind text, p_category text,
                                        p_amount bigint, p_memo text, p_by uuid) returns void
language plpgsql security definer set search_path = public as $$
declare acct text := _ledger_account(p_account);
begin
  if acct is null or p_amount is null or p_amount < 1 then return; end if;
  update ledger set amount = p_amount, memo = p_memo where auto_key = p_key and not voided;
  if not found then
    insert into ledger (day, account, kind, category, amount, memo, created_by, auto_key)
    values (_now()::date, acct, p_kind, coalesce(p_category, ''), p_amount, p_memo, p_by, p_key);
  end if;
end $$;

create or replace function _ledger_auto_memo(p_key text, p_memo text) returns void
language sql security definer set search_path = public as $$
  update ledger set memo = p_memo where auto_key = p_key and not voided
$$;

create or replace function _ledger_auto_void(p_key text, p_reason text, p_by uuid) returns void
language sql security definer set search_path = public as $$
  update ledger set voided = true, void_reason = p_reason, voided_by = p_by, voided_at = now()
   where auto_key = p_key and not voided
$$;

/* ── 송금했어요 ─────────────────────────────────── */
create or replace function app_pay(p_days text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  m members := _me();
  days date[];
  amount int;
  n int;
  pid bigint;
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
  insert into pay_requests (uid, days, amount) values (m.uid, days, amount) returning id into pid;
  perform _ledger_auto('pay:' || pid, '지각비', '수입', '', amount, '지각비 납부 · ' || m.name || ' · 입금 확인 전', m.uid);
  return jsonb_build_object('amount', amount);
end $$;

create or replace function admin_confirm_pay(p_id bigint, p_done boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r pay_requests; nm text;
begin
  perform _admin();
  select * into r from pay_requests where id = p_id for update;
  if not found then raise exception '요청을 찾을 수 없습니다.'; end if;
  update pay_requests set confirmed = p_done, confirmed_at = case when p_done then now() end where id = p_id;
  update attendance set pay_status = case when p_done then '완료' else '확인중' end
   where uid = r.uid and day = any(r.days);
  select name into nm from members where uid = r.uid;
  perform _ledger_auto_memo('pay:' || p_id, '지각비 납부 · ' || coalesce(nm, '') || case when p_done then ' · 입금 확인' else ' · 입금 확인 전' end);
  return '{}'::jsonb;
end $$;

create or replace function admin_reject_pay(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r pay_requests; a members := _admin();
begin
  select * into r from pay_requests where id = p_id for update;
  if not found then raise exception '요청을 찾을 수 없습니다.'; end if;
  if r.confirmed then raise exception '이미 확인된 요청입니다. 확인을 먼저 취소해 주세요.'; end if;
  update attendance set pay_status = '' where uid = r.uid and day = any(r.days) and pay_status = '확인중';
  perform _ledger_auto_void('pay:' || p_id, '납부 요청 반려', a.uid);
  delete from pay_requests where id = p_id;
  return '{}'::jsonb;
end $$;

/* ── 현금 등으로 납부 완료 처리 ─────────────────── */
create or replace function admin_record(p_uid uuid, p_day date, p_action text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a members := _admin(); old attendance; nm text; k text := 'cash:' || p_uid || ':' || p_day;
begin
  if p_action not in ('waive', 'unwaive', 'paid', 'unpaid') then raise exception '알 수 없는 작업입니다.'; end if;
  select * into old from attendance where uid = p_uid and day = p_day for update;
  if not found then raise exception '해당 날짜의 출석 기록이 없습니다.'; end if;
  update attendance set
    waived = case p_action when 'waive' then true when 'unwaive' then false else waived end,
    pay_status = case p_action when 'paid' then '완료' when 'unpaid' then '' else pay_status end
   where uid = p_uid and day = p_day;
  if p_action = 'paid' and old.pay_status = '' and old.fee > 0 and not old.waived then
    select name into nm from members where uid = p_uid;
    perform _ledger_auto(k, '지각비', '수입', '', old.fee, '지각비 현금 납부 · ' || coalesce(nm, '') || ' · ' || to_char(p_day, 'YYYY-MM-DD') || ' 분', a.uid);
  elsif p_action = 'unpaid' then
    perform _ledger_auto_void(k, '미납으로 되돌림', a.uid);
  end if;
  return '{}'::jsonb;
end $$;

/* ── 비품 구매완료 ──────────────────────────────── */
create or replace function admin_supply(p_id bigint, p_status text, p_note text default '', p_price int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r supply_requests; a members := _admin(); price int; nm text;
begin
  select * into r from supply_requests where id = p_id for update;
  if not found then raise exception '요청을 찾을 수 없습니다.'; end if;
  if not ((r.status = '요청' and p_status in ('승인', '반려'))
       or (r.status = '승인' and p_status in ('구매완료', '반려'))
       or (r.status = '구매완료' and p_status = '수령')) then
    raise exception '% 상태에서는 %(으)로 바꿀 수 없습니다.', r.status, p_status;
  end if;
  update supply_requests set status = p_status, admin_note = coalesce(nullif(btrim(p_note), ''), admin_note),
         unit_price = coalesce(p_price, unit_price), updated_at = now() where id = p_id;
  if p_status = '구매완료' then
    price := coalesce(p_price, r.unit_price);
    if price is not null and price > 0 then
      select name into nm from members where uid = r.uid;
      perform _ledger_auto('supply:' || p_id, '연구비', '지출', '비품', price::bigint * r.qty,
                           '비품 구매 · ' || r.item || ' × ' || r.qty || ' · ' || coalesce(nm, ''), a.uid);
    end if;
  end if;
  return '{}'::jsonb;
end $$;

revoke execute on function _ledger_account(text), _ledger_auto(text, text, text, text, bigint, text, uuid),
  _ledger_auto_memo(text, text), _ledger_auto_void(text, text, uuid),
  app_pay(text[]), admin_confirm_pay(bigint, boolean), admin_reject_pay(bigint),
  admin_record(uuid, date, text), admin_supply(bigint, text, text, int) from public, anon, authenticated;
grant execute on function app_pay(text[]), admin_confirm_pay(bigint, boolean), admin_reject_pay(bigint),
  admin_record(uuid, date, text), admin_supply(bigint, text, text, int) to authenticated;

/* ──────────────────────────────────────────────────────────────
   알림 '읽음' 표시를 서버에 저장 (여러 번 실행해도 안전, 기존 데이터는 지우지 않습니다)
   브라우저 캐시를 지우거나 다른 기기에서 로그인해도 읽은 알림이 다시 뜨지 않습니다.
   ────────────────────────────────────────────────────────────── */
create table if not exists member_seen (
  uid        uuid primary key references members(uid) on delete cascade,
  supply     jsonb,                              -- 비품·면제 알림: {번호: 상태} (null이면 아직 한 번도 열지 않음)
  events     jsonb not null default '{}'::jsonb, -- 일정 알림: {일정번호:종류 → 시작일}
  updated_at timestamptz not null default now()
);
alter table member_seen enable row level security;
revoke all on member_seen from anon, authenticated;

create or replace function my_seen() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m members := _me(); r member_seen;
begin
  select * into r from member_seen where uid = m.uid;
  return jsonb_build_object('supply', r.supply, 'events', coalesce(r.events, '{}'::jsonb));
end $$;

-- 바뀐 항목만 보내면 기존 값과 합쳐서 저장합니다.
create or replace function set_my_seen(p_supply jsonb default null, p_events jsonb default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m members := _me();
begin
  if (p_supply is not null and jsonb_typeof(p_supply) <> 'object') or (p_events is not null and jsonb_typeof(p_events) <> 'object')
     or length(coalesce(p_supply::text, '')) > 50000 or length(coalesce(p_events::text, '')) > 50000 then
    raise exception '올바르지 않은 값입니다.';
  end if;
  insert into member_seen (uid, supply, events)
  values (m.uid, p_supply, coalesce(p_events, '{}'::jsonb))
  on conflict (uid) do update set
    supply = case when p_supply is null then member_seen.supply else coalesce(member_seen.supply, '{}'::jsonb) || p_supply end,
    events = case when p_events is null then member_seen.events else member_seen.events || p_events end,
    updated_at = now();
  if (select length(events::text) from member_seen where uid = m.uid) > 100000 then
    update member_seen set events = '{}'::jsonb where uid = m.uid;   -- 너무 쌓이면 오래된 표시를 비웁니다. (지난 일정 알림이라 영향 없음)
  end if;
  return '{}'::jsonb;
end $$;

revoke execute on function my_seen(), set_my_seen(jsonb, jsonb) from public, anon, authenticated;
grant execute on function my_seen(), set_my_seen(jsonb, jsonb) to authenticated;

/* ──────────────────────────────────────────────────────────────
   연구실 입장·퇴장 알림 (여러 번 실행해도 안전, 기존 데이터는 지우지 않습니다)
   · 입장: 출석체크를 하면 / 퇴장: '야근시간 적립'(퇴근) 버튼을 누르면
   · 오늘 입장·퇴장한 다른 구성원을 알림 종에 보여줍니다. (내 것은 제외, 어제 것은 자동으로 사라짐)
   · 새 표는 없고, 기존 출석·야근 기록을 읽기만 합니다. (위치 좌표는 내보내지 않습니다)
   ────────────────────────────────────────────────────────────── */
create or replace function presence_notice() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m members := _me(); t date := _now()::date;
begin
  return coalesce((
    select jsonb_agg(x order by x ->> 'at' desc) from (
      select jsonb_build_object('key', 'in:' || a.uid || ':' || a.day, 'kind', 'in',
               'name', mm.name, 'at', to_char(a.at_time, 'HH24:MI')) x
        from attendance a join members mm on mm.uid = a.uid
       where a.day = t and a.uid <> m.uid and mm.active
      union all
      select jsonb_build_object('key', 'out:' || o.uid || ':' || o.day, 'kind', 'out',
               'name', mm.name, 'at', to_char(o.at_time, 'HH24:MI'))
        from overtime o join members mm on mm.uid = o.uid
       where o.day = t and o.uid <> m.uid and mm.active
    ) z), '[]'::jsonb);
end $$;

revoke execute on function presence_notice() from public, anon, authenticated;
grant execute on function presence_notice() to authenticated;

/* ──────────────────────────────────────────────────────────────
   내 지각비 납부가 확인되면 알림 (여러 번 실행해도 안전, 기존 데이터는 지우지 않습니다)
   · 관리자가 '입금 확인'을 누른 뒤 3일 동안 알림 종에 보여줍니다. (확인하면 사라짐)
   · 새 표는 없고, 기존 납부 요청 기록을 읽기만 합니다.
   ────────────────────────────────────────────────────────────── */
create or replace function my_pay_notice() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m members := _me();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('key', 'pay:' || r.id, 'amount', r.amount,
             'at', to_char(r.confirmed_at at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI')) order by r.confirmed_at desc)
      from pay_requests r
     where r.uid = m.uid and r.confirmed and r.confirmed_at > now() - interval '3 days'), '[]'::jsonb);
end $$;

revoke execute on function my_pay_notice() from public, anon, authenticated;
grant execute on function my_pay_notice() to authenticated;
