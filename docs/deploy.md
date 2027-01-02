# 배포 · 운영 체크리스트

이 문서는 뼈대 단계에서 **로컬로 확인한 것**과 **실제 계정·기기가 있어야 확인할 수 있는 것**을 구분해 둡니다. 비밀값은 저장소에 넣지 않고, 각 플랫폼의 시크릿 저장소에만 넣습니다.

## 자동 배포

**main에 합치면 저절로 올라간다.** CI가 윈도우와 리눅스에서 통과하면 `.github/workflows/deploy.yml`이 서버(`kgu-api`), 웹(`kgu-calendar`), 웹의 두 번째 주소(`team03-app`)를 차례로 올리고, 학생이 받는 것이 방금 올린 것인지 확인한다. 실패하면 GitHub가 메일을 보낸다.

- **손으로 배포하지 않는다.** 합치지 않은 것을 손으로 올리면 다음에 누가 합칠 때 사라진다. 급하면 GitHub의 Actions → Deploy → Run workflow로 지금 main을 다시 올린다.
- **DB 구조를 바꿨으면 DB가 먼저다.** `supabase/migrations`에 새 파일이 있는데 `supabase/applied.txt`가 그 이름이 아니면 아무것도 올리지 않고 멈춘다. 운영 DB에 적용한 뒤 `applied.txt`를 고쳐 합친다.
- **되돌리기:** 잘못된 PR을 GitHub에서 Revert해서 합친다. 그보다 급하면 Cloudflare 화면에서 이전 버전으로 되돌린다(Workers는 Deployments, Pages는 그 배포의 Rollback).
- **앱은 따로 올린다.** 깔린 앱에 보내는 것은 `pnpm --filter @kgu/mobile update:publish`다(`docs/app-plan.md`).
- **접근 키:** Cloudflare의 계정 키 `GitHub 자동 배포`. 권한은 Workers Scripts 편집과 Cloudflare Pages 편집 둘뿐이다. GitHub의 `production` 환경에만 있고 main에서만 쓸 수 있다. 새거나 끝날 때가 되면 Cloudflare에서 지우고 새로 만들어 `gh secret set CLOUDFLARE_API_TOKEN --env production`으로 넣는다.
- 서버를 올릴 수 있는 키는 서버가 가진 권한을 모두 쓸 수 있는 것과 같다. main에 합칠 수 있는 사람을 늘릴 때 이것을 먼저 생각한다.

## 웹 정적 사이트

로컬에서 확인한 명령:

```powershell
pnpm export:web                 # apps/app/dist-web 생성 + 정적 검사
pnpm preview:web                # http://127.0.0.1:4173 에서 미리보기
```

