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
