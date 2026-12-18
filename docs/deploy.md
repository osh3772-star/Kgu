# 배포 · 운영 체크리스트

이 문서는 뼈대 단계에서 **로컬로 확인한 것**과 **실제 계정·기기가 있어야 확인할 수 있는 것**을 구분해 둡니다. 비밀값은 저장소에 넣지 않고, 각 플랫폼의 시크릿 저장소에만 넣습니다.

## 웹 정적 사이트

로컬에서 확인한 명령:

```powershell
pnpm export:web                 # apps/app/dist-web 생성 + 정적 검사
pnpm preview:web                # http://127.0.0.1:4173 에서 미리보기
```

- 배포 폴더는 `apps/app/dist-web`입니다. `index.html`·`login.html`·`calendar.html`·`profile.html`·`404.html`과 `_headers`·`_redirects`·`manifest.webmanifest`·아이콘이 들어 있어야 합니다.
- Cloudflare Pages·Netlify처럼 `_headers`·`_redirects`를 읽는 정적 호스트를 기준으로 했습니다. 빌드 명령은 `pnpm export:web`, 출력 디렉터리는 `apps/app/dist-web`으로 지정합니다.
- `/` → `/login` 302 리디렉트, 확장자 없는 주소의 clean URL 연결은 호스트의 기본 동작에 맡깁니다. `_redirects`를 읽지 않는 호스트에서는 `index.html`의 `<Redirect href="/login" />`가 대신 동작합니다.
- `_headers`의 CSP는 현재 정적 앱만 기준입니다(`default-src 'self'`). 다음 단계에서 앱이 Supabase·Workers API를 직접 호출하면 `connect-src`(필요하면 `img-src`)에 출처를 추가하고, 인라인 스크립트가 바뀌면 `after-export-web.mts`가 알려 주는 해시로 갱신합니다.
- `_headers`에는 HSTS(`Strict-Transport-Security: max-age=31536000`)를 포함했습니다. 미리보기 서버(HTTP)에는 HSTS를 보내지 않습니다.
- TODO(확인 필요): 실제 도메인, HTTPS 인증서, 호스팅 사업자 계정과 배포 파이프라인은 아직 정하지 않았습니다.

## Workers API

로컬에서 확인한 명령:

```powershell
pnpm --filter @kgu/api exec wrangler deploy --dry-run
pnpm dev:api                    # GET http://127.0.0.1:8787/health
```

- 배포 시 `wrangler.jsonc`의 cron `0 22 * * *`(다음 날 07:00 KST)이 함께 등록됩니다.
- 시크릿은 `pnpm --filter @kgu/api exec wrangler secret put "<이름>"`으로 넣습니다. 이름은 루트 `.env.example`의 `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FIRECRAWL_API_KEY`, `META_ACCESS_TOKEN`, `META_APP_SECRET`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`, `AI_API_KEY`, `AI_MODEL_ID`입니다.
- TODO(확인 필요): Cloudflare 계정 로그인, 실제 배포, 커스텀 도메인, Workers 유료 플랜 한도는 이 환경에서 확인하지 못했습니다.

## Supabase

```powershell
pnpm exec supabase link --project-ref "<project-ref>"
pnpm exec supabase db push
pnpm gen:types:remote           # packages/shared/src/database.types.ts
```

- 마이그레이션 적용 전에 `pnpm test:db`로 PGlite 검사를 통과해야 합니다. 모든 테이블에 RLS가 켜져 있고, 학생에게는 `schedules.status = 'verified'`만 보입니다.
- `SUPABASE_SERVICE_ROLE_KEY`는 Workers 시크릿에만 둡니다. 앱에는 `EXPO_PUBLIC_SUPABASE_URL`과 `EXPO_PUBLIC_SUPABASE_ANON_KEY`만 넣습니다.
- TODO(확인 필요): 실제 프로젝트에 마이그레이션 적용·`database.types.ts` 생성, 구글·카카오 OAuth 리디렉트 URI와 Expo 안드로이드 딥링크 복귀 설정은 Docker·Supabase 프로젝트·기기가 없어 확인하지 못했습니다.

## 안드로이드

로컬에서 확인한 명령:

```powershell
pnpm export:android             # apps/app/dist-android 에 JS 번들 생성
```

- TODO(확인 필요): Android SDK·에뮬레이터·기기에서의 실행, `expo prebuild`/development build, 배포용 `applicationId`(`app.json`의 `android.package`), 서명 키(keystore)와 스토어 등록 정보는 아직 정하지 않았습니다. `versionCode`는 `1`로 고정했습니다.
- TODO(확인 필요): 구글·카카오 OAuth 후 `kgucalendar://` 스킴으로 돌아오는 딥링크 설정.

## GitHub

- `.github/workflows/ci.yml`은 `pnpm install --frozen-lockfile` → `pnpm audit --audit-level=moderate` → `pnpm check` → `pnpm export:web` → `pnpm export:android`를 실행합니다. action은 커밋 SHA로 고정했습니다.
- `.github/dependabot.yml`이 npm·GitHub Actions 업데이트를 매주 월요일 09:00(KST)에 묶어 제안합니다.
- TODO(확인 필요): 원격 저장소에 올린 뒤 GitHub Actions가 실제로 통과하는지 확인해야 합니다. 로컬에서는 같은 명령이 통과했습니다.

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
