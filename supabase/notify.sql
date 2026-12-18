/* ── 상단 알림용: app_state 에 관리자 '처리할 일' 개수를 추가 ─────────
   Supabase SQL Editor 에서 이 파일 전체를 한 번 실행하세요.
   함수 하나를 바꿔 끼우는 쿼리라 테이블과 데이터는 그대로예요. (여러 번 실행해도 안전) */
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
