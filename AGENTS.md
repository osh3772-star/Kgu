# AGENTS.md

이 파일은 이 저장소에서 코드를 쓰는 AI 에이전트를 위한 작업 규칙이다. 작업 전에 이 파일과 아래 "부록 A: 아키텍처"까지 끝까지 읽는다. 규칙(1~8장)과 아키텍처가 다르면 아키텍처가 기준이고, 차이를 보고한다.

## 1. 무엇을 만드나

대학생 통합 앱. 첫 대상은 경기대학교.

- 장학금 규칙을 쉬운 말로 풀어 주고, 이번 학기 신청 일정을 캘린더로 보여준다.
- 비교과, KGU+ 포인트, 국가장학금, 근로장려금·종합소득세 일정도 같은 캘린더에 넣는다.
- 남은 학점 확인: 학생이 성적표를 올리면 AI는 과목만 읽고, 남은 학점 계산은 코드가 한다.
- 학생회 인스타그램 공지를 Graph API로 받아 캘린더 후보로 넣는다.

**데모 목표는 "장학금 일정 화면" 하나다.** 범위가 애매하면 데모에 필요한 쪽을 먼저 만든다.

## 2. 스택 (바꾸지 말 것)

| 층 | 쓰는 것 |
|---|---|
| 웹 | Expo + Expo Router, TypeScript, 정적 웹 export → Cloudflare Pages |
| 앱 | 아이폰·안드로이드, Expo(`apps/mobile`). 2026-12-31에 만들기로 했다. 설계는 `docs/app-plan.md` |
| 로그인 | Supabase Auth, 구글 + 카카오. 아이폰 앱은 출시 전에 애플 로그인도 더한다(심사 지침 4.8) |
| DB | Supabase Postgres, 모든 테이블 RLS 켬 |
| API | Cloudflare Workers, TypeScript |
| 수집 | Workers Cron Trigger (`0 22 * * *` = 한국 시간 07:00) + Firecrawl `/scrape` |
| 추출 | Firecrawl `/scrape` JSON 포맷, 또는 마크다운 + 저렴한 API 모델 |
| 인스타 | Instagram Graph API Business Discovery |

- 언어는 전부 TypeScript. `any` 금지, `strict: true`.
- 로컬 LLM 쓰지 않는다. Firecrawl `/extract` 쓰지 않는다(중단됨).
- 새 라이브러리를 넣기 전에 이유를 한 줄로 남기고, 같은 일을 하는 게 이미 있으면 그걸 쓴다.

## 3. 폴더 구조

```
apps/app/              Expo Router 웹 사이트
apps/mobile/           아이폰·안드로이드 앱. 계산은 apps/app/src/lib의 것을 그대로 부른다
workers/api/           Cloudflare Workers (API + cron)
workers/updates/       깔린 앱에 새 버전을 내려주는 곳. 올리는 법은 docs/app-plan.md
supabase/migrations/   SQL 마이그레이션 (테이블, RLS 정책)
packages/shared/       공유 타입, zod 스키마, 졸업요건 계산 로직
docs/                  (선택) 문서
```

- DB 타입은 Supabase CLI로 생성해서 `packages/shared`에 두고 앱과 Workers가 같이 쓴다. 손으로 고치지 않는다.
- 졸업요건 계산은 순수 함수로 `packages/shared`에 둔다. 테스트하기 쉽게.

## 4. 데이터 규칙 (어기면 안 됨)

1. **원문 링크 필수.** 학생에게 보이는 행(`scholarship_rules`, `schedules`)은 `source_url`을 반드시 갖는다. 앱은 항상 "원문 보기"를 보여준다.
2. **AI 결과는 초안.** 추출 결과는 `schedules.status = 'draft'`로만 저장한다. 사람이 검수해서 `verified`가 된 것만 학생에게 보인다. RLS로도 막는다.
3. **변경 감지.** `notices.content_hash`가 바뀌면 연결된 일정을 다시 `draft`로 돌린다.
4. **날짜는 한국 시간 기준으로 저장하고 표시.** 크론은 UTC라는 점 주의.
5. **추측 금지.** 공지에 없는 날짜·금액·대상을 채우지 않는다. 모르면 `null`.

