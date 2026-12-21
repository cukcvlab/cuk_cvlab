/* 직위 일괄 지정 (rank.sql 을 먼저 실행한 뒤 실행하세요. 여러 번 실행해도 안전합니다) */
update members m set rank = v.rank
  from (values ('김민석','석박통합과정'), ('김건호','학석사연계과정'), ('소예준','학석사연계과정'),
               ('이형민','학석사연계과정'), ('강유나','학부생')) as v(name, rank)
 where btrim(m.name) = v.name;

-- 확인: 이름이 없거나 같은 이름이 둘이면 여기서 보입니다.
select v.name as 이름, count(m.uid) as 일치한_구성원수
  from (values ('김민석'), ('김건호'), ('소예준'), ('이형민'), ('강유나')) v(name)
  left join members m on btrim(m.name) = v.name
 group by v.name order by 1;
