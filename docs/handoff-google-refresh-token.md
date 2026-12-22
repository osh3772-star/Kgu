# 핸드오프: 구글 캘린더 갱신 토큰 서버 보관 (2026-12-22)

> 구현 문서가 아니라 **다음 작업자(사람·AI)용 인계 문서**다. 이 PR에서는 코드를 바꾸지 않았다.
> 출발점: `docs/2026-12-22-calendar-sync-issues.md` §1-③, §3-3.

## 1. 풀려는 문제

- 지금은 구글 액세스 토큰(`provider_token`)을 탭의 `sessionStorage`에만 둔다. 탭을 닫거나 새 탭·다른 기기에서 열면, 또는 토큰이 만료되면 사용자가 "구글 캘린더 권한 연결"을 다시 눌러야 한다.
- Supabase는 provider 토큰을 갱신하지 않고 DB에 저장하지도 않는다. 갱신하려면 앱이 `provider_refresh_token`으로 새 액세스 토큰을 받아야 한다. 출처: https://supabase.com/docs/guides/auth/social-login ("Supabase Auth does not manage refreshing the provider token for the user.")
- 목표: 사용자가 한 번 연결하면 탭·기기와 관계없이 "구글 캘린더" 버튼이 바로 저장되게 한다.

## 2. 지금 구조 (코드로 확인, 이 문서와 같은 PR 기준)

| 위치 | 하는 일 |
| --- | --- |
| `apps/app/src/lib/kakao-auth.ts` `connectGoogleCalendar()` | 로그인과 분리된 클라이언트(`getCalendarConnectClient()`)로 `calendar.events` 스코프, `include_granted_scopes: "true"`, `prompt: "select_account"` OAuth 시작, `/calendar?gcal=1`로 돌아옴. **`access_type: "offline"`은 없음** → 지금은 갱신 토큰을 받지 않는다 |
| `apps/app/src/lib/kakao-auth.ts` `read/write/clearSessionGoogleToken` | `sessionStorage` 키 `kgu-gcal-token` |
| `apps/app/src/state/app-store.tsx` | 돌아온 코드를 `exchangeCalendarCode()`로 `provider_token`으로 바꾸고 `checkGoogleCalendarAccess()`로 확인 후 상태와 `sessionStorage`에 둠. 임시 세션은 바로 끝낸다. `clearGoogleCalendarToken()`이 둘 다 비움 |
| `apps/app/src/lib/google-calendar.ts` | 브라우저가 Google Calendar API를 직접 호출. 401과 권한 관련 403 → `auth_required`, 요청 한도 403 → `error`(연결 유지) |
| `workers/api/src/explain.ts` `verifySupabaseUser()` | 요청의 Supabase JWT로 `/auth/v1/user`를 불러 로그인 사용자 확인(다른 엔드포인트가 이미 씀, 예: `DELETE /api/me`) |
| `supabase/migrations/20261223000000_ai_daily_usage.sql` | "RLS 켜고 정책 0개, service_role만" 패턴의 예시 |
| `workers/api/wrangler.jsonc` | `ALLOWED_ORIGIN`에 웹 주소 2개. 시크릿은 `wrangler secret put`(`docs/deploy.md`) |

## 3. 제안 설계

### 3-1. 갱신 토큰 받기 (앱)

1. `connectGoogleCalendar()`의 `queryParams`에 `access_type: "offline"`과 `prompt: "consent select_account"`를 넣는다(지금은 `select_account`만 있다. 이미 허용한 계정은 동의 화면을 다시 거쳐야 갱신 토큰이 온다). 구글은 기본으로 갱신 토큰을 주지 않는다. 출처: https://supabase.com/docs/guides/auth/social-login/auth-google
2. `exchangeCalendarCode()`가 받은 `session.provider_refresh_token`이 있으면 **브라우저에 저장하지 말고** 곧바로 `POST /api/google-calendar/connect`로 보낸다(본문: refresh token, 헤더: **지금 로그인한 계정**의 Supabase JWT. 연결용 임시 세션의 JWT를 쓰면 카카오 사용자의 토큰이 다른 계정에 저장된다). 보낸 뒤 메모리에서도 버린다.
3. 액세스 토큰은 지금처럼 `sessionStorage`에 둬도 된다(짧게 사는 값).

### 3-2. 저장 (Supabase)

새 마이그레이션 예: `supabase/migrations/20261226000000_google_calendar_tokens.sql`

```sql
create table if not exists public.google_calendar_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token_ciphertext text not null,  -- base64(AES-GCM 암호문)
  iv text not null,                         -- base64(12바이트)
  key_version smallint not null default 1,  -- 키 교체용
  scope text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_refreshed_at timestamptz
);
alter table public.google_calendar_tokens enable row level security;
revoke all on table public.google_calendar_tokens from public, anon, authenticated;
grant all on table public.google_calendar_tokens to service_role;
-- 정책 0개: 앱(anon/authenticated)은 읽지도 쓰지도 못한다. Workers(service_role)만 다룬다.
```

- 암호화 키는 **DB에 두지 않는다.** Workers 시크릿 `GCAL_TOKEN_KEY`(32바이트 base64)에 두고 Web Crypto `AES-GCM`으로 Workers 안에서만 암·복호화한다. 키를 바꿀 때는 `GCAL_TOKEN_KEY_V2` + `key_version`으로 점진 교체.
- 대안: Supabase Vault. `TODO(확인 필요)`: 이 프로젝트 요금제에서 Vault를 쓸 수 있는지, Workers에서 RPC로 다루는 비용.
- `on delete cascade`로 회원 탈퇴(`DELETE /api/me` → `account-delete.ts`) 때 같이 지워지는지 테스트로 확인한다.