## 5. 개인정보·보안

- 학교 포털(KUTIS) 로그인은 받지 않는다. 주민번호, 계좌번호, 실제 소득 금액도 받지 않는다.
- **이름·학번·연락처·캠퍼스는 선택 항목으로 받는다(2026-12-19 결정).** 장학금 제출 서류(예: 미래잡끼 유형Ⅰ 메일 제목·본문·첨부파일명)를 채우는 데만 쓰고, 본인만 읽고 쓸 수 있게(RLS) 저장한다. 비워도 앱이 돌아가야 하고, 외부 AI 모델로 보내지 않으며 로그에도 남기지 않는다.
- 학교 신청서 양식을 직접 만들지 않는다. 미래잡끼 신청서처럼 학교 시스템(KUTIS)이 출력하는 양식은 학생이 받은 파일을 그대로 쓰고, 앱은 파일 합치기·메일 문구 같은 제출 준비만 돕는다.
- 소득분위(`income_band`)는 선택 항목. 비워도 앱이 돌아가야 한다.
- **성적표:** Workers 메모리 안에서만 처리. Storage에 올리지 않고, DB에 원본이나 과목 목록을 저장하지 않고, 로그에도 남기지 않는다. 저장하는 건 `graduation_checks.result`(영역별 숫자, 빠진 과목 이름)뿐이다.
- 비밀값(Supabase 서비스 키, Firecrawl 키, Meta 토큰, AI 모델 키)은 `wrangler secret`이나 `.env`에만 둔다. **절대 커밋하지 않는다.** 앱에는 anon 키만 들어간다.
- `.env.example`에는 키 이름만 적는다.

## 6. 수집 규칙

- robots.txt나 사이트 약관을 어기는 수집은 하지 않는다. 우회 옵션 찾지 말 것.
- **경기대 사이트는 크롤러를 막는다.** 경기대 공지는 관리자 수동 등록(`POST /admin/notices/manual`)이 기본 경로다.
- 인스타그램은 Graph API만 쓴다. 스크래핑 금지. 대상 계정이 개인 계정이라 안 되면 수동 등록으로 간다.
- 크레딧 아끼기: 목록은 마크다운만 받고, 이미 본 URL은 다시 읽지 않고, 제목 키워드로 먼저 거른다.
- 자동 신청 기능은 만들지 않는다.

## 7. 일하는 방식

- **작게 나눠서.** 한 번에 한 기능. 먼저 뼈대(빈 화면, 빈 엔드포인트, 마이그레이션)를 세우고 채운다.
- 작업 시작 전에 무엇을 할지 3~5줄 계획을 쓰고, 끝나면 무엇을 바꿨는지와 확인 못 한 것을 짧게 보고한다.
- **typecheck 게이트:** 한 단계를 끝낼 때마다 루트에서 `pnpm typecheck`(각 패키지 `tsc --noEmit`)를 실행한다. **에러가 0개일 때만 다음 단계로 넘어간다.** 에러가 있으면 고치고 다시 돌린다. 보고할 때 마지막 typecheck 결과를 붙인다.
- 졸업요건 계산과 추출 결과 파싱에는 테스트를 쓰고, 테스트도 통과해야 넘어간다.
- 외부 API 응답(Firecrawl, AI 모델, Meta)은 zod로 검증하고, 실패하면 저장하지 말고 에러를 남긴다.
- 모르는 건 지어내지 말고 `TODO(확인 필요): ...`로 남긴다. 특히 Meta Standard 액세스 범위.
- 기존 코드를 크게 갈아엎기 전에 먼저 물어본다.
- UI 문구는 한국어, 짧고 쉬운 말.

## 8. 하지 않는 것

