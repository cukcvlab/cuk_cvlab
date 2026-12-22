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
