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