- 로컬 LLM
- 학교 포털 로그인, 자동 신청
- robots.txt 우회, 인스타 스크래핑
- 세무사 연결·알선 기능
- 성적표 원본 저장

---

## 9. 지금 할 일 (이미 진행 중이면 이어서)

이미 만든 게 있으면 지우지 말고, 아래 목록과 비교해서 빠진 것만 채운다. 먼저 현재 상태를 5줄로 보고한다.

이번 작업은 **뼈대만** 세우는 거야. 기능은 아직 만들지 마.

1. pnpm 워크스페이스 모노레포를 만들어: apps/app, workers/api, supabase, packages/shared. TypeScript strict, 루트에 typecheck 스크립트.
2. apps/app: Expo + Expo Router 웹(웹 전용). 빈 화면 3개: 로그인, 캘린더, 프로필.
3. workers/api: Cloudflare Workers(wrangler). GET /health 하나와 빈 scheduled() 핸들러, cron `0 22 * * *`.
4. supabase/migrations: 부록 A의 테이블 9개(sources, notices, scholarship_rules, schedules, profiles, interests, notifications, graduation_requirements, graduation_checks)와 admins를 만들고, 모든 테이블에 RLS 정책을 문서대로 넣어.
5. packages/shared: zod 스키마와 공통 타입 자리만. DB 타입은 supabase gen types로 만들 수 있게 스크립트만 둬.
6. 루트에 .env.example(키 이름만)과 .gitignore(.env, .dev.vars 포함).

시작 전에 계획을 5줄 이내로 쓰고, 끝나면 만든 것, 실행 방법, 확인 못 한 것을 짧게 보고해. 비밀값은 절대 커밋하지 마.

---

## 부록 A: 아키텍처


2026-12-17

### 한눈에 보기

