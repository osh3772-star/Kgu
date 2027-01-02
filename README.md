# 대학생zip

경기대생은 학기마다 장학금, 졸업 학점, 마감일을 따로따로 찾다가 때를 놓칩니다. 대학생zip은 내 정보를 한 번 넣으면 조건을 대신 맞춰 보고, 받을 수 있는 장학금과 남은 학점, 마감일을 한 화면에 보여 주는 웹 서비스입니다.

**바로 보기:** https://team03-app.team03click.workers.dev 에서 "데모 학생으로 바로 보기"를 누르면 로그인 없이 결과 화면까지 볼 수 있습니다. 만든 과정과 빌드로그는 [`/making`](https://team03-app.team03click.workers.dev/making)에 있습니다.

## 핵심 기능 3개

| 기능 | 하는 일 | 화면 |
| --- | --- | --- |
| 정보 입력 | 질문 3개로 시작합니다. 한 번 넣은 정보를 장학금, 채용공고, 졸업, 캘린더가 같이 씁니다 | `/start`, `/info` |
| 장학금 추천 | 내 조건과 장학금 조건을 규칙 코드로 비교해 상·중·하로 나누고, 맞는 조건과 더 확인할 조건을 보여 줍니다. 어려운 공고는 AI가 쉬운 말로 풀어 줍니다 | `/recommend`, `/my` |
| 채용공고 추천 | 공고마다 100점 만점으로 점수를 매기고, AI가 맞는 이유와 보강할 스펙을 써 줍니다 | `/jobs` |

이 셋을 돕는 기능으로 마감 달력(`/calendar`), 신청 준비함과 서류함(`/prepare`, `/vault`), 시간표 캡처 읽기(`/timetable`), 장학팀 공지 도우미(`/admin`)가 있습니다.

## AI가 맡는 일

자격이 되는지는 AI가 정하지 않습니다. 판정은 규칙 코드가 하고, AI는 글을 쓰고 그 글을 검사합니다.

| 맡는 쪽 | 하는 일 |
| --- | --- |
| 규칙 코드 | 장학금 상·중·하, 공고 적합도 점수와 지원 대상(장애인 제한경쟁 등), 남은 학점, 마감까지 남은 날 계산, 시간표 캡처에서 수업 칸의 요일·시간 재기 |
| Upstage Solar (`solar-mini-4-5`) | 공고를 쉬운 말로 풀기, 인턴·취업 추천 글 쓰기, 장학팀이 넣은 공지에서 초안과 학생 안내 글 만들기 |
| Gemini Decision 2 (`gemini-decision-2`) | 장학팀 공지 초안을 원문과 대조, 공고 직무 분류, 동의한 챗봇 질문이 무엇을 묻는지 고르기. 하루 100만 토큰을 넘으면 멈춥니다. 2027-01-02까지는 TypeSafe Jev를 썼습니다 |
| DeepSeek V4.1 Flash | 학생이 동의하고 올린 시간표 캡처에서 강의명·강의실 읽기([순서와 시험 결과](docs/timetable.md)) |

추천 글을 판정 AI가 검사하고 다시 쓰게 하는 코드는 있지만, 학생의 조건이 들어가서 지금은 꺼 두었습니다(`DECISION_STUDENT_DATA`). AI가 쓴 글에는 "AI로 생성됨"을 붙입니다.

**가상 데이터로 시연합니다.** 데모 학생과 그 학생이 보는 인턴 공고, 장학팀 체험 공지는 모두 지어낸 예시이고, 실제 학생의 이름·학번·연락처는 AI로 보내지 않습니다. 사이트의 스티커·지갑·휴대폰 그림도 AI(Gemini)로 생성했고 화면 아래에 밝힙니다.

## 배포 주소

| 구성 | 주소 |
| --- | --- |
| 웹 앱 (Workers Static Assets) | https://team03-app.team03click.workers.dev |
| 웹 앱 (Cloudflare Pages) | https://kgu-calendar.pages.dev |
| API (Cloudflare Workers) | https://kgu-api.team03click.workers.dev |

## 빠른 시작

