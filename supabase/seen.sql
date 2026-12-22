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
