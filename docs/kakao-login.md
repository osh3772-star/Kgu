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
3. 동의항목에서 **닉네임**을 켠다. 이메일은 비즈 앱에서만 쓸 수 있으니 받지 않는다.
4. Supabase 대시보드 → Authentication → Providers → Kakao에 REST API 키와 Client Secret을 넣고, **Allow users without an email**을 켠다.
5. Supabase → Authentication → URL Configuration의 Redirect URLs에 `https://<배포 주소>/calendar`와 `http://localhost:8081/calendar`를 넣는다.
6. `.env`에 `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`를 넣는다. 서비스 키는 앱에 넣지 않는다.

## 확인 필요

- TODO(확인 필요): `scopes: "profile_nickname"`만 보내도 Supabase가 `account_email`을 붙이지 않는지 실제 로그인으로 확인한다. 붙으면 KOE205 오류가 난다.
