/* ── 지각비 시행 시작: 2026-12-21 이전의 출석·지각비 기록 정리 ──────────
   한 번만 실행하세요. (두 번째 실행은 백업 표가 이미 있어서 멈춥니다)
   지우기 전에 backup_* 표로 복사해 두므로 필요하면 되살릴 수 있습니다.
   구성원·비품·장부·일정·면제 신청 기록은 건드리지 않습니다. */
begin;

-- 1) 백업 (앱에서는 보이지 않는 표)
create table backup_attendance_20261220 as select * from attendance where day < date '2026-12-21';
create table backup_overtime_20261220   as select * from overtime   where day < date '2026-12-21';
create table backup_pay_requests_20261220 as
  select * from pay_requests where (select max(d) from unnest(days) d) < date '2026-12-21';
alter table backup_attendance_20261220 enable row level security;
alter table backup_overtime_20261220 enable row level security;
alter table backup_pay_requests_20261220 enable row level security;
revoke all on backup_attendance_20261220, backup_overtime_20261220, backup_pay_requests_20261220 from anon, authenticated;

-- 2) 삭제: 어제까지의 출석(지각비 포함), 야근 적립, 지각비 납부 요청
delete from pay_requests where (select max(d) from unnest(days) d) < date '2026-12-21';
delete from overtime   where day < date '2026-12-21';
delete from attendance where day < date '2026-12-21';

-- 3) 확인: 남은 기록 수 (오늘 이후만 남아야 합니다)
select (select count(*) from attendance where day < date '2026-12-21') as 어제까지_출석_남음,
       (select count(*) from attendance where day >= date '2026-12-21') as 오늘_이후_출석,
       (select count(*) from backup_attendance_20261220) as 백업된_출석;

commit;