- 배포 폴더는 `apps/app/dist-web`입니다. `index.html`·`login.html`·`calendar.html`·`profile.html`·`404.html`과 `_headers`·`_redirects`·`manifest.webmanifest`·아이콘이 들어 있어야 합니다.
- Cloudflare Pages·Netlify처럼 `_headers`·`_redirects`를 읽는 정적 호스트를 기준으로 했습니다. 빌드 명령은 `pnpm export:web`, 출력 디렉터리는 `apps/app/dist-web`으로 지정합니다.
- `/` → `/login` 302 리디렉트, 확장자 없는 주소의 clean URL 연결은 호스트의 기본 동작에 맡깁니다. `_redirects`를 읽지 않는 호스트에서는 `index.html`의 `<Redirect href="/login" />`가 대신 동작합니다.
- `_headers`의 CSP는 `default-src 'self'` 기반이고, `connect-src`에는 앱이 부르는 Workers API(`kgu-api`, 한국장학재단 공공데이터 중계 `GET /api/kosaf`도 여기 있음), Supabase 주소, 구글 캘린더 직접 보내기용 `https://www.googleapis.com`을 허용해 두었습니다. `team03-app` 워커는 구글 OAuth 심사용 홈페이지 주소라서 같은 `dist-web`을 정적 자산으로 올려 둡니다(자세한 건 `docs/google-calendar-oauth.md`). 주소를 바꾸면(커스텀 도메인 등) 이 줄도 같이 바꿉니다. Supabase를 앱에서 직접 부르게 되면 그 출처도 추가하고, 인라인 스크립트가 바뀌면 `after-export-web.mts`가 알려 주는 해시로 갱신합니다.
- 서버 연결은 빌드할 때 넘기는 공개 환경변수 2개로 합니다(값은 저장소에 두지 않고 `.env` 파일도 만들지 않습니다): `EXPO_PUBLIC_API_URL`(Workers API 주소, 있으면 학생 캘린더가 `GET /api/schedules`의 검수 완료 일정을 읽고 실패하면 내장 예시 일정으로 돌아갑니다), `EXPO_PUBLIC_KOSAF_URL`(공공데이터 중계 주소, 있으면 캘린더 아래에 "한국장학재단 공공데이터" 칸이 나타납니다). 예: `$env:EXPO_PUBLIC_API_URL="https://<api-domain>"; $env:EXPO_PUBLIC_KOSAF_URL="https://<api-domain>/api/kosaf"; pnpm export:web`
- 2026-12-18 `apps/app/dist-web`을 zip으로 묶어 Cloudflare Pages(직접 업로드, 프로젝트 `kgu-calendar`)에 올렸습니다. `/`는 302로 `/login`, `/nonexistent`는 404, 보안 헤더(CSP·HSTS·nosniff·DENY·no-referrer)가 모두 적용됐습니다. `EXPO_PUBLIC_SUPABASE_URL`은 넣지 않았습니다: 로그인 화면의 Supabase OAuth는 새 주소로 보내기만 하고 돌아온 세션을 앱이 읽지 않아서, 지금은 데모 로그인만 동작합니다.
- `_headers`에는 HSTS(`Strict-Transport-Security: max-age=31536000`)를 포함했습니다. 미리보기 서버(HTTP)에는 HSTS를 보내지 않습니다.
- TODO(확인 필요): 실제 도메인, HTTPS 인증서, 호스팅 사업자 계정과 배포 파이프라인은 아직 정하지 않았습니다.

## Workers API

로컬에서 확인한 명령:

```powershell
pnpm --filter @kgu/api exec wrangler deploy --dry-run
pnpm dev:api                    # GET http://127.0.0.1:8787/health
```

- 배포 시 `wrangler.jsonc`의 cron 네 개(04:00 백업, 07:00 공지, 07:30 청년정책, 09:00~10:55 마감 알림, 모두 한국 시간)가 함께 등록됩니다. 뜻은 `workers/api/src/crons.ts`에 있습니다.
- 시크릿은 `pnpm --filter @kgu/api exec wrangler secret put "<이름>"`으로 넣습니다. 이름은 루트 `.env.example`의 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FIRECRAWL_API_KEY`, `META_ACCESS_TOKEN`, `META_APP_SECRET`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`, `AI_API_KEY`, `AI_MODEL_ID`, `AI_FALLBACK_MODEL_ID`, `ADMIN_API_TOKEN`, `DATA_GO_KR_KEY`(공공데이터포털 일반 인증키, `GET /api/kosaf`용), `DECISION_API_KEY`(Gemini Decision 2 판정 AI, 추출 초안 재확인용), `DECISION_MODEL_ID`(선택, 기본 `jev-1.16.0`)입니다.
- TODO(확인 필요): Cloudflare 계정 로그인, 실제 배포, 커스텀 도메인, Workers 유료 플랜 한도는 이 환경에서 확인하지 못했습니다.

### 백업 저장소와 마감 알림 열쇠 (처음 한 번)

1. 저장소: `pnpm --filter @kgu/api exec wrangler kv namespace create KV`로 만들고, 나온 id를 `wrangler.jsonc`의 `kv_namespaces`에 적는다. 없으면 백업과 오류 메일이 돌지 않는다.
2. 열쇠: `node workers/api/scripts/make-push-keys.mts`가 공개 열쇠를 보여 주고 개인 열쇠를 파일로 만든다. 공개 열쇠는 `wrangler.jsonc`의 `VAPID_PUBLIC_KEY`에 적고, 개인 열쇠는 안내대로 `wrangler secret put VAPID_PRIVATE_KEY`에 넣은 뒤 파일을 지운다. **바꾸면 이미 켠 학생의 알림이 모두 끊긴다.** 다시 켜야 온다.
3. 표: `supabase/migrations/20261231000000_push_reminders.sql`. API보다 먼저 적용한다.