필요 환경: Node.js 22.19 이상, pnpm 12.29.0 (`packageManager` 고정). Windows PowerShell에서는 `corepack pnpm`을 권장합니다.

```powershell
pnpm install
pnpm check        # typecheck + 단위 테스트 + DB(RLS) 검사
pnpm dev:web      # 웹 개발 서버 → http://localhost:8081
pnpm dev:api      # Workers → http://127.0.0.1:8787/health
```

| 하고 싶은 것 | 명령 |
| --- | --- |
| 웹 개발 | `pnpm dev:web` |
| Workers 개발 | `pnpm dev:api` |
| 웹 정적 빌드 | `pnpm export:web` → `apps/app/dist-web` |
| 정적 빌드 미리보기 | `pnpm preview:web` → http://127.0.0.1:4173 |
| 단위 테스트 | `pnpm test` |
| DB 마이그레이션·RLS 검사 (PGlite) | `pnpm test:db` |
| 전체 검사 | `pnpm check` |
| DB 타입 생성 (로컬 / 원격) | `pnpm gen:types` / `pnpm gen:types:remote` |
| 배포 체크리스트 | [docs/deploy.md](docs/deploy.md) |

## 지금 있는 것

2026-12-24 기준입니다.

| 영역 | 현재 상태 |
| --- | --- |
| 웹 앱 `apps/app` | Expo SDK 58 + Expo Router 58 (`output: "static"`, **웹 전용**). 라우트: `/` 대학생zip 첫 화면, `/start` 3단계 빠른 시작, `/my` 내 대학생활(지금 할 일·남은 학점·필수과목·장학금·인턴·마감일), `/info` 내 정보 허브, `/recommend` 장학금·청년정책 추천, `/jobs` 인턴·취업 AI 추천, `/prepare` 신청 준비함, `/vault` 서류함, `/timetable` 시간표, `/calendar` 일정 캘린더, `/contact` 문의하기, `/making` 만든 과정(빌드로그), `/login` 로그인(구글·카카오), `/admin` 공고 관리(`owner`/`staff`), `/dev` 개발자 대시보드(`owner`), `/privacy` 개인정보처리방침, `/terms` 이용약관, `404` |
| 대학생zip | 첫 화면(`/`)·빠른 시작(`/start`)·내 대학생활(`/my`)·인턴 및 취업(`/jobs`)을 한 디자인 톤으로 통합. 경기대 학과·학번별 졸업요건·전공필수·교양표(`packages/scholarship-data`)와 실시간 공고·청년정책을 하나의 프로필(`ManagerProfile.plan`)로 연결 |
| 추천·서류·준비함 | 대표 장학금 18종 + 서버 검수 공고 + 온통청년 청년정책 API(시군구·연령·신청기간 기준) 병합. 적합도는 **규칙 엔진**(`manager-engine.ts`)이 계산(KST 날짜 기준 D-day, 마감 경과 시 `마감 지남`, 조건 미정 공고 `적합도 중` 제한) |
| 미래잡끼 전용 도구 | 유형Ⅰ 자격증 227개·학번별 어학 등급표 금액 추정 + 클라이언트 전용 PDF 합치기(`pdf-lib`)·메일 제목/본문 준비, 유형Ⅱ KGU+ 포인트 등급 및 다음 등급까지 남은 점수 계산 (`packages/scholarship-data`) |
| AI 추천·쉽게 보기 | **Upstage Solar Mini 4.5**(`solar-mini-4-5`, `reasoning_effort: "max"`). `/jobs` 인턴·취업 맞춤 추천(비로그인은 브라우저마다 1회 체험, 서버는 IP마다 하루 5회까지 / 로그인 하루 20회, AI가 실패하면 횟수를 돌려줌, Solar 생성 → 공고가 요구한 항목과 코드로 대조). 데모 학생에게는 예시 공고로 미리 받아 둔 결과(`apps/app/src/content/demo-job-ai.ts`)를 보여 줌, `/recommend` 비카탈로그 공고 온디맨드 쉬운 설명(대표 18종은 0원 정적 설명, 데모 학생에게는 `apps/app/src/content/demo-explain-ai.ts`에 받아 둔 결과). 앱이 대상인지 판정하지 않은 공공데이터 공고에는 AI가 "신청 가능"이라고 쓰지 못하게 막음 |
| 일정·연동 | 검수 완료 일정 월간 캘린더, 내 일정·메모(알림 일수), Google Calendar OAuth(`calendar.events`) 추가·수정·삭제 동기화, 공식 일정 구독 링크(`/api/calendar.ics`), 한국장학재단 공공데이터(`/api/kosaf`) 모집 목록 |
| 관리자 화면 `/admin`·`/dev` | 역할 2단계: `staff`(학교 장학팀) / `owner`(개발자). `/admin` 공고 관리는 둘 다 쓰며 탭 5개: 새 공고 등록(공지 도우미/직접), 검수 대기(원문 대조·조건/제출서류 수정·승인·반려), 공개·숨김, 학생 익명 제보함(`reporter_user_id` 미노출), 인턴·취업 공고. `/dev` 개발자 대시보드는 `owner`만: 확인할 것, 방문 통계(Google Analytics 4 합계), 자동 수집 상태, AI 사용량, 서버 키, 문의함, 장학팀 계정, 공지 수집 출처, 변경 기록. 사람 검수와 자동 공개를 나누는 기준은 [docs/admin.md](docs/admin.md) |
| API `workers/api` | Cloudflare Workers + Wrangler (`placement: gcp:us-central1`). 공개: `/health`, `/api/schedules`, `/api/kosaf`, `/api/calendar.ics` / 학생: `/api/explain`, `/api/reports`, `/api/timetable/read`(시간표 캡처 읽기), `/api/chat`([기룡이 챗봇](docs/giryongi.md)) / 관리자: `/api/extract`, `/api/admin/me`, `/api/admin/schedules`, `/api/admin/drafts/*`, `/api/admin/reports/*` / 개발자: `/api/owner/*`(현황·방문 통계·자동 수집 상태·문의함·계정·출처) / 크론 `0 22 * * *`(07:00 KST, 경기대·사설 IP 차단) |
| DB `supabase/migrations` | 전체 테이블 RLS 활성화. 공개 일정(`schedules`, `sources`, `notices`, `scholarship_rules`), 학생 개인 상태·서류(`manager_states`, `vault_files`, 비공개 `vault` 버킷), 관리자 권한(`admins` `owner`/`staff`), 익명 제보(`schedule_reports` — `service_role` 전용). 졸업요건 테이블(`graduation_requirements`, `graduation_checks`)은 추후 기능 조사를 위해 유지 |
| 공유 패키지 `packages/shared` | zod 스키마(`scheduleTargetSchema`, `aiNoticeDraftSchema`, `draftPatchSchema`, `manualScheduleCreateSchema` 등), 글 쓰는 AI와 판정 AI의 프롬프트·파서, KOSAF 파서, ICS 빌더, 매칭 규칙 |
| 데이터 패키지 `packages/scholarship-data` | 미래잡끼 자격증·어학·KGU+ 포인트 정적 데이터와 추정 계산 순수 함수 |

