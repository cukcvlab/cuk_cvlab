/* ── 관리자 통계 (대시보드 '통계' 카드) ─────────────────
   Supabase SQL Editor 에서 이 파일 전체를 한 번 실행하세요. (여러 번 실행해도 안전)
   schema.sql 을 새로 실행했다면 이미 들어 있으니 따로 실행할 필요 없습니다. */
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

grant execute on function admin_stats(text) to authenticated;
