/* ══ 기능 추가: 면제 신청 · 연구실 장부(영수증) · 내보내기 ═══════════════════════════
   Supabase SQL Editor 에서 이 파일 전체를 한 번 실행하세요.
   - 기존 구성원·출석·납부·비품 데이터는 그대로 두는 쿼리입니다. (표 새로 만들기 + 함수 바꿔 끼우기만 함)
   - 여러 번 실행해도 안전합니다.
   - schema.sql 을 새로 실행해서 설치했다면 이미 들어 있으니 따로 실행할 필요가 없습니다. */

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
