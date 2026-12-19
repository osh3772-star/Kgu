# 카카오 로그인 설정 (웹 전용)

앱은 Supabase Auth의 카카오 로그인을 쓴다. 웹만 지원한다.

## 흐름

1. 로그인 화면의 "카카오톡으로 시작하기"를 누르면 `supabase.auth.signInWithOAuth({ provider: "kakao" })`가 카카오 로그인 화면으로 보낸다.
2. 로그인이 끝나면 `{웹 주소}/calendar`로 돌아온다. PKCE 방식이라 주소의 `?code=`를 Supabase가 세션으로 바꾼다.
3. `AppStoreProvider`가 세션을 받아 로그인 상태로 만든다. 이메일은 읽지 않고 닉네임만 화면에 쓴다.
4. `EXPO_PUBLIC_SUPABASE_URL`·`EXPO_PUBLIC_SUPABASE_ANON_KEY`가 없으면 데모 로그인으로 동작한다.

## 설정 순서 (사람이 직접)

1. 카카오 개발자 포털에서 앱을 만들고 **카카오 로그인**을 켠다.
2. Redirect URI에 `https://<프로젝트>.supabase.co/auth/v1/callback`을 넣는다.
3. **개인 개발자 비즈 앱으로 전환**한다(앱 → 일반 → 비즈니스 정보. 앱 아이콘 등록, 본인인증, 약관 동의 필요. 사업자번호는 필요 없다). Supabase가 `account_email`을 함께 요청하는데, 비즈 앱이 아니면 이메일 동의항목을 켤 수 없어 로그인이 KOE205로 막힌다.
4. 동의항목에서 **닉네임**, **프로필 사진**, **카카오계정(이메일)**을 켠다. 닉네임은 필수, 나머지는 선택 동의로 둬도 된다. 앱은 이메일을 읽지 않는다.
5. Supabase 대시보드 → Authentication → Providers → Kakao를 켜고 REST API 키와 Client Secret을 넣는다. Client Secret은 카카오 앱 → 플랫폼 키 → REST API 키 수정 화면의 **카카오 로그인** 코드이다(비즈니스 인증 코드가 아니다). **Allow users without an email**도 켠다.
6. Supabase → Authentication → URL Configuration의 Redirect URLs에 배포 주소(`https://<배포 주소>/**`)와 `http://localhost:8081/**`를 넣는다.
7. `.env`에 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`를 넣는다. 서비스 키는 앱에 넣지 않는다.

## 확인한 것과 남은 것

- 확인함(2026-12-19): 비즈 앱 전환 전에는 닉네임만 켜 두면 Supabase가 `account_email profile_image profile_nickname`을 요청해 카카오가 KOE205를 돌려준다. 우리 쪽 `scopes` 옵션으로는 기본 scope를 줄일 수 없다.
- 확인함(2026-12-19): 개인 개발자 비즈 앱 전환 + 동의항목(닉네임 필수, 프로필 사진·이메일 선택) 설정 뒤 로컬(`http://localhost:8081`)에서 카카오 로그인 왕복이 `/calendar`까지 성공하고 세션이 저장된다. 구글 로그인도 같은 방식(`signInWithOAuth`, PKCE)으로 왕복이 성공한다.
- 구글·카카오 모두 `authorize` 주소를 직접 열지 않는다. 직접 열면 `#access_token`(implicit)으로 돌아와 PKCE 클라이언트가 세션을 못 읽는다.
- 이메일 동의는 선택이지만, 동의하면 Supabase 인증(`auth.users`)에 저장된다. 앱 화면에서는 읽지 않는다.
- TODO(확인 필요): 배포 주소(`https://team03-app.team03click.workers.dev`, `https://kgu-calendar.pages.dev`)에서의 왕복. 배포 빌드에 `EXPO_PUBLIC_SUPABASE_URL`·`EXPO_PUBLIC_SUPABASE_ANON_KEY`가 들어가야 한다.
