# AGENTS.md

이 파일은 이 저장소에서 코드를 쓰는 AI 에이전트를 위한 작업 규칙이다. 작업 전에 이 파일과 `docs/architecture.md`를 먼저 읽는다. 둘이 다르면 `docs/architecture.md`가 기준이고, 차이를 보고한다.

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
| 앱 | Expo + Expo Router, TypeScript. **웹과 안드로이드만.** iOS 없음 |
| 로그인 | Supabase Auth, 구글 + 카카오. 애플 로그인 없음 |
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
apps/app/              Expo 앱 (웹 + 안드로이드)
workers/api/           Cloudflare Workers (API + cron)
supabase/migrations/   SQL 마이그레이션 (테이블, RLS 정책)
packages/shared/       공유 타입, zod 스키마, 졸업요건 계산 로직
docs/architecture.md   아키텍처 기준 문서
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

- 학교 포털(KUTIS) 로그인은 받지 않는다. 학번, 주민번호, 실제 소득 금액도 받지 않는다.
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
- 매 변경 후 `typecheck`가 통과해야 한다. 졸업요건 계산과 추출 결과 파싱에는 테스트를 쓴다.
- 외부 API 응답(Firecrawl, AI 모델, Meta)은 zod로 검증하고, 실패하면 저장하지 말고 에러를 남긴다.
- 모르는 건 지어내지 말고 `TODO(확인 필요): ...`로 남긴다. 특히 Expo OAuth 딥링크, Meta Standard 액세스 범위.
- 기존 코드를 크게 갈아엎기 전에 먼저 물어본다.
- UI 문구는 한국어, 짧고 쉬운 말.

## 8. 하지 않는 것

- iOS 빌드, 애플 로그인
- 로컬 LLM
- 학교 포털 로그인, 자동 신청
- robots.txt 우회, 인스타 스크래핑
- 세무사 연결·알선 기능
- 성적표 원본 저장