## 프로젝트 구조

```text
apps/app/
  src/app/            _layout, index, info, recommend, prepare, vault, calendar, login, admin, dev, privacy, terms, +not-found, +html
  src/components/     site/* (화면별 뷰·모달·AI 패널·미래잡끼 패널·관리자 콘솔), public-scholarships-card, calendar-view
  src/content/        scholarship-catalog, easy-explanations, zip, legal, screens
  src/lib/            manager-engine, calendar-engine, live-data, admin-api, dev-api, dev-status, visit-labels, analytics, explain-client, vault-db, vault-remote, google-calendar, pdf-merge
  src/state/          app-store, manager-store
  src/theme/          tokens, site-css
  public/             _headers(CSP·보안 헤더), _redirects, manifest.webmanifest, 아이콘
  scripts/            after-export-web.mts, serve-web.mts
  tests/              engine·explain·live-data·admin·repo-hygiene·content·theme 테스트
workers/api/          Cloudflare Workers (wrangler.jsonc, src/index.ts, extract.ts, gemini.ts, jev.ts, store.ts, admin-ops.ts, owner-ops.ts, visits.ts, cron.ts, kosaf.ts)
packages/shared/      공유 zod 스키마·판정 AI·ICS·KOSAF 파서
packages/scholarship-data/  미래잡끼 유형Ⅰ·Ⅱ 정적 등급표 및 계산 로직
supabase/migrations/  SQL 마이그레이션 및 RLS 정책
supabase/tests/       check-migration.mts (PGlite)
docs/                 architecture.md, design.md, sources.md, deploy.md, testing.md, admin.md
```

