/* ── 공휴일 자동 갱신 (공공데이터포털 · 한국천문연구원 특일 정보) ──────────────────
   준비물
   1) Supabase 대시보드 > Database > Extensions 에서 pg_cron, pg_net 을 켭니다.
   2) 인증키를 Vault 에 저장합니다. (아래 한 줄을 SQL Editor 에서 '따로' 실행. 키는 채팅에 붙여넣지 마세요)
        select vault.create_secret('여기에_일반_인증키', 'holiday_api_key');
   그다음 이 파일을 실행하면 됩니다. 여러 번 실행해도 안전합니다.
   동작: 매일 새벽 올해~2년 뒤의 공휴일을 받아 와서, 표에 없는 날짜만 추가합니다. (있는 날짜는 건드리지 않음) */

-- 예전에 미리 넣어 둔 먼 미래의 선거일은 불확실해서 지웁니다. (발표되면 API가 다시 넣어 줍니다)
delete from holidays
 where day >= date '2028-01-01'
   and name in ('국회의원 선거일', '대통령 선거일', '지방선거일');

create table if not exists holiday_sync (
  id    bigint generated always as identity primary key,
  req   bigint not null,                 -- pg_net 요청 번호
  year  int not null,
  at    timestamptz not null default now(),
  done  boolean not null default false,
  note  text not null default ''
);
alter table holiday_sync enable row level security;
revoke all on holiday_sync from anon, authenticated;

-- 키 가져오기 (Vault). 인코딩된 키는 그대로, 디코딩된 키는 URL용으로 변환합니다.
create or replace function _holiday_key() returns text
language plpgsql security definer set search_path = public as $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'holiday_api_key' limit 1;
  if k is null or btrim(k) = '' then
    raise exception 'Vault 에 holiday_api_key 가 없습니다. 파일 맨 위 안내대로 인증키를 저장해 주세요.';
  end if;
  k := btrim(k);
  if k !~ '%' then
    k := replace(replace(replace(k, '%', '%25'), '+', '%2B'), '/', '%2F');
    k := replace(k, '=', '%3D');
  end if;
  return k;
end $$;

-- 1단계: 올해부터 2년 뒤까지 요청을 보냅니다. (응답은 잠시 뒤 holidays_apply 가 읽습니다)
create or replace function holidays_fetch() returns text
language plpgsql security definer set search_path = public as $$
declare y int; k text := _holiday_key(); r bigint; n int := 0;
begin
  for y in extract(year from (now() at time zone 'Asia/Seoul'))::int .. extract(year from (now() at time zone 'Asia/Seoul'))::int + 2 loop
    select net.http_get(
      url := 'https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo'
             || '?solYear=' || y || '&numOfRows=100&_type=json&ServiceKey=' || k,
      timeout_milliseconds := 20000) into r;
    insert into holiday_sync (req, year) values (r, y);
    n := n + 1;
  end loop;
  return n || '건 요청했어요. 10초쯤 뒤에 select holidays_apply(); 를 실행하세요.';
end $$;

-- 2단계: 받은 응답을 읽어서 표에 없는 공휴일만 추가합니다.
create or replace function holidays_apply() returns text
language plpgsql security definer set search_path = public as $$
declare s record; resp record; j jsonb; items jsonb; it jsonb; added int; total int := 0; out text := '';
begin
  delete from holiday_sync where done and at < now() - interval '30 days';  -- 한 달 지난 기록 정리
  for s in select * from holiday_sync where not done order by id loop
    select * into resp from net._http_response where id = s.req;
    if not found then
      if s.at < now() - interval '1 day' then
        update holiday_sync set done = true, note = '응답이 없어 건너뜀' where id = s.id;
      end if;
      continue;
    end if;
    added := 0;
    begin
      if resp.status_code <> 200 then raise exception 'HTTP %', resp.status_code; end if;
      j := resp.content::jsonb;
      if j #>> '{response,header,resultCode}' <> '00' then
        raise exception '%', coalesce(j #>> '{response,header,resultMsg}', '오류');
      end if;
      items := j #> '{response,body,items,item}';
      if items is null or jsonb_typeof(items) not in ('array', 'object') then
        items := '[]'::jsonb;
      elsif jsonb_typeof(items) = 'object' then
        items := jsonb_build_array(items);
      end if;
      for it in select * from jsonb_array_elements(items) loop
        if it ->> 'isHoliday' = 'Y' then
          insert into holidays (day, name)
          values (to_date(it ->> 'locdate', 'YYYYMMDD'), left(coalesce(nullif(btrim(it ->> 'dateName'), ''), '공휴일'), 40))
          on conflict (day) do nothing;
          if found then added := added + 1; end if;
        end if;
      end loop;
      update holiday_sync set done = true, note = added || '일 추가' where id = s.id;
    exception when others then
      update holiday_sync set done = true, note = '오류: ' || left(sqlerrm, 150) where id = s.id;
    end;
    total := total + added;
    out := out || s.year || '년: ' || (select note from holiday_sync where id = s.id) || E'\n';
  end loop;
  return coalesce(nullif(out, ''), '읽을 응답이 아직 없어요.') || '합계 ' || total || '일 추가';
end $$;

revoke execute on function _holiday_key(), holidays_fetch(), holidays_apply() from public, anon, authenticated;

-- 자동 실행: 매일 새벽 3시(한국)에 요청하고, 10분 뒤 결과를 반영합니다.
do $$
begin
  if to_regnamespace('cron') is null then
    raise notice 'pg_cron 이 꺼져 있어 자동 실행 예약은 건너뜁니다. Extensions 에서 켠 뒤 이 파일을 다시 실행하세요.';
  else
    perform cron.schedule('holidays-fetch', '0 18 * * *', 'select public.holidays_fetch()');
    perform cron.schedule('holidays-apply', '10 18 * * *', 'select public.holidays_apply()');
  end if;
end $$;