### 서버가 도는 곳

`wrangler.jsonc`의 `placement`로 서울(`aws:ap-northeast-2`)에 둔다. 학생, DB(Supabase), 공공기관 자료, AI(Upstage)가 모두 한국에 있다. 2026-12-31까지는 미국에 있었고, 옮긴 뒤 공고를 받는 시간이 0.30초에서 0.10초로 줄었다. 자리를 정하지 않으면 한국 접속이 홍콩으로 가기도 하고, 거기서는 Gemini가 막힌다. 응답의 `cf-placement`가 `ICN`이면 서울이다. 자리를 옮긴 직후에는 저장해 둔 목록이 비어 채용 공고가 한 번 느리다.

**바깥에서 받아 오는 자료는 Cloudflare의 캐시(`cf.cacheTtl`)에 맡기지 않는다.** 원본에 못 닿으면 옛 사본을 오류 없이 계속 내준다. 받은 때를 직접 적는다(`kosaf.ts`, `job-alio.ts`).

### 공고 추출 AI(Gemini) 키 넣기

> **지금 쓰는 AI는 Upstage `solar-mini-4-5`다**(`wrangler.jsonc`의 `AI_MODEL_ID`, 키는 `AI_API_KEY`). 아래 순서는 Gemini로 되돌릴 때만 쓴다.


