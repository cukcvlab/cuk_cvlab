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
