# cuk_cvlab — CUK CVLab (출석체크 · 비품 청구, React + Supabase)

> 이미 운영 중이면 `supabase/reset.sql` 은 다시 실행하지 마세요(모든 데이터가 지워져요). 기능이 추가될 때는 `supabase/stats.sql` 처럼 데이터를 건드리지 않는 파일만 실행하면 됩니다.

## 처음 한 번 설정
1. Supabase → SQL Editor: (이전 버전을 실행한 적이 있다면 `supabase/reset.sql` 먼저) → `supabase/schema.sql` 전체 Run.
   이미 이메일 인증을 마친 계정은 schema.sql 이 자동으로 구성원에 등록합니다. 동명이인은 허용(계정은 이메일로 구분).
2. Supabase → Authentication
   - URL Configuration: Site URL = `https://cukcvlab.github.io/cuk_cvlab/`, Redirect URLs 에도 같은 주소 추가.
   - Sign In / Providers → Email: "Confirm email" 켜기(기본값), 최소 비밀번호 6자.
   - Emails → SMTP Settings: 사용자 지정 SMTP 설정 (기본 메일 서버는 팀 구성원에게만 시간당 2통). Sender name 에 `CUK CVLab` 입력.
   - Emails → Templates: `supabase/email-templates/` 의 두 파일을 Confirm sign up / Reset password 에 붙여넣기 (사용자 지정 SMTP가 켜져 있어야 저장됨).
3. 앱에서 학교 메일(@catholic.ac.kr)로 가입 → 메일 인증 → 로그인.
4. 첫 관리자 지정 (SQL Editor, 이메일은 본인 것으로):
   `update members set is_admin = true where email = '내이메일@catholic.ac.kr';`

## 개발 / 배포
- `npm install` → `npm run dev`
- main에 push하면 GitHub Actions가 빌드해 GitHub Pages에 올립니다.
- Supabase 주소와 공개 키는 `src/config.js`, 서버 호출은 `src/api.js`. 비밀 키(service_role/secret)는 넣지 마세요.

## 규칙 (모두 DB 함수 안에서 서버가 판정)
평일 10:00~18:00, 분당 지각비(관리 탭 설정), 연구실 반경 안·오차 100m 이하에서만 출석,
오전 6시 전에는 출석 불가(자정~6시는 야근시간 적립), 주말·공휴일은 지각비 없음.
가입 허용 이메일 도메인은 관리 탭 설정(`signup_domain`)에서 바꿉니다. 공휴일은 2026~2027년이 들어 있습니다.

## 기능 추가 SQL (데이터를 지우지 않음)
- `supabase/features.sql` : 지각비 면제 신청, 연구실 장부(영수증 저장소 포함), CSV 내보내기. SQL Editor 에서 한 번 실행.
- `supabase/stats.sql` : 관리자 통계 함수.
- 영수증 사진은 Storage 의 `receipts`(비공개) 버킷에 저장됩니다. 구성원은 볼 수 있고, 올리는 건 관리자만 가능하며 수정·삭제는 할 수 없습니다.
- 장부의 계정(기본 `지각비,연구비`)과 항목(기본 `비품,학회,회식,기타`)은 관리 → 설정에서 쉼표로 바꿀 수 있습니다.