1. [Google AI Studio](https://aistudio.google.com/)에서 Gemini API 키를 직접 발급합니다(계정·약관 동의는 본인이 합니다).
2. 배포용: `pnpm --filter @kgu/api exec wrangler secret put AI_API_KEY` 를 실행하고 키를 붙여 넣습니다.
3. 로컬용: `workers/api/.dev.vars`에 `AI_API_KEY=...` 한 줄을 넣습니다. 이 파일은 커밋하지 않습니다.
4. 모든 Gemini 호출(공고 추출, `POST /api/explain` 쉬운 설명)은 `gemini-helium`을 씁니다(공식 모델 코드, 2026-12-19 aistudio.google.com/docs/models에서 확인). 상위 모델로 넘기는 단계는 기본으로 없습니다(같은 모델이라 건너뜀). 꼭 바꿔야 하면 `AI_MODEL_ID`, `AI_FALLBACK_MODEL_ID`를 같은 방법으로 넣습니다.

배포 때 넣을 값(한 줄에 하나, 실행하면 값을 붙여 넣으라고 물어봅니다):

```powershell
pnpm --filter @kgu/api exec wrangler secret put AI_API_KEY        # Gemini 키 (필수)
pnpm --filter @kgu/api exec wrangler secret put ADMIN_API_TOKEN   # 관리자 추출 API 키 (없으면 /api/extract가 503)
pnpm --filter @kgu/api exec wrangler secret put DATA_GO_KR_KEY    # 공공데이터포털 일반 인증키 (없으면 /api/kosaf가 503)
pnpm --filter @kgu/api exec wrangler secret put DECISION_API_KEY  # Gemini Decision 2 열쇠 (없으면 판정 AI 재확인을 건너뜀)
pnpm --filter @kgu/api exec wrangler secret put TIMETABLE_AI_API_KEY  # 시간표 캡처를 읽는 이미지 AI 키 (없으면 시간표는 직접 넣기만 됨, docs/timetable.md)
pnpm --filter @kgu/api exec wrangler secret put AI_MODEL_ID       # 선택: 기본 gemini-helium (보통 넣지 않음)
```

- 키가 없으면 AI 단계는 건너뛰고 규칙 기반 초안만 만듭니다. 앱은 그대로 돌아갑니다.
- 흐름: 구조화 출력(JSON 스키마)으로 받기 → zod 검사(한국 시간 형식, 근거 문장이 원문에 있는지 포함) → 틀리면 고칠 점을 알려 주고 한 번 더 → 그래도 안 되면 상위 모델 한 번 → 그래도 안 되면 `engine: "needs_review"`(사람 확인 필요). 결과는 언제나 draft이고 원문 링크가 붙습니다.
- 조건 판정(내 조건 일치·확인 필요·대상 외)은 AI가 아니라 `packages/shared/src/matching.ts`가 합니다.
- 학생용 쉬운 설명(`POST /api/explain`)은 Supabase 로그인 토큰이 있어야 부를 수 있고, 장학금 정보와 조건 판정 문장만 보냅니다(이름·학번·프로필 없음).
- TODO(확인 필요): 실제 키로 `gemini-helium`을 불러 본 적은 없습니다. 요청 형식은 Google의 generateContent 구조화 출력 문서(REST 예시)를 따랐고, Google이 이 API를 "Legacy"로 표시하고 Interactions API를 안내하고 있어 나중에 옮길지 확인이 필요합니다. 생각 수준(thinking level)은 기본값(high)을 그대로 씁니다.

## Supabase

```powershell
pnpm exec supabase link --project-ref "<project-ref>"
pnpm exec supabase db push
pnpm gen:types:remote           # packages/shared/src/database.types.ts
```

- 마이그레이션 적용 전에 `pnpm test:db`로 PGlite 검사를 통과해야 합니다. 모든 테이블에 RLS가 켜져 있고, 학생에게는 `schedules.status = 'verified'`만 보입니다.
- `SUPABASE_SERVICE_ROLE_KEY`는 Workers 시크릿에만 둡니다. 앱에는 `EXPO_PUBLIC_SUPABASE_URL`과 `EXPO_PUBLIC_SUPABASE_ANON_KEY`만 넣습니다.
- TODO(확인 필요): 실제 프로젝트에 마이그레이션 적용·`database.types.ts` 생성, 구글·카카오 OAuth 리디렉트 URI 설정은 Docker·Supabase 프로젝트가 없어 확인하지 못했습니다.

## GitHub

- `.github/workflows/ci.yml`은 `pnpm install --frozen-lockfile` → `pnpm audit --audit-level=moderate` → `pnpm check` → `pnpm export:web`을 실행합니다. `actions/checkout@v7.0.1`·`pnpm/action-setup@v6.1.1`·`actions/setup-node@v7.2.0`을 커밋 SHA로 고정했습니다.
- `.github/dependabot.yml`이 npm·GitHub Actions 업데이트를 매주 월요일 09:00(KST)에 묶어 제안합니다. Expo SDK와 버전을 맞춰야 하는 앱 패키지(`expo*`, `react`, `react-native*`, `@react-native/metro-config`, `@types/react`)와 메이저 업데이트는 제안에서 제외하므로, SDK를 올릴 때 `npx expo install --fix`로 직접 맞춥니다.
- 2026-12-18 `main` 푸시 CI가 원격 GitHub Actions의 `ubuntu-latest`(1분 11초)·`windows-latest`(2분 35초) 매트릭스(d8f05db)에서 모두 통과했습니다. 첫 실행(a42a0d0)은 리눅스에서만 드러난 미리보기 서버의 역슬래시 경로 처리 차이로 실패해 `serve-web.mts`를 고치고 윈도우·리눅스 매트릭스로 넓혔습니다.
- TODO(확인 필요): 실제 호스팅·Workers·Supabase 배포는 아직 실행하지 않았습니다(아래 "배포 후 확인" 참고).

## 배포 후 확인

```powershell
curl.exe -I "https://<web-domain>/"
curl.exe -I "https://<web-domain>/login"
curl.exe -I "https://<web-domain>/nonexistent"
curl.exe -i "https://<api-domain>/health"
```

- `/`는 `302`로 `/login`을 가리켜야 합니다(`_redirects`를 읽는 호스트인 경우).
- `/login`과 `/nonexistent` 응답에 `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`가 붙고, `/nonexistent`는 `404`여야 합니다.
- `/health`는 `200`과 `{"status":"ok","service":"kgu-api"}`를 돌려주어야 합니다.
- TODO(확인 필요): 위 확인은 실제 도메인·배포 환경이 없어 실행하지 못했습니다.
