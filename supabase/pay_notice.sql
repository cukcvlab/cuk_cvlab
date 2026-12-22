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
