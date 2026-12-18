# cuk_cvlab — 연구실 출석체크 + 비품 청구 (React + Supabase)

## 처음 한 번 설정
1. Supabase 대시보드 → SQL Editor에 `supabase/schema.sql` 전체를 붙여넣고 Run.
2. 같은 곳에서 첫 관리자를 만듭니다. (이름은 본인 것으로)
   `insert into members (name, is_admin) values ('민석', true) on conflict (name) do update set is_admin = true;`
3. 앱에서 그 이름으로 가입하기(비밀번호 정하기) → 로그인 → 관리 탭에서 구성원 추가.
   구성원은 관리자가 이름을 추가해야 가입할 수 있습니다.

## 개발 / 배포
- `npm install` → `npm run dev`
- main에 push하면 GitHub Actions가 빌드해 GitHub Pages에 올립니다.
- Supabase 주소와 공개 키는 `src/config.js`. 서버 호출은 `src/api.js`.
- 비밀 키(service_role / secret)는 코드에 넣지 마세요.

## 규칙 (모두 DB 함수 안에서 서버가 판정)
평일 10:00~18:00, 분당 지각비(설정에서 변경), 연구실 반경 안·오차 100m 이하에서만 출석,
오전 6시 전에는 출석 불가(자정~6시는 야근시간 적립), 주말·공휴일은 지각비 없음.
공휴일은 2026~2027년이 들어 있고, 이후는 관리 탭에서 추가합니다.