화면은 Expo Router로 만든 웹 사이트와 휴대폰 앱이고(앱 설계는 `docs/app-plan.md`), 데이터와 로그인은 Supabase, API와 하루 한 번 공지 수집은 Cloudflare Workers, 웹 수집은 Firecrawl이 맡는다. 코드는 전부 TypeScript로 쓰고 타입을 앱과 서버가 같이 쓴다. 1번 아이디어(AI 통화 에이전트) 서버와는 연동하지 않는 새 시스템이다. 기획 내용은 [장학금·세금 통합 앱 기획안](https://claude.ai/artifact/9YcowVjkXMWiS3HoaYEe2C)에 있다.

| 층 | 쓰는 것 | 맡는 일 |
| --- | --- | --- |
| 웹 | Expo + Expo Router (TypeScript, 정적 웹 export) | 웹 화면 |
| 앱 | Expo (`apps/mobile`) | 아이폰·안드로이드. 자주 여는 화면은 앱 화면, 나머지는 웹 화면을 안에 넣는다 |
| 로그인 | Supabase Auth (구글, 카카오) | 회원가입·로그인, 사용자별 데이터 접근 제어 |
| 데이터 | Supabase Postgres | 공지, 장학금 규칙, 일정, 사용자 관심 항목 |
| API | Cloudflare Workers (TypeScript) | 앱이 부르는 API, 관리자 검수 API |
| 수집 | Workers Cron Trigger + Firecrawl | 하루 한 번 공지 목록 확인, 새 공지만 읽기 |
| 추출 | Firecrawl JSON 추출 또는 저렴한 API 모델 | 공지에서 대상·기간·금액을 뽑아 초안으로 저장 |

- **정해진 것:** 로컬 LLM은 쓰지 않는다.
- **지금 안 하는 것:** 경진대회 요강 확인과 학생 설문은 뒤로 미뤘다.
- **2026-12-17 추가:** 남은 학점 확인(성적표 업로드)과 학생회 인스타그램 공지 수집. 흐름은 아래 두 섹션에 있고, 구성도에는 Workers가 맡는 일로 들어간다.

*Diagram: 학생 앱은 Supabase를 직접 읽고, 공지 수집은 Workers 크론이 맡는다 (시스템 구성도 · 7개 구성 요소)*

학생 앱은 검수된 일정만 Supabase에서 직접 읽고, 서버 키가 필요한 수집과 검수만 Workers를 거친다.

### 데이터 흐름

공지는 AI가 초안을 만들고 사람이 검수한 뒤에만 학생 캘린더에 뜬다. 모든 일정에는 원문 공지 링크가 붙는다.

1. **목록 확인 (매일 1회):** Cron Trigger가 등록된 게시판 목록 페이지를 Firecrawl로 마크다운만 가져온다(페이지당 1크레딧).
2. **새 글만 고르기:** 목록의 글 주소를 `notices` 테이블과 비교해 처음 보는 글만 남긴다. 제목에 장학·KGU+·비교과 같은 단어가 없는 글은 여기서 버린다.
3. **본문 읽기와 추출:** 남은 글만 본문을 가져와 대상, 신청 시작·마감, 금액, 신청 방법을 JSON으로 뽑는다. Firecrawl JSON 추출은 페이지당 5크레딧이다. 마크다운(1크레딧)만 받아 저렴한 API 모델로 추출하는 방식과 비교해 고른다.
4. **초안 저장:** 추출 결과를 원문 링크, 수집 시각, 원문 해시와 함께 `schedules`에 `status = 'draft'`로 저장한다.
5. **사람 검수:** 관리자 화면에서 초안과 원문을 나란히 보고 고치거나 승인한다. 승인하면 `status = 'verified'`가 된다.
6. **학생 화면:** 앱은 `verified` 일정만 캘린더에 보여주고, 학생의 학년·관심에 맞는 것을 위로 올린다.
7. **알림:** 마감 며칠 전에 알린다. 웹은 웹 알림, 앱은 서버를 거치지 않고 휴대폰에 예약하는 알림이다.

- **경기대 사이트 주의:** Firecrawl 크롤은 기본으로 robots.txt를 따르고, 무시 옵션은 Enterprise 전용이다([Firecrawl Crawl 문서](https://docs.firecrawl.dev/features/crawl)). 경기대 안내 페이지는 다른 수집 도구가 robots.txt를 이유로 거절했다. 그래서 Firecrawl이 경기대 공지를 못 가져올 수 있다. 단일 페이지 스크레이프에도 같은지는 확인하지 못했다.
- **대안:** 막히면 관리자가 공지 주소를 붙여넣거나 내용을 직접 입력하는 수동 등록으로 간다. 파이프라인의 4\~6단계는 그대로 쓴다. 한국장학재단 공공데이터 CSV는 크롤링 없이 월 1회 내려받아 넣는다.

### 남은 학점 확인 흐름

성적표는 Workers 메모리 안에서만 읽고 저장하지 않는다. AI는 과목을 읽기만 하고, 남은 학점 계산은 코드가 졸업요건 표로 한다.

1. **입력:** 학생이 학과(전공)와 입학연도를 고르고 성적표 PDF나 화면 캡처를 올린다. 올리기 전에 이름·학번을 가리라고 안내한다.
2. **추출:** Workers가 파일을 받아 PDF·이미지를 읽는 API 모델에 보내고, 과목명·이수구분(교양 영역, 전공필수·전공선택 등)·학점·이수 여부만 JSON으로 받는다.
3. **학생 확인:** 추출된 과목 목록을 화면에 보여주고 학생이 틀린 줄을 고친다. AI가 잘못 읽을 수 있어서다.
4. **비교(코드):** `graduation_requirements`에서 그 학과·입학연도 규칙을 가져와 영역별 이수·남은 학점, 빠진 전공필수 과목, 졸업인증제 진행을 계산한다.
5. **저장과 삭제:** 결과(영역별 숫자와 빠진 과목 이름)만 `graduation_checks`에 저장한다. 원본 파일과 과목 목록은 요청이 끝나면 버리고, Supabase Storage에도 올리지 않는다.
6. **표시:** "참고용이며 최종 졸업사정은 학교가 한다"는 문구와 경기대 [졸업요건](https://www.kyonggi.ac.kr/www/contents.do?key=8418)·[교육과정](https://www.kyonggi.ac.kr/www/contents.do?key=7773) 원문 링크를 함께 보여준다.

- **졸업요건 데이터:** 2026 교육과정 페이지에 대학·학과별 교양·전공 최소 이수학점 표가 있고, 2012\~2026년도 교육과정 파일이 연도별로 있다. 관리자가 학과·입학연도별로 직접 넣고 검수한다. 데모는 학과 하나, 입학연도 하나로 한다.
- **공통 요건:** 졸업학점 130(일부 136, 건축학과 160), 졸업논문, 인권과 성평등교육, 졸업인증제(5개 영역 중 2개, KGU+인증은 140포인트)는 학과와 상관없이 같은 규칙으로 넣는다.

### 학생회 인스타그램 수집

학생회 공지는 Instagram Graph API의 Business Discovery로 읽고, 그 뒤는 기존 공지 파이프라인(초안 저장 → 사람 검수 → 캘린더)을 그대로 탄다.

1. **준비:** 우리 쪽 인스타그램 프로페셔널 계정을 페이스북 페이지에 연결하고 Meta 개발자 앱을 만든다. instagram\_basic, instagram\_manage\_insights, pages\_read\_engagement 권한이 있는 액세스 토큰을 Workers 시크릿에 넣는다.
2. **조회(매일 크론):** `GET /{우리_IG_ID}?fields=business_discovery.username(학생회계정){media{...}}`로 최근 게시물을 받는다. 받을 수 있는 게시물 필드는 구현 때 IG Media 문서의 공개 필드 목록으로 정한다.
3. **새 글만:** 게시물 링크를 `notices.url`로 써서 처음 보는 게시물만 남긴다. `sources.kind`에 `instagram`을 더한다.
4. **추출과 검수:** 캡션에서 행사명·날짜·장소를 뽑아 `schedules`에 draft로 넣고, 관리자가 검수한다. 학생 화면에는 원문 게시물 링크를 붙인다.

- **조건:** 학생회 계정이 비즈니스·크리에이터 계정이어야 한다. 일반(개인) 계정은 이 API로 읽을 수 없고, 연령 제한 계정은 결과가 없다. 돌려받은 게시물을 다시 직접 조회하는 것은 안 된다([Business Discovery 문서](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery)).
- **액세스 수준:** 우리 계정만 쓰면 Standard로 시작한다. 다른 사람 계정을 연결받아 서비스하면 Advanced 액세스, 앱 심사, 비즈니스 인증이 필요하다([Instagram Platform 개요](https://developers.facebook.com/documentation/instagram-platform/overview)). Standard에서 바로 되는지는 앱으로 시험해 봐야 한다.
- **한도:** Business Discovery는 Graph API 플랫폼 한도(1시간에 200 × 앱 사용자 수)를 따른다([Graph API 한도](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)). 학생회 계정 몇 개를 하루 1번씩이면 여유 있다.
- **개인 계정이면:** 학생회에 비즈니스 계정 전환을 부탁하거나, 제휴해서 관리자 화면 수동 등록으로 받는다. 스크래핑은 하지 않는다.

### Supabase 테이블 초안

테이블은 일곱 개로 시작한다. 공개 정보(공지·규칙·일정)와 개인 정보(프로필·관심·알림)를 테이블 단위로 나눠 접근 제어를 단순하게 한다.

| 테이블 | 주요 컬럼 | 읽기 | 쓰기 |
| --- | --- | --- | --- |
| `sources` | id, school, name, list\_url, kind(공지판·공공데이터·국세청), crawl\_enabled, last\_checked\_at | 관리자 | 관리자 |
| `notices` | id, source\_id, url(unique), title, posted\_at, content\_hash, raw\_markdown, fetched\_at | 관리자 | 크론(서비스 키) |
| `scholarship_rules` | id, school, program(예: 미래잡끼 유형Ⅱ), title, body\_md, conditions(jsonb), source\_url, verified\_at | 모두 | 관리자 |
| `schedules` | id, notice\_id, rule\_id, kind(장학·비교과·국가장학·세금), title, starts\_at, ends\_at, target(jsonb: 학년·학기 수 등), source\_url, status(draft·verified·hidden), verified\_by | 모두(verified만) | 크론(draft), 관리자(검수) |
| `profiles` | user\_id(auth.users), school, grade, semester\_count, major, has\_parttime\_job, income\_band(선택, null 허용) | 본인 | 본인 |
| `interests` | user\_id, kind 또는 rule\_id, notify\_days\_before | 본인 | 본인 |
| `notifications` | id, user\_id, schedule\_id, send\_at, sent\_at | 본인 | 서버 |

- **출처 추적:** 학생에게 보이는 모든 행(`scholarship_rules`, `schedules`)은 `source_url`을 필수로 갖는다. 앱은 항상 "원문 보기" 링크를 보여준다.
- **변경 감지:** `notices.content_hash`가 바뀌면 연결된 일정을 다시 `draft`로 돌려 재검수한다.
- **타입 공유:** Supabase CLI로 DB 타입을 만들어 앱과 Workers가 같은 타입 파일을 쓴다(모노레포의 공유 패키지).
- **추가 테이블 `graduation_requirements`:** id, school, major, admission\_year, area(인성·핵심·기초교양, 전공필수·전공, 일반선택, 졸업인증제 등), min\_credits, required\_courses(jsonb), source\_url, verified\_at. 읽기는 모두, 쓰기는 관리자.
- **추가 테이블 `graduation_checks`:** id, user\_id, major, admission\_year, requirement\_version, result(jsonb: 영역별 이수·남은 학점, 빠진 과목), created\_at. 읽기와 삭제는 본인, 쓰기는 서버. 성적표 원본과 과목 목록은 넣지 않는다.
- **인스타 게시물:** 새 테이블 없이 `sources`(kind = instagram, 계정 이름)와 `notices`(url = 게시물 링크, 본문 = 캡션)를 그대로 쓴다.

### Workers 엔드포인트와 크론

학생용 읽기는 앱이 Supabase를 직접 읽고(RLS로 보호), Workers는 수집·검수·추천처럼 서버 키가 필요한 일만 맡는다.

| 메서드·경로 | 하는 일 | 누가 |
| --- | --- | --- |
| `GET /me/calendar?from&to` | 내 학년·관심에 맞는 verified 일정 | 로그인 학생 |
| `GET /me/eligible` | 프로필로 해당 가능성 있는 장학금·세금 항목 목록 | 로그인 학생 |
| `POST /me/interests` | 관심 등록, 알림 며칠 전 | 로그인 학생 |
| `POST /rules/:id/explain` | 규칙을 쉬운 말로 풀기(저장된 규칙만 근거로, 결과 캐시) | 로그인 학생 |
| `GET /admin/drafts` | 검수 대기 일정과 원문 | 관리자 |
| `POST /admin/drafts/:id/verify` | 고친 내용 저장 후 verified | 관리자 |
| `POST /admin/notices/manual` | 공지 주소나 본문을 직접 넣어 추출 실행 | 관리자 |
| `scheduled()` | 크론: 목록 확인 → 새 글 추출 → draft 저장 | Cron Trigger |

남은 학점 확인을 위해 엔드포인트 네 개를 더한다.

| 메서드·경로 | 하는 일 | 누가 |
| --- | --- | --- |
| `POST /me/graduation-check` | 성적표 파일과 학과·입학연도를 받아 과목 추출 결과를 돌려줌(저장 안 함) | 로그인 학생 |
| `POST /me/graduation-check/confirm` | 학생이 고친 과목 목록으로 비교하고 결과만 저장 | 로그인 학생 |
| `GET`·`DELETE /me/graduation-check` | 최근 결과 보기, 지우기 | 로그인 학생 |
| `POST /admin/requirements` | 학과·입학연도별 졸업요건 등록·수정 | 관리자 |

- **크론 주기:** 하루 1회, 한국 시간 오전 7시. Cron Trigger는 UTC 기준이라 `0 22 * * *`로 적는다([Cloudflare 문서](https://developers.cloudflare.com/workers/configuration/cron-triggers/)). 공공데이터 CSV는 월 1회면 충분하다.
- **인스타그램도 같은 크론:** 등록된 학생회 계정마다 Business Discovery를 하루 1번 호출하고 새 게시물만 `notices`에 넣는다. Firecrawl 크레딧은 쓰지 않는다.
- **Firecrawl 크레딧 기준:** 스크레이프 1페이지 1크레딧, JSON 추출을 붙이면 페이지당 5크레딧. 무료 플랜은 월 1,000크레딧이고 이월되지 않으며, 다 쓰면 다음 달까지 요청이 막힌다([Firecrawl 과금 문서](https://docs.firecrawl.dev/billing)).
- **extract 주의:** 예전 `/extract` 엔드포인트는 지원 중단됐고 무료 플랜에서는 2026-12-10에 제거됐다(같은 문서). 그래서 추출은 `/scrape`의 JSON 포맷이나 저렴한 API 모델로 한다.
- **아끼는 법:** 목록 페이지는 마크다운만 받는다. 이미 본 글 주소는 다시 읽지 않는다. 제목 키워드로 먼저 걸러낸다. 목록의 내용 해시가 어제와 같으면 그날은 멈춘다.
- **예시 계산(가정):** 목록 3개를 매일 확인하면 한 달에 약 90크레딧이다. 남는 910크레딧이면 JSON 추출로 새 글 약 180개를 읽을 수 있다. 경기대 한 학교 데모에는 충분하고, 학교가 늘면 유료 플랜이 필요하다.

### 로그인과 보안

로그인은 구글과 카카오 두 가지다. Supabase는 카카오 로그인을 공식 지원한다([Supabase 문서](https://supabase.com/docs/guides/auth/social-login/auth-kakao)). 학교 포털(KUTIS) 계정은 받지 않는다.

- **카카오 설정:** 카카오 개발자 포털에서 앱을 만들고 REST API 키와 Client Secret을 Supabase에 넣는다. 이메일 동의 항목은 비즈 앱에서만 쓸 수 있어서, 처음에는 "이메일 없는 사용자 허용"을 켜는 게 간단하다(같은 문서).
- **로그인 흐름:** 웹에서 OAuth를 마치면 Supabase가 허용된 돌아올 주소(`/calendar`)로 보낸다. 배포 주소는 Supabase Redirect URLs에 넣어 둔다.
- **RLS:** 모든 테이블에 RLS를 켠다. `profiles`·`interests`·`notifications`는 `user_id = auth.uid()`인 행만 읽고 쓸 수 있다. `schedules`는 학생에게 `status = 'verified'`인 행만 보인다. 관리자 여부는 별도 `admins` 목록이나 JWT 클레임으로 판단한다.
- **서비스 키:** Supabase 서비스 키와 Firecrawl 키는 Workers 시크릿에만 둔다. 앱에는 공개(anon) 키만 들어간다.
- **민감정보 최소 수집:** 소득분위는 본인이 고를 때만 저장하고, 비워 두어도 앱이 돌아간다. 고를 때 목적을 설명하고 동의를 받는다. 성적표는 남은 학점 확인을 쓸 때만 받는다(아래). 이름·학번·연락처·캠퍼스는 제출 서류 준비용 선택 항목으로만 받고, 주민번호·계좌번호·실제 소득 금액은 받지 않는다.
- **성적표 처리:** 올리기 전에 목적, 보관하지 않는다는 점, AI 모델 업체로 보낸다는 점을 알리고 동의를 받는다. 파일은 Workers 메모리에서만 다루고 로그에도 남기지 않는다. 저장되는 건 영역별 남은 학점 결과뿐이고, 학생이 언제든 지울 수 있다.
- **AI 모델 업체 조건:** 성적표를 보낼 모델은 입력 데이터를 학습에 쓰지 않고 오래 보관하지 않는 조건인지 확인하고 고른다.
- **Meta 토큰:** Meta 앱 시크릿과 인스타그램 액세스 토큰도 Workers 시크릿에만 둔다.
- **탈퇴:** 탈퇴하면 `profiles`와 관심·알림 행을 바로 지운다.

### 데모 범위

데모는 "장학금 일정 화면" 하나다. 크론 자동 수집은 데모에서 없어도 된다.

- **넣는 것:** 구글·카카오 로그인, 학년·학기 수·알바 여부 입력, 이번 달 캘린더(경기대 미래잡끼 유형Ⅰ·Ⅱ, 국가장학금 1차 마감 2027-01-07 18시, 근로장려금·종합소득세 일정), 일정마다 원문 링크, 규칙 쉬운 말 설명 버튼.
- **데이터 준비:** 경기대 규칙과 일정은 관리자 수동 등록으로 넣고, 한국장학재단 CSV는 한 번 내려받아 넣는다.
- **AI가 보이는 곳:** 관리자 화면에서 공지 주소를 넣으면 추출 초안이 뜨고 원문과 나란히 검수하는 장면, 그리고 규칙 설명 버튼.
- **뺀 것:** 푸시 알림, 다른 학교, 비교과 자동 수집, 세무사 연결.

### 열린 질문

- [ ] Firecrawl 단일 스크레이프가 경기대 페이지를 robots.txt 때문에 거절하는지, 공지 목록 1페이지로 시험해 보기.
- [ ] 추출을 Firecrawl JSON(5크레딧)으로 할지, 마크다운 + 저렴한 API 모델로 할지. 어느 모델을 쓸지도.
- [ ] 관리자(검수자)를 누가 맡을지. 학교 제휴 전에는 사장님 혼자다.
- [ ] 마감 알림을 메일로 할지, 웹 알림으로 할지(데모 이후).
- [ ] 학교가 늘 때 Firecrawl 유료 플랜 어느 단계가 필요한지.
- [ ] 학생회 인스타그램 계정 이름과, 비즈니스·크리에이터 계정인지 확인.
- [ ] Meta 앱을 만들어 Standard 액세스에서 Business Discovery가 되는지 시험.
- [ ] 성적표를 읽힐 모델 고르기(PDF·이미지 읽기, 학습 미사용·보관 조건).
- [ ] 데모용 학과·입학연도 하나를 정하고 그 해 교육과정 파일에서 전공필수 목록 정리.
- [ ] 남은 학점 확인을 데모에 넣을지.

### 출처

- [Firecrawl 과금 문서](https://docs.firecrawl.dev/billing): 페이지당 크레딧, 무료 플랜, /extract 중단
- [Firecrawl Crawl 문서](https://docs.firecrawl.dev/features/crawl): robots.txt 기본 준수
- [Supabase 카카오 로그인](https://supabase.com/docs/guides/auth/social-login/auth-kakao)
- [Cloudflare Workers Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/): UTC 기준, `scheduled` 핸들러
- [Expo Router 소개](https://docs.expo.dev/router/introduction/): 파일 기반 라우팅, 웹 정적 export
- [경기대 졸업요건](https://www.kyonggi.ac.kr/www/contents.do?key=8418): 졸업학점, 졸업논문, 인권과 성평등교육, 졸업인증제
- [경기대 교육과정 구성](https://www.kyonggi.ac.kr/www/contents.do?key=7773): 2026 학과별 최소 이수학점, 연도별 교육과정 파일
- [Instagram Business Discovery](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/business_discovery): 대상 계정 조건, 권한, 읽기 전용
- [Instagram Platform 개요](https://developers.facebook.com/documentation/instagram-platform/overview): 페이스북 페이지 연결, Standard·Advanced 액세스
- [Graph API 호출 한도](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/): Business Discovery는 플랫폼 한도