### 3-3. Workers 엔드포인트 (`workers/api`)

| 메서드·경로 | 하는 일 |
| --- | --- |
| `POST /api/google-calendar/connect` | `verifySupabaseUser()` → 받은 refresh token으로 구글 토큰 엔드포인트에서 한 번 갱신해 유효성·`calendar.events` 스코프 확인 → 암호화해 upsert. 응답에 refresh token을 절대 돌려주지 않는다 |
| `POST /api/google-calendar/token` | `verifySupabaseUser()` → 복호화 → `https://oauth2.googleapis.com/token`에 `grant_type=refresh_token` → `{ access_token, expires_in }`만 돌려줌. `last_refreshed_at` 갱신 |
| `DELETE /api/google-calendar/connect` | 구글 `https://oauth2.googleapis.com/revoke`로 철회 → 행 삭제. 화면의 "연결 해제"가 부른다 |

- 필요한 시크릿: `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`(Supabase Google provider에 넣은 것과 **같은 웹 클라이언트**여야 갱신이 된다), `GCAL_TOKEN_KEY`. `.env.example`에는 이름만.
- 사용자별 요청 제한: 기존 `checkRateLimit()`처럼 `gcal_token:${userId}` 예: 분당 10회.
- 더 안전한 대안: 액세스 토큰도 브라우저로 내보내지 않고 Workers가 Calendar API를 대신 부르는 프록시. 보안은 낫지만 CSP·코드 변경이 크다. 먼저 위 표 방식으로 하고, 필요하면 옮긴다.

### 3-4. 만료·401 흐름

1. 브라우저가 Calendar API에서 401/403(`auth_required`)을 받는다.
2. 로그인 상태면 `POST /api/google-calendar/token`을 **한 번만** 부른다. 성공하면 새 토큰을 상태·`sessionStorage`에 넣고 원래 요청을 **한 번만** 다시 시도한다.
3. 토큰 엔드포인트가 `invalid_grant`(사용자가 권한 철회, 비밀번호 변경 등)를 받으면 서버가 행을 지우고 `409 reconnect_required`를 돌려준다. 브라우저는 지금처럼 `clearGoogleCalendarToken()` 후 "다시 연결" 안내.
4. 새 탭을 열었을 때 `sessionStorage`가 비어 있으면, 로그인 상태에서 `token`을 한 번 불러 연결 상태를 복원한다(행이 없으면 미연결로 표시).
5. 403이 요청 한도 때문이면(`rateLimitExceeded` 등) 권한 만료로 보지 않는다. 앱에는 이미 나눠 두었다(`isAuthFailure`).

## 4. 보안 위험과 체크리스트

- [ ] refresh token은 장기 접근 권한이다. DB 유출만으로는 못 쓰게 암호화하고, 키는 Workers 시크릿에만 둔다.
- [ ] 로그·에러 메시지·응답 본문에 refresh token, 액세스 토큰, 암호문을 남기지 않는다(`hardening.test.ts`처럼 테스트로 막기).
- [ ] RLS 켜기 + anon/authenticated 권한 회수 + 정책 0개. `supabase/tests/check-migration.mts`에 검사 추가.
- [ ] CORS는 기존 `ALLOWED_ORIGIN`만. 세 엔드포인트 모두 Supabase JWT 필수.
- [ ] "연결 해제"와 회원 탈퇴 때 구글 쪽 철회 + 행 삭제.
- [ ] **공개 고지 수정 필요:** 개인정보처리방침(`apps/app/src/content/legal.ts`)과 구글 심사 제출 문구(`docs/google-calendar-oauth.md` §3-1)는 지금 "브라우저에만, 서버·DB 저장 안 함"이라고 약속한다. 서버 보관을 시작하기 전에 문구를 바꾸고, 구글 데이터 액세스 심사에 변경을 알려야 하는지 확인한다. `TODO(확인 필요)`
- [ ] 갱신 토큰 수명: `TODO(확인 필요)`: 앱이 "테스트" 게시 상태면 구글 refresh token이 7일 뒤 만료된다고 알려져 있다. 지금은 프로덕션 단계(`docs/google-calendar-oauth.md` §2)라 해당 없을 가능성이 크지만 구글 공식 문서로 확인할 것.
- [ ] 데모(로그아웃) 사용자는 서버 보관 대상이 아니다. 로그인 사용자만.

## 5. 테스트 방법

- **단위(Workers):** `workers/api/src/*.test.ts`의 기존 방식처럼 `fetch`를 가짜로 바꿔 `/auth/v1/user`, `oauth2.googleapis.com/token`, `/revoke`, Supabase REST 응답을 흉내 낸다. 확인할 것: JWT 없으면 401, 다른 사용자 행 못 읽음, 응답에 refresh token 없음, `invalid_grant`면 행 삭제 + `reconnect_required`, 암·복호화 왕복, 키 버전 교체.
- **단위(앱):** `apps/app/tests/google-calendar.test.mts`에 "401 → token 1회 → 재시도 1회 → 그래도 실패하면 연결 해제" 흐름 테스트.
- **DB:** `pnpm test:db`(마이그레이션 검사)에 RLS·권한 회수 확인 추가.
- **수동:** ① 연결 → 탭 닫기 → 새 탭에서 "구글 캘린더" 버튼이 바로 저장되는지 ② 1시간 뒤(또는 토큰 강제 만료) 다시 저장되는지 ③ myaccount.google.com/permissions에서 철회 → 다시 연결 안내가 뜨는지 ④ "연결 해제"·회원 탈퇴 뒤 테이블 행이 없는지.
- 끝나면 루트에서 `pnpm check && pnpm export:web`.