## 데이터·보안 원칙

- **원문 링크 필수:** 학생에게 보이는 공고·일정은 공식 원문 URL을 함께 보여 줍니다.
- **초안→검수 원칙:** AI 추출 결과와 크론 수집 결과는 항상 `schedules.status = 'draft'`로 저장되고, 관리자 승인 후 `verified`만 학생에게 보입니다(RLS로도 차단).
- **개인정보 최소 수집:**
  - 학교 포털(KUTIS) 로그인, 주민등록번호, 계좌번호, 실제 소득 금액은 입력 항목으로 받지 않습니다.
  - 이름·학번·연락처·캠퍼스는 미래잡끼 등 제출 서류 준비용 선택 항목이며 본인만 읽고 쓸 수 있고 외부 AI로 보내지 않습니다.
  - 서류함의 `소득·가족 서류`·`통장 사본` 업로드 시 주민번호 뒷자리 미표시 발급본 / 계좌 가림 안내와 확인 체크를 거칩니다.
  - 학생용 `AI 쉽게 보기`는 최초 1회 외부 전송 고지 확인을 받으며, 비식별 조건 요약을 제외하고 공고 내용만 보낼 수도 있습니다.
- **저장소 위생:** `.env`·`apps/app/.env`·`.dev.vars` 등 비밀값 파일은 저장소에 두지 않습니다(`apps/app/tests/repo-hygiene.test.mts`로 자동 검사). 공개 웹 빌드 시에는 세션 환경변수로 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_KOSAF_URL`을 주입하고, Workers 시크릿은 `wrangler secret put`으로만 관리합니다.
- **수집 규칙:** 경기대 사이트(`robots.txt` 차단)는 자동 수집하지 않고 관리자 수동 등록·AI 본문 추출을 기본 경로로 사용합니다.

## 검증 방법

```powershell
# Windows PowerShell 5.1 권장 순서
corepack pnpm -r run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
corepack pnpm --filter @kgu/shared exec tsc --noEmit -p ../../supabase/tsconfig.json; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
corepack pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
corepack pnpm test:db; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

- `corepack pnpm test`: Node 내장 테스트 러너(`node --test`)로 `@kgu/shared`, `@kgu/scholarship-data`, `@kgu/api`, `@kgu/app`(저장소 위생·접근성 대비·정적 내보내기·엔진 회귀 테스트 포함)을 검사합니다.
- `corepack pnpm test:db`: Docker 없이 PGlite 인메모리 PostgreSQL에 `supabase/migrations/*.sql`을 순서대로 적용해 RLS·제약·트리거·권한을 검사합니다.
- CI(`.github/workflows/ci.yml`): `ubuntu-latest`·`windows-latest` 매트릭스로 고정 설치·취약점 검사(`pnpm audit`)·`pnpm check`·`pnpm export:web`을 실행합니다.

## 참고 문서와 남은 TODO

- 공식 사이트·공지 확인 기록: [docs/sources.md](docs/sources.md)
- 아키텍처·디자인·배포·테스트 문서: [docs/architecture.md](docs/architecture.md), [docs/design.md](docs/design.md), [docs/deploy.md](docs/deploy.md), [docs/testing.md](docs/testing.md)
- `TODO(확인 필요)`: 성적표/남은 학점 확인 기능(현재 요건 조사 중, 관련 DB 테이블 유지), 2027-1 국가장학금 2차·미래잡끼 유형Ⅰ/Ⅱ 다음 학기 공고 일정(미공지), 외부 AI API의 보관·학습 정책 문구 최종 확인, 대외 정식 오픈 전 셀프 탈퇴·DB 기반 AI 일일 예산 상한·마감 메일 알림.
