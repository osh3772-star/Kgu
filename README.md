# KGU 캘린더

경기대학교 학생을 위한 장학금·비교과·세금 일정 캘린더.

> **2026-12-18 · 핵심 데모(Vertical Slice) 구현 완료.** 로그인(OAuth/데모), 프로필 조건 매칭(소득분위 0~10구간 포함), 검수 완료 장학금·세금 캘린더, 관리자 AI 공지 추출(Gemini API + Firecrawl `robots.txt` 준수 + 폴백) 및 원문 대조 승인 흐름을 구현했습니다. 공식 사이트 확인 기록은 [docs/sources.md](docs/sources.md)에 있습니다.

## 목차

- [빠른 시작](#빠른-시작)
- [지금 있는 것](#지금-있는-것)
- [프로젝트 구조](#프로젝트-구조)
- [실행 상세](#실행-상세)
- [데이터·보안 요약](#데이터보안-요약)
- [공식 사이트 보강](#공식-사이트-보강)
- [검증](#검증)
- [확인하지 못한 것 · TODO(확인 필요)](#확인하지-못한-것--todo확인-필요)
- [문서 기준과 차이](#문서-기준과-차이)
- [의존성 메모](#의존성-메모)

## 빠른 시작

필요 환경: Node.js 22.19 이상(26.13.1 확인), pnpm 12.29.0(`packageManager` 고정).

```powershell
pnpm install
pnpm check        # typecheck + 단위 테스트 + DB(RLS) 검사
pnpm dev:web      # 웹 개발 서버 → http://localhost:8081
pnpm dev:api      # Workers → http://127.0.0.1:8787/health
```

| 하고 싶은 것 | 명령 |
| --- | --- |
| 웹 개발 | `pnpm dev:web` |
| 안드로이드 개발 (기기·에뮬레이터) | `pnpm dev:android` |
| Workers 개발 | `pnpm dev:api` |
| 웹 정적 빌드 | `pnpm export:web` → `apps/app/dist-web` |
| 정적 빌드 미리보기 | `pnpm preview:web` → http://127.0.0.1:4173 (`export:web` 뒤에 실행) |
| 안드로이드 JS 번들 | `pnpm export:android` → `apps/app/dist-android` |
| DB 타입 생성 (로컬 / 원격 연결) | `pnpm gen:types` / `pnpm gen:types:remote` |
| 단위 테스트 (공유 스키마·Workers·앱) | `pnpm test` |
| DB 마이그레이션·RLS 검사 (Docker 없이) | `pnpm test:db` |
| 전체 검사 | `pnpm check` |
| 배포 체크리스트 | [docs/deploy.md](docs/deploy.md) |

## 지금 있는 것

| 영역 | 현재 상태 |
| --- | --- |
| 앱 `apps/app` | Expo SDK 58 + Expo Router 58, TypeScript strict, **웹·안드로이드만**. `/login`, `/calendar`, `/profile` 빈 화면 + 404. 캘린더 화면에 공식 사이트 링크 카드(8개). 라우트별 오류 경계(한국어 오류 화면·다시 시도). 로그인·데이터 연결 없음 |
| API `workers/api` | Cloudflare Workers + Wrangler. `GET /health`, 빈 `scheduled()`, cron `0 22 * * *`(07:00 KST) |
| DB `supabase/migrations` | 테이블 10개(`admins` 포함), 모든 테이블 RLS, 변경 감지 트리거, 제약·인덱스 |
| 공유 `packages/shared` | zod enum·스키마(마이그레이션 제약과 같은 규칙), 공통 상수, 스키마 테스트, `supabase gen types` 스크립트 |
| 테스트 | `pnpm test` — Node 내장 러너로 공유 스키마 20개·Workers 7개·앱 42개(콘텐츠 6·저장소 위생 11·테마 대비 4·정적 내보내기 13·미리보기 서버 8) 검사. `pnpm test:db` — PGlite로 마이그레이션·RLS·제약·트리거·enum·함수 권한·공유 스키마 계약·민감정보 컬럼 부재 144개 검사 |
| 설정 | pnpm 워크스페이스, 루트 strict TypeScript, `.editorconfig`, `.gitattributes`, `.env.example`(키 이름만), `.gitignore` |

### 화면과 읽기 기준

빈 화면이어도 읽기 쉽고 일관되게 보이도록 기준을 토큰(`apps/app/src/theme/tokens.ts`)에 모았습니다. 자세한 값과 근거는 [docs/design.md](docs/design.md)에 있습니다.

| 항목 | 적용 |
| --- | --- |
| 서체 | 기기 기본 산세리프. 웹폰트를 내려받지 않아 깜빡임(layout shift)이 없고, 한글은 기기 최적화 폰트로 그립니다 |
| 크기 | 제목 64 / 44 / 40px, 본문 18 / 16 / 15px, 보조 문구 12px 이상. 행간은 제목 1.1~1.4, 본문 1.5~1.75 (상세 표는 [docs/design.md](docs/design.md)) |
| 줄바꿈 | 웹에서 `word-break: keep-all`, 제목 `text-wrap: balance`로 어색한 한글 줄바꿈을 줄였습니다 |
| 색 대비 | WCAG AA 이상. `ink` 15.74:1, `inkSoft` 6.82:1, `muted` 5.45:1(종이 배경), `accentInk` 6.53:1(앰버 배경) |
| 터치·키보드 | 내비게이션 버튼 44px, 404 버튼 48px, 공식 링크 122px, 건너뛰기 링크 44px. 웹 포커스 링 3px, Enter·Space 이동, hover·pressed 상태 |
| 건너뛰기 | 웹 첫 포커스는 "본문으로 건너뛰기" 링크. Enter를 누르면 `#main-content`로 포커스가 이동합니다. Tab 순서는 건너뛰기 → 내비 3개 → 공식 링크 |
| 화면 이동 포커스 | 내비게이션·404 버튼으로 화면을 바꾸면 새 화면의 `h1`로 포커스가 이동해 스크린리더가 새 제목을 읽습니다. 웹은 `screen-heading.web.tsx`로 안쪽 태그 없는 실제 `<h1>제목</h1>`을 그리고(`role="heading"`, `aria-level="1"`, `tabIndex=-1`), 제목 포커스에는 외곽선을 그리지 않습니다 |
| 스크린리더 | `banner`·`navigation`·`main`·`contentinfo` 랜드마크, `h1`→`h2`, `aria-current="page"`, 내비게이션 이름은 보이는 `단계+이름`으로 시작(예: `02캘린더 화면으로 이동`), 장식 일러스트 `aria-hidden` |
| 반응형 | 880px 미만 세로 배치, 640px 미만 단계 타일 1열, 360px 미만 제목 40px. 320·390·768·1440px에서 가로 넘침 없음 |
| 화면별 장식 | 로그인은 브랜드 포스터, 캘린더는 월간 격자, 프로필은 입력 항목 미리보기. 실제 데이터가 아닌 장식입니다 |
| 공식 사이트 | 캘린더 화면 빈 상태 카드 아래에 공식 링크 8개. 넓으면 3열, 중간 2열, 좁으면 1열(실측 122px 높이). 확인일 `2026-12-18` 표시. 웹은 실제 `<a>` 링크(새 탭, Enter로 열기), 앱은 기본 브라우저로 엽니다. 접근성 이름에 화면에 보이는 분류·"사이트 열기"·제목·설명을 모두 넣어 음성 제어로도 찾을 수 있습니다 |
| 웹 정적 출력 | 화면별 HTML을 미리 렌더링(`output: "static"`). `lang="ko"`·`referrer=no-referrer`·description·OG·테마 색·파비콘·`404.html` 포함. 정적 HTML의 `<title>`·description·OG도 화면마다 채웁니다(`장학금 일정 · KGU 캘린더`). 문서 제목은 화면 이동 때도 바뀝니다 |
| 브랜드 자산 | `assets/images/`의 앱 아이콘·안드로이드 적응형/모노크롬 아이콘·파비콘. SVG 원본은 `assets/brand/` |
| 오류 화면 | 라우트 `ErrorBoundary`가 "화면을 불러오지 못했어요." 오류 화면과 "다시 시도"·"로그인 화면으로" 버튼(48px)을 보여 줍니다. 오류 메시지·스택은 화면에 노출하지 않습니다. 임시 라우트로 실제 오류를 일으켜 표시·재시도·로그인 이동·포커스·axe 통과를 확인했습니다 |

## 프로젝트 구조

```
apps/app/
  src/app/            _layout, index, login, calendar, profile, +not-found, +html(웹 껍데기)
  src/components/     app-header, brand-mark, screen-nav, screen-artwork, empty-state-card, official-sources-card, screen-heading(.web), skip-link, app-error-boundary, skeleton-screen
  src/content/        screens.ts — 화면별 문구·다음 단계, official-sources.ts — 공식 사이트 8개
  src/hooks/          use-viewport-width, use-screen-title, use-focus-title-on-navigate (.web.ts는 웹 전용)
  src/lib/            open-external-url — 앱(안드로이드)에서 기본 브라우저로 열기
  src/theme/          tokens.ts — 색·간격·반경·레이아웃
  assets/images/      icon, android-icon-foreground/monochrome, favicon
  assets/brand/       icon.svg, favicon.svg (원본)
  public/             favicon.png, _headers(정적 호스트 보안·캐시 헤더), _redirects(루트 → /login), manifest.webmanifest, icon-192/512.png
  scripts/            after-export-web.mts + test(내보내기 뒤처리), serve-web.mts + test(정적 미리보기)
  tests/              content.test.mts, repo-hygiene.test.mts, theme.test.mts — 콘텐츠·문서 정합성·비밀값 위생·색 대비 검사
workers/api/          Cloudflare Workers (wrangler.jsonc, src/index.ts, src/index.test.ts)
packages/shared/      zod 스키마·상수, 스키마 테스트, DB 타입 생성 스크립트
supabase/migrations/  20261217000000_init.sql
supabase/tests/       check-migration.mts — PGlite 마이그레이션·RLS 검사
supabase/tsconfig.json  Supabase 검사 스크립트 타입 검사용
docs/architecture.md  새 문서 부록 A 아키텍처
docs/design.md        디자인·읽기·접근성 기준
docs/sources.md       공식 사이트·공지 확인 기록(2026-12-18)
docs/deploy.md        배포·운영 체크리스트(확인한 것과 TODO 구분)
docs/testing.md       규칙별 테스트·검증 추적표
.github/workflows/ci.yml  GitHub Actions: install → audit → check → export:web → export:android (action 커밋 SHA 고정)
.github/dependabot.yml  npm·GitHub Actions 주간 업데이트 PR (Expo SDK 고정 앱 패키지·메이저 제외)
```

## 실행 상세

### 앱 (Expo)

```powershell
pnpm dev:web
pnpm dev:android
pnpm export:web      # apps/app/dist-web — 로그인·캘린더·프로필·404.html
pnpm preview:web     # 정적 빌드 미리보기 → http://127.0.0.1:4173
pnpm export:android  # apps/app/dist-android
```

- 정적 웹은 화면별 HTML(`index.html`, `login.html`, `calendar.html`, `profile.html`, `+not-found.html`)로 나옵니다. 하나라도 없거나 비면 `export:web`이 실패합니다. `after-export-web.mts`가 화면별 `<title>`·description·OG를 채우고 `404.html`을 만들며, Expo Router가 함께 내보내는 내부 경로 안내 `_sitemap.html`은 배포물에서 지웁니다. 정적 호스트에서 `/login` 같은 확장자 없는 주소를 각 HTML로 연결(clean URL)해 주세요.
- `apps/app/public/_headers`도 정적 출력에 복사됩니다. Cloudflare Pages·Netlify처럼 `_headers`를 읽는 호스트에서는 `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security: max-age=31536000`, `Permissions-Policy`, `Content-Security-Policy`가 함께 적용되고, 해시가 붙은 `/_expo/static/*` 번들은 1년 `immutable`, `/assets/*`는 30일 캐시합니다. CSP는 `default-src 'self'` 기반이고 Expo 인라인 하이드레이션 스크립트(`globalThis.__EXPO_ROUTER_HYDRATE__=true;`)만 sha256 해시로 허용하며 `object-src`·`frame-ancestors`를 막습니다. `after-export-web.mts`가 인라인 스크립트 해시와 CSP 일치 여부를 검사하므로 Expo가 스크립트를 바꾸면 빌드가 실패해 `_headers`를 갱신하게 됩니다. 이 파일이나 필수 헤더가 없으면 `export:web`이 실패합니다. 나중에 Supabase·Workers API를 앱에서 직접 호출하면 CSP의 `connect-src`(과 필요하면 `img-src`)에 해당 출처를 추가해야 합니다.
- `apps/app/public/_redirects`는 루트(`/`)를 `/login`으로 302 보내는 규칙입니다. Cloudflare Pages·Netlify처럼 `_redirects`를 읽는 호스트와 `pnpm preview:web` 미리보기 서버에서 바로 적용되고, 그 밖의 호스트에서는 `index.tsx`의 `<Redirect href="/login" />`가 대신합니다. `_redirects`가 없거나 규칙이 빠지면 `export:web`이 실패합니다.
- `public/manifest.webmanifest`와 `icon-192.png`·`icon-512.png`·`favicon.ico`·`favicon.png`도 정적 출력에 포함됩니다. 웹 앱 매니페스트의 `id`는 `/`, `start_url`은 `/login`이고, 없거나 아이콘이 빠지면 `export:web`이 실패합니다.
- 지금은 환경변수가 없어도 빈 화면이 뜹니다. 다음 단계에서 앱 환경변수는 `apps/app/.env`에 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_API_URL`만 넣습니다. 루트 `.env`는 참고용이고 앱이 자동으로 읽지 않습니다.
- 안드로이드 네이티브 폴더(`android/`)는 아직 만들지 않았습니다. `expo prebuild`/development build는 다음 단계입니다.

### Workers API

```powershell
pnpm dev:api       # http://127.0.0.1:8787
curl.exe http://127.0.0.1:8787/health
```

응답은 `200 {"status":"ok","service":"kgu-api"}`입니다. `/health`에 GET이 아니면 405(`Allow: GET`), 다른 경로는 404를 돌려줍니다. 모든 JSON 응답에 `cache-control: no-store`, `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: no-referrer`, `permissions-policy: camera=(), geolocation=(), microphone=()`를 붙입니다.

시크릿은 `workers/api/.dev.vars`(로컬) 또는 `pnpm --filter @kgu/api exec wrangler secret put "<이름>"`(배포)에만 넣습니다. 루트 `.env.example`에는 이름만 있고, `.env`·`.dev.vars`는 `.gitignore`에 포함됩니다.

관리자 API(`POST /api/extract`, `GET /api/admin/drafts`, `POST /api/admin/drafts/:id/approve`)는 `Authorization: Bearer <ADMIN_API_TOKEN>` 헤더가 맞아야 열립니다. `ADMIN_API_TOKEN`을 넣지 않으면 503, 키가 없거나 틀리면 401입니다. 앱 관리자 화면에서는 키를 직접 입력하고, 키는 저장하지 않습니다. 학생용 `GET /api/schedules`는 검수 완료 일정만 보여 주며 키가 필요 없습니다.

### 테스트

```powershell
pnpm test       # 워크스페이스별 실행: 공유 스키마 20 + Workers 7 + 앱 42 = 69개
pnpm test:db    # PGlite 인메모리 PostgreSQL에서 마이그레이션·RLS·제약·트리거·enum·함수 권한·공유 스키마 계약·민감정보 컬럼 부재 144개
pnpm check      # typecheck + test + test:db
```

CI와 같은 순서로 확인하려면 `pnpm install --frozen-lockfile` → `pnpm audit --audit-level=moderate` → `pnpm check` → `pnpm export:web` → `pnpm export:android`를 실행합니다. 검사 뒤에는 `apps/app/dist-web`·`apps/app/dist-android`·`apps/app/.expo`를 지우면 저장소가 깨끗하게 유지됩니다.

- `pnpm --filter @kgu/shared test`, `pnpm --filter @kgu/api test`, `pnpm --filter @kgu/app test`로 패키지별 테스트도 실행할 수 있습니다.
- `pnpm test`는 별도 테스트 라이브러리 없이 Node 내장 러너(`node --test`)와 Node의 TypeScript 타입 제거 실행을 씁니다. 그래서 `packages/shared` 안의 상대 import에는 `.ts` 확장자가 붙어 있고, 루트 `tsconfig.base.json`에 `allowImportingTsExtensions`가 켜져 있습니다. Node가 직접 실행하는 내보내기·검사 스크립트도 모두 `.mts`입니다.
- `pnpm typecheck`는 앱·Workers·공유 패키지에 더해 `apps/app/tsconfig.scripts.json`(앱 테스트·스크립트)과 `supabase/tsconfig.json`(마이그레이션 검사 스크립트)도 strict로 검사합니다.
- `pnpm test:db`는 Docker 없이 PGlite로 `supabase/migrations/*.sql`을 이름순으로 적용하고 `supabase/tests/check-migration.mts`의 검사를 실행합니다. Supabase의 `auth.users`, `auth.uid()`, `anon`·`authenticated`·`service_role` 역할만 최소로 흉내 냅니다.
- `after-export-web.test.mts`는 정적 HTML 누락·접근성 표식 누락(`lang="ko"`, `referrer=no-referrer`, 건너뛰기 링크, `#main-content`, `tabindex="-1"` 포커스 대상, `h1` 1개와 텍스트만 담은 `h1`, 랜드마크(`banner`·`navigation`·`main`·`contentinfo`)·`aria-current="page"`·내비 접근성 이름)·`_headers` 누락·보안/캐시 헤더 내용 누락·CSP 인라인 스크립트 해시 불일치·`_redirects` 규칙 누락·매니페스트 `id`·`start_url` 누락·공식 링크 개수 이상·화면별 메타·`404.html` 복사·`_sitemap.html` 제거를 임시 폴더에서 검사합니다. `serve-web.test.mts`는 미리보기 서버가 확장자 없는 주소를 HTML로 연결하는지, 404·보안 헤더·CSP 전달·MIME·br/gzip 압축·캐시 헤더·`_redirects` 리디렉트·상위 폴더/널 문자 차단·GET 외 요청 405·잘못된 포트·빌드 누락 시 실패를 임시 폴더에서 검사합니다.
- `apps/app/tests/theme.test.mts`는 토큰의 모든 텍스트 색 조합이 WCAG AA(4.5:1) 이상인지, 주요 본문 색이 AAA(7:1)를 넘는지, 터치 목표·레이아웃 토큰이 기준을 지키는지, 화면 코드의 모든 `fontSize`가 12px 이상인지 검사합니다.
- `apps/app/tests/content.test.mts`는 화면 3개의 키·경로·단계, 경로에 맞는 라우트 파일과 오류 경계 export 존재, 공식 링크 8개의 중복·https·분류·확인일 형식을 검사합니다. `repo-hygiene.test.mts`는 `docs/sources.md`와 앱 링크·이름·설명·확인일 일치, `.env.example` 빈 값, `.gitignore` 패턴, `.gitattributes` 줄바꿈·바이너리 규칙, `app.json` 플랫폼(`android`·`web`만), 웹 매니페스트·`app.json`·`+html.tsx` 색과 테마 토큰 일치, 웹 매니페스트 아이콘 정의와 실제 PNG 크기(매니페스트·앱 아이콘·적응형·파비콘), CI 워크플로 단계·읽기 권한·action 커밋 SHA 고정, Dependabot 설정(주간 일정, Expo SDK 고정 패키지·메이저 업데이트 제외), 문서 상대 링크, 소스의 `any`·`console` 호출 부재, 저장소 안 비밀값 파일 부재를 검사합니다.

### Supabase · DB 타입

저장소에는 아직 `supabase/config.jsonc`가 없습니다. Docker가 있으면 처음 한 번 init으로 만들고, 한글 경로에서 생기는 `project_id`는 영문(예: `kgu-student-app`)으로 바꿉니다.

```powershell
pnpm exec supabase init --yes   # 최초 1회
pnpm exec supabase start
pnpm exec supabase db reset     # supabase/migrations 적용
pnpm gen:types                  # 로컬 DB → packages/shared/src/database.types.ts
```

원격 프로젝트에 연결한 경우:

```powershell
pnpm exec supabase link --project-ref "<project-ref>"
pnpm exec supabase db push
pnpm gen:types:remote           # 연결된 프로젝트 → packages/shared/src/database.types.ts
```

`database.types.ts`는 생성 파일이며 손으로 고치지 않습니다. 아직 생성하지 않았습니다(로컬 Docker·원격 프로젝트 없음). `supabase` CLI는 루트 devDependency입니다.

## 데이터·보안 요약

- 학생에게 보이는 `scholarship_rules`·`schedules`·`graduation_requirements`에는 `source_url`이 필수입니다.
- `schedules.status` 기본값은 `draft`이고, RLS로 학생에게는 `verified`만 보입니다.
- `notices.content_hash`가 바뀌면 트리거가 연결된 `schedules`를 `draft`로 되돌리고 `verified_by`·`verified_at`을 비웁니다.
- `profiles`·`interests`는 본인 행만, `notifications`·`graduation_checks` 쓰기는 서버(서비스 롤)만 합니다.
- `graduation_checks`에는 영역별 결과 요약만 저장합니다. 성적표 원본·과목 목록 컬럼은 없습니다.
- 시각은 모두 `timestamptz`이고 `Asia/Seoul` 기준으로 해석·표시합니다.

## 공식 사이트 보강

2026-12-18(KST)에 실제 브라우저(`ego-browser`)로 공식 사이트를 직접 열어 확인했습니다. 자세한 주소·공지 원문·확인 사실·남은 질문은 [docs/sources.md](docs/sources.md)에 있습니다.

| 구분 | 앱에 넣은 링크 | 문서에서 더 확인한 것 |
| --- | --- | --- |
| 경기대 | 장학지원팀, 학사일정, KGU+·미래잡끼, 인재개발처 공지 | 장학지원팀 공지 목록, 대학일자리플러스센터, 미래잡끼 유형Ⅰ·Ⅱ, 2026-2~2027-1 주요 학사일정 |
| 국가 | 한국장학재단, 한국장학재단 공지 | 2027-1 국가장학금 1차(2026-11-24 09:00 ~ 2027-01-07 18:00), 국가근로 1차 |
| 세금 | 국세청 근로·자녀장려금, 홈택스 | 2026~2027년 장려금 신청 기간, 종합소득세 법정 신고기한 |

- 앱 링크는 `apps/app/src/content/official-sources.ts`, 표시 컴포넌트는 `apps/app/src/components/official-sources-card.tsx`에 있습니다.
- 미래잡끼 유형Ⅱ 2학기 지급 시기가 공식 페이지마다 다르고(1월 중 vs 차년도 2월 중), 2027-1 국가장학금 2차·2027년 장려금 정기신청 일정은 아직 공지가 없습니다. 이런 항목은 학생 화면에 넣지 않고 `TODO(확인 필요)`로 남겼습니다.
- 2026-2 미래잡끼 유형Ⅰ 공지(2026-11-06, 신청 11-30~12-04, 서류 메일 `job2@kgu.ac.kr`, 지급 2026년 12월 말~2027년 1월 초 예정)와 총학생회 페이지 하단 인스타그램 링크가 학교 공식 계정(`@kyonggi_univ`)임을 추가로 확인해 [docs/sources.md](docs/sources.md)에 반영했습니다. 총학생회 전용 계정은 아직 확인하지 못했습니다.
- 관리자 등록은 계속 경기대 공지 수동 등록이 기본 경로입니다. 앱 링크 카드는 공식 페이지로 안내만 하며 포털 로그인을 받지 않습니다.

## 검증

| 검사 | 결과 |
| --- | --- |
| `pnpm install --frozen-lockfile` | 통과 |
| `pnpm typecheck` | 워크스페이스 3개 + 앱 테스트·스크립트(`tsconfig.scripts.json`) + Supabase 검사 스크립트(`supabase/tsconfig.json`) strict 통과 |
| `pnpm test` | 워크스페이스별 Node 내장 러너: 공유 스키마 20 + Workers 7 + 앱 42 = 69개 통과 |
| `pnpm test:db` | PGlite 인메모리 PostgreSQL: 마이그레이션 적용 후 RLS(anon·학생·관리자 경계)·제약·트리거·enum label·함수 권한·공유 zod 스키마 계약·민감정보 컬럼 부재 144개 통과 |
| `pnpm check` | typecheck + 단위 테스트 + DB 검사 모두 통과. 같은 `pnpm check` 명령을 CI와 같은 Node 22.19.0에서도 실행해 통과 |
| `pnpm peers check` (pnpm 내장 명령) | 문제 없음 |
| `expo-doctor` | 20/20 통과 |
| `pnpm audit` | 프로덕션·전체 의존성 모두 알려진 취약점 없음. `@expo/fingerprint`가 쓰는 `minimatch`는 패치 버전 11.0.15로 override |
| `pnpm export:web`·`pnpm export:android` | Node 26.13.1과 CI와 같은 Node 22.19.0 모두에서 성공. 정적 HTML 5개 확인, 화면별 제목·description·OG 반영, `_headers`·`_redirects` 포함, `404.html` 생성, `_sitemap.html` 제거 |
| axe-core 4.12.1 접근성 감사 | 최종 빌드에서 `/login`·`/calendar`·`/profile`·404, 320·390·768·1440px 모두 위반 0·미완료 0 (일반 화면 통과 36~37, 404 통과 31). 오류 화면도 1440·390px 위반 0·미완료 0(통과 31) |
| 오류 경계 | 임시 라우트에서 클라이언트 렌더링 오류를 일으켜 확인: 오류 `h1`("화면을 불러오지 못했어요.", 안쪽 태그 없음)·48px 버튼, 오류 원문 비노출, "다시 시도" 후 다시 오류 화면, "로그인 화면으로" 후 `/login` `h1` 포커스. 임시 라우트는 삭제 |
| 브라우저 확인 | 320·390·768·1440px 가로 넘침 없음, 화면 코드 최소 글자 크기 12px(실측). 첫 Tab은 건너뛰기 링크(`top: -100px` → 12px, 포커스 링 3px), Enter로 `#main-content` 포커스. 내비게이션으로 화면을 바꾸면 새 `h1`으로 포커스(로그인→캘린더, 캘린더→프로필, 404→로그인). 공식 링크 3·2·1열, hover `primarySoft`, Tab 5번째에 첫 공식 링크, Enter로 새 탭 열림. 화면별 제목, 모바일 내부 스크롤 |
| Expo 웹 개발 서버 | `pnpm dev:web` 실행 후 `http://127.0.0.1:8081/login`이 200과 `lang="ko"` HTML로 응답함을 확인 |
| 정적 HTML | 화면별 `<title>`·description·OG, 건너뛰기 링크, `#main-content`, `h1` 1개(안쪽 태그 없는 제목 텍스트), 내비 접근성 이름, `_headers`(CSP 인라인 스크립트 sha256 포함), `_redirects`, `manifest.webmanifest`·아이콘. `calendar.html`에 공식 링크 `<a role="link">` 8개, `target="_blank"`, `rel="noopener noreferrer"`, `사이트 열기` 접근성 이름 |
| Workers | `wrangler deploy --dry-run` 성공, `/health` 200·404·405와 보안 헤더, `--test-scheduled`로 빈 `scheduled()` 200 |
| CI | GitHub `osh3772-star/Kgu` `main` 푸시·PR마다 `.github/workflows/ci.yml`이 `ubuntu-latest`·`windows-latest` 매트릭스(`fail-fast: false`)로 실행됩니다. 2026-12-18 실행(d8f05db)에서 리눅스 1분 11초, 윈도우 2분 35초에 둘 다 통과했습니다: `pnpm install --frozen-lockfile` → `pnpm audit --audit-level=moderate` → `pnpm check` → `pnpm export:web` → `pnpm export:android`. 읽기 권한(`contents: read`)·동시 실행 취소·20분 제한, 체크아웃 토큰 미저장(`persist-credentials: false`). action은 `actions/checkout@v7.0.1`·`pnpm/action-setup@v6.1.1`·`actions/setup-node@v7.2.0`을 커밋 SHA로 고정해 Node 20 지원 종료 경고도 없습니다. `.github/dependabot.yml`은 npm·GitHub Actions 업데이트를 매주 월요일 09:00(KST)에 묶어 제안하되, Expo SDK와 함께 맞춰야 하는 앱 패키지와 메이저 업데이트는 제외합니다. 원격 CI가 리눅스에서 `..%5c` 역슬래시 경로 검사의 플랫폼 차이를 찾아 미리보기 서버를 고쳤고, 같은 종류의 차이를 다시 잡도록 윈도우·리눅스 매트릭스로 넓혔습니다 |
| 정적 미리보기 | `pnpm preview:web`: `/login`·`/calendar` 200, `/nope` 404, `nosniff`·`DENY`·`no-referrer`·`Permissions-Policy`·`Content-Security-Policy` 헤더, `Accept-Encoding`에 따라 `br`/`gzip` 압축, `cache-control: no-cache`(bfcache 허용). `manifest.webmanifest`는 `application/manifest+json`. CSP 아래에서도 하이드레이션과 키보드 화면 이동(`/login` → `/calendar` `h1` 포커스) 정상 |
| Lighthouse 12.6.0 | Chrome headless, 모바일 기본 설정, 미리보기 서버(br/gzip, `_headers` CSP 적용)로 `/login`·`/calendar`·`/profile` 감사: **성능 99·99·97(실행마다 97~99 변동) · 세 화면 모두 접근성 100 · 권장사항 100 · SEO 100**, FCP/LCP 0.9~1.0s, CLS 0, TBT 131~192ms, 전송 283~284 KiB. `label-content-name-mismatch`·`bf-cache`·`uses-text-compression`·`color-contrast`·`errors-in-console` 통과 |

- Lighthouse 참고: 소스 맵(`valid-source-maps`)은 5.1MB 파일과 소스 공개 부담 때문에 배포하지 않았습니다. `unused-javascript` 107KiB는 Expo Router·React 런타임의 표준 분량이고, DOM은 187개 요소·깊이 19로 작은 편입니다. 세 항목은 성능 점수 가중치가 0인 참고 지표입니다.

## 확인하지 못한 것 · TODO(확인 필요)

- TODO(확인 필요): 실제 Supabase 프로젝트(또는 로컬 Supabase)에 마이그레이션 적용과 `pnpm gen:types`. 이 환경에는 Docker와 Supabase 프로젝트가 없어 PGlite로만 검증했습니다.
- TODO(확인 필요): 안드로이드 에뮬레이터/기기에서 실행과 네이티브 빌드. Android SDK·adb·emulator가 없어 JS 번들 export까지만 확인했습니다.
- TODO(확인 필요): Android `applicationId`(패키지 이름)는 학교·배포 도메인에 맞춰 정한 뒤 `app.json`의 `android.package`에 넣어야 합니다. 아직 정하지 않아 비워 두었습니다.
- TODO(확인 필요): Expo 안드로이드 앱에서 구글·카카오 OAuth 후 딥링크로 돌아오는 설정. `scheme`은 `kgucalendar`입니다.
- TODO(확인 필요): Meta Standard 액세스에서 Instagram Business Discovery가 되는지, 학생회 계정이 비즈니스·크리에이터 계정인지. 검색에서 본 후보는 `@kgu_council_we`, `@kgu_kgrw`이며 공식 계정 여부는 확인하지 않았습니다.
- TODO(확인 필요): 미래잡끼 유형Ⅱ 2학기 지급 시기(유형Ⅱ 안내 "차년도 2월 중" vs 대학일자리플러스센터 "1월 중"), 2027-1 미래잡끼 유형Ⅰ 공지·첨부 등급표·매뉴얼.
- TODO(확인 필요): 2027-1 국가장학금 2차 신청 기간, 2026년 귀속 종합소득세(2027년 신고) 일정, 2027년 근로·자녀장려금 정기신청 일정. 2026-12-18 확인 시점의 공식 페이지에 아직 없습니다.
- TODO(확인 필요): Firecrawl 단일 `/scrape`의 실제 User-Agent·robots 처리 방식은 API 키 없이 시험하지 못했습니다. 공식 Crawl 문서에는 robots.txt 기본 준수와 Enterprise 전용 `ignoreRobotsTxt`·`robotsUserAgent`만 확인했습니다. 2026-12-18 확인한 경기대 `robots.txt`는 일반 에이전트에 `Disallow: /`이고 허용된 검색봇도 공지 목록·본문·첨부를 막으므로, 경기대 공지는 자동 수집하지 않고 관리자 수동 등록을 기본 경로로 둡니다. 한국장학재단·국세청 `robots.txt`는 `Allow: /`입니다.
- TODO(확인 필요): 공지 추출을 Firecrawl `/scrape` JSON(페이지당 5크레딧)으로 할지, 마크다운 + 저렴한 API 모델로 할지, 그리고 어느 모델을 쓸지.
- TODO(확인 필요): 성적표 추출에 쓸 AI 모델과 학습 미사용·보관 조건.
- 다음 단계(이번 범위 아님): 로그인, 장학금 일정 화면, 관리자 수동 등록·검수, 수집 크론, 졸업요건 순수 함수와 테스트, 추출 결과 파싱 테스트

## 문서 기준과 차이

- `AGENTS.md`(2026-12-17, 부록 A 포함)를 최신 기준으로 삼았습니다.
- 기존 `AGENTS.md`는 `docs/architecture.md`를 가리켰지만 파일이 없었습니다. 새 문서 부록 A를 `docs/architecture.md`로 옮겼습니다.
- 규칙과 아키텍처가 다르면 새 문서 부록 A(`docs/architecture.md`)가 기준입니다. 원문 두 파일은 고치지 않았습니다.
- 차이: 기존 문서에는 아키텍처 내용이 없었고, 새 문서는 부록 A와 9장 작업 범위("뼈대만"), `admins` 테이블, pnpm 워크스페이스, `.env.example`·`.gitignore`를 더했습니다. 스택과 데이터·보안·수집 규칙은 같습니다.

## 의존성 메모

| 패키지 | 넣은 이유 |
| --- | --- |
| `expo`, `expo-router` + `expo-constants`, `expo-linking`, `expo-status-bar`, `react-native-safe-area-context`, `react-native-screens` | 정해진 Expo + Expo Router 스택과 Router의 필수 peer |
| `react-native-reanimated`, `react-native-worklets` | Expo Router 58 네비게이션의 필수 peer(Expo SDK 58 템플릿과 같은 버전) |
| `@react-native/metro-config@0.88.2` (dev) | React Native 0.88.2와 맞지 않는 자동 설치 peer(0.89.1)를 고정 |
| `zod` | 외부 API·입력 검증을 공유 패키지에서 쓰기 위해 |
| `wrangler`, `@cloudflare/workers-types` (dev) | 정해진 Workers 스택과 타입 |
| `supabase` (dev, 루트) | DB 타입 생성 전용 CLI |
| `@types/node` (dev, 루트) | Node 내장 테스트(`node:test`)와 스크립트 타입 |
| `@electric-sql/pglite` (dev, 루트) | Docker 없이 마이그레이션·RLS·트리거를 검증하는 인메모리 PostgreSQL |
| `typescript` (dev) | 프로젝트 공통 타입 검사 |

- 앱 아이콘·파비콘·웹 매니페스트 아이콘 PNG는 저장소 밖 도구로 SVG 원본에서 한 번 생성했습니다(`public/icon-192.png`, `public/icon-512.png` 포함). 런타임 의존성은 늘리지 않았습니다.
- pnpm 12가 설치 중 `pnpm-workspace.yaml`에 `allowBuilds`(`esbuild`, `workerd`)와 `minimumReleaseAgeExclude`를 기록했습니다. 둘 다 설치·실행에 필요합니다.
- `pnpm-workspace.yaml`의 `overrides`로 `@expo/fingerprint`가 의존하는 `minimatch`를 10.2.6에서 11.0.15로 올렸습니다. 10.x의 보안 권고 2건(GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4)을 없애기 위해서이고, Expo 내보내기·타입 검사·테스트·`expo-doctor`로 호환성을 확인했습니다.
