# 디자인 · 읽기 가이드

빈 화면 3개(로그인·캘린더·프로필)에 적용하는 시각 규칙과 읽기 기준입니다. 값의 원천은 `apps/app/src/theme/tokens.ts`입니다.

## 원칙

- **조용한 종이, 또렷한 잉크.** 크림색 바탕(`paper`)에 짙은 글자(`ink`), 코발트(`primary`)는 현재 단계·포커스·주요 강조에만 씁니다. 앰버(`accent`)는 작은 포인트로만 씁니다.
- **한 화면에 큰 제목 하나.** 화면마다 `h1` 하나, 빈 상태 카드 제목은 `h2`입니다.
- **장식은 읽기를 돕지 않으면 숨긴다.** 히어로 일러스트는 `aria-hidden`이고, 같은 내용을 본문과 다음 단계 타일이 글로 설명합니다.
- **글꼴은 두 가지.** 제목(`h1`~`h3`)과 위 메뉴는 배스킨라빈스(`fonts.family`)로, 본문과 작은 글씨는 Wanted Sans(`fonts.body`)로 그립니다. 배스킨라빈스는 굵기가 하나뿐이라 작은 글자에서 획이 뭉치고 강조가 보이지 않습니다.
- **이름과 제목은 `screenText`로 그린다.** 줄이 가운뎃점으로 시작하지 않게 묶고, 제목 글꼴에 없는 Ⅰ·Ⅱ를 숫자로 적습니다. 시간표처럼 좁은 칸의 이름은 `cellText`로 가운데에서 나눕니다(`apps/app/src/lib/sentences.ts`). 찾기·저장·캘린더 내보내기에는 원래 글자를 씁니다.

## 타이포그래피

| 역할 | 데스크톱 | 모바일 | 좁은 화면(<360px) | 행간 | 굵기 |
| --- | --- | --- | --- | --- | --- |
| 화면 제목 `h1` | 64px | 44px | 40px | 1.13~1.2 | 800 |
| 화면 설명 | 18px | 16px | 16px | 1.65~1.7 | 500 |
| 카드 제목 `h2` | 26px | 22px | 22px | 1.4~1.45 | 800 |
| 카드 본문 | 15px | 15px | 15px | 1.73 | 500 |
| 단계 제목 | 15px | 15px | 15px | 1.47 | 700 |
| 단계 설명 | 13px | 13px | 13px | 1.54 | 500 |
| 링크 제목 | 17px | 17px | 17px | 1.41 | 800 |
| 링크 설명 | 13px | 13px | 13px | 1.54 | 500 |
| 건너뛰기 링크 | 14px | 14px | 14px | 1.43 | 700 |
| 보조 문구 | 13px | 13px | 13px | 1.4~1.5 | 600~800 |

- 웹에서는 `word-break: keep-all`로 한글을 단어 단위로 줄바꿈하고, 제목에는 `text-wrap: balance`를 씁니다.
- 설명 문단은 최대 560px, 카드 본문은 최대 620px로 줄 길이를 제한합니다.
- 여러 문장이나 항목을 한 문단에 이어 붙이지 않습니다. 휴대폰에서 글이 한 덩어리로 뭉칩니다. AI가 쓴 글처럼 길이를 모르는 글은 `Sentences`로 문장마다 문단을 나누고, " · "로 이은 금액·기간은 `Units`로 항목째 줄을 바꿉니다(`apps/app/src/components/site/readable-text.tsx`). 굵은 글씨는 첫 문장과 소제목에만 씁니다.
- 숫자 배지(`01`, `02`, `03`)는 `tabular-nums`로 폭을 맞춥니다.
- 13px 미만 글자 크기는 쓰지 않습니다. `apps/app/tests/theme.test.mts`가 `src` 안의 `fontSize`와 CSS `font-size`를 검사합니다.

## 색 대비 (WCAG AA)

| 글자 | 배경 | 대비 | 용도 |
| --- | --- | --- | --- |
| `ink` #101828 | `paper` #F5F1E8 | 15.74:1 | 제목·본문 강조 |
| `inkSoft` #475467 | `paper` #F5F1E8 | 6.82:1 | 설명·비활성 내비 |
| `inkSoft` #475467 | `surface` #FFFDF8 | 7.56:1 | 카드 글자 |
| `muted` #596273 | `paper` #F5F1E8 | 5.45:1 | 보조 문구 |
| `muted` #596273 | `surface` #FFFDF8 | 6.04:1 | 카드 보조 문구 |
| `inverse` #FFFFFF | `primary` #1B4DE4 | 6.50:1 | 브랜드 K·파란 배지 |
| `inverse` #FFFFFF | `ink` #101828 | 17.75:1 | 활성 내비·버튼 |
| `accent` #F2B33D | `ink` #101828 | 9.54:1 | 활성 내비 단계 번호 |
| `accentInk` #7A4E00 | `accentSoft` #FFF3D6 | 6.53:1 | "빈 화면" 배지 |
| `primary` #1B4DE4 | `primarySoft` #E9EEFF | 5.62:1 | 단계 배지·번호·종류 배지 |
| `primary` #1B4DE4 | `surface` #FFFDF8 | 6.40:1 | 카드 안 버튼 |

일반 본문 기준(4.5:1)을 모든 글자 조합이 넘습니다. `muted`는 이전 값(`#667085`, 종이 배경 4.41:1)이 기준에 조금 못 미쳐 `#596273`으로 어둡게 바꿨습니다.

## 반응형

| 너비 | 동작 |
| --- | --- |
| 880px 이상 | 히어로 2단(글 왼쪽, 일러스트 오른쪽), 다음 단계 타일 2열 |
| 640~879px | 히어로 세로 배치, 다음 단계 타일 2열, 내비게이션 버튼 3등분 |
| 640px 미만 | 다음 단계 타일 1열, 내비게이션 버튼 3등분 |
| 360px 미만 | 화면 제목 40px |

- 320·390·768·1440px에서 가로 넘침이 없음을 확인했습니다. 문서 너비뿐 아니라 `main` 안쪽 요소(장식 카드의 2도 회전 모서리 포함)도 부모 밖으로 넘치지 않습니다.
- 내비게이션 버튼 높이는 44px, 404 버튼은 48px입니다.

## 건너뛰기 링크

웹에서는 모든 화면(404 포함)의 첫 포커스가 "본문으로 건너뛰기" 링크입니다(`apps/app/src/components/skip-link.web.tsx`, 안드로이드는 렌더링하지 않음).

- 평소에는 화면 밖(`top: -100px`)에 있다가 포커스(`:focus` 상태)를 받으면 `top: 12px`, `left: 16px`에 나타납니다. 크기는 44px 이상, 코발트 배경에 흰 글자(6.50:1), 포커스 링은 3px입니다.
- 실제 `<a href="#main-content" role="link">`라서 Enter를 누르면 `#main-content`(`role="main"`, `tabIndex=-1`)로 포커스와 화면이 이동합니다.
- Tab 순서는 **건너뛰기 → 내비게이션 버튼 → 본문**입니다.

## 화면 이동 포커스

- 첫 화면이 아니라 **내비게이션 버튼이나 404 버튼으로 화면을 바꿨을 때** 새 화면의 `h1`(`ScreenHeading` — 웹에서는 안쪽 태그 없이 제목 텍스트만 담은 실제 `<h1 id="screen-title-{screen}" tabIndex=-1>`)으로 포커스를 옮깁니다(`use-focus-title-on-navigate.web.ts`). 스크롤은 유지(`preventScroll`)하고, 제목에 포커스가 가도 시각적 외곽선은 그리지 않습니다.
- 확인: 로그인 → 캘린더, 캘린더 → 프로필, 404 → 로그인이 모두 새 `h1`에 포커스되고 문서 제목도 함께 바뀝니다. 제목에 포커스한 뒤 다음 Tab은 본문의 첫 버튼이나 링크로 갑니다.
- 안드로이드 앱에서는 이 훅이 아무 일도 하지 않습니다.

## 오류 화면

라우트에서 렌더링 오류가 나면 `app-error-boundary.tsx`가 404 화면과 같은 결의 한국어 오류 화면을 보여 줍니다.

- 배지 "문제가 생겼어요"(`accentInk` / `accentSoft`, 6.53:1), 제목 `h1` "화면을 불러오지 못했어요."(40px/50px, 800), 본문 16px/27px "잠시 후 다시 시도하거나 로그인 화면으로 돌아가 주세요."
- 버튼은 "다시 시도"(배경 `ink`, hover `primary`, pressed `primaryPressed`)와 "로그인 화면으로"(배경 `surface`, 테두리 `lineStrong`, hover `primarySoft`/`primary`)이며 최소 높이 48px입니다.
- 오류 원문(`error.message`, 스택)은 학생 화면에 표시하지 않습니다. 건너뛰기 링크와 `#main-content`도 그대로 둡니다.
- 오류 `h1`에는 `id="screen-title-error"`·`tabIndex=-1`을 주고, 화면 이동 뒤 오류가 나면 `useFocusTitleOnNavigate`로 새 제목에 포커스를 옮깁니다. 문서 제목도 "화면을 불러오지 못했어요 · KGU 캘린더"로 바뀝니다.
- 2026-12-18 임시 라우트로 클라이언트 렌더링 오류를 실제로 일으켜 확인했습니다. 오류 화면이 뜨고 오류 원문은 화면에 나오지 않았으며, axe-core 4.12.1 1440·390px 모두 위반 0·미완료 0(통과 31), 버튼 높이 48px, "다시 시도" 뒤 다시 오류 화면, "로그인 화면으로" 뒤 `/login`의 `h1`에 포커스가 갔습니다. 임시 라우트는 확인 뒤 삭제했습니다.

## 접근성 체크리스트

- [x] `banner` · `navigation` · `main` · `contentinfo` 랜드마크
- [x] 화면마다 `h1` 하나, 카드 제목 `h2`
- [x] 현재 화면 버튼에 `aria-current="page"`, 나머지는 이동 버튼. 내비게이션 버튼의 접근성 이름은 화면에 보이는 `단계 번호+이름`으로 시작합니다(예: `02캘린더 화면으로 이동`, WCAG 2.5.3)
- [x] 키보드 Enter·Space로 이동, `:focus-visible` 3px 코발트 링, Windows 강제 색상 모드(`forced-colors: active`)에서는 시스템 `Highlight` 색 포커스 링
- [x] hover·pressed 상태(배경·테두리 색 변화, 투명도로 글자 대비를 낮추지 않음), `prefers-reduced-motion`일 때 전환 최소화
- [x] 웹 첫 포커스로 "본문으로 건너뛰기" 링크 제공, Enter로 `#main-content`에 포커스 이동
- [x] 화면 이동 뒤 새 화면 `h1`으로 포커스 이동(로그인→캘린더, 캘린더→프로필, 404→로그인 확인)
- [x] 원문 링크는 새 탭으로 열고 `noopener noreferrer`를 붙입니다(`after-export-web.mts`가 `calendar.html`을 검사)
- [x] 장식 일러스트 `aria-hidden`
- [x] 모든 글자 크기 12px 이상(320~1440px 실측 최소 12px, `theme.test.mts`가 `src`의 모든 `fontSize` 검사)
- [x] axe-core 4.12.1 자동 감사 위반 0·미완료 0 (`/login`, `/calendar`, `/profile`, 404, 320·390·768·1440px / 일반 화면 통과 36~37, 404 통과 31)
- [x] Lighthouse 12.6.0(Chrome headless, 모바일 기본, `/login`·`/calendar`·`/profile`, CSP 적용 미리보기 서버): 성능 99·99·97(실행마다 97~99 변동), 세 화면 모두 접근성 100·권장사항 100·SEO 100, FCP/LCP 0.9~1.0s, CLS 0, TBT 131~192ms, 전송 283~284 KiB, `label-content-name-mismatch`·`bf-cache`·`uses-text-compression`·`color-contrast` 통과
- [x] 화면에 보이는 글자와 접근성 이름 일치(WCAG 2.5.3): 내비 `01로그인 화면으로 이동`
- [x] 정적 HTML마다 화면에 맞는 `<title>`·description·OG 값을 넣고, 건너뛰기 링크·`#main-content`·`h1` 1개와 안쪽 태그 없는 제목 텍스트·안전한 새 창 링크·`_headers`·웹 앱 매니페스트 표식을 `after-export-web.mts`가 확인함

## 브랜드 자산

- `apps/app/assets/brand/icon.svg` — 1024px 앱 아이콘 원본
- `apps/app/assets/brand/favicon.svg` — 둥근 모서리 파비콘 원본
- `apps/app/assets/images/icon.png`, `favicon.png` — 위 SVG에서 만든 PNG
- `apps/app/public/manifest.webmanifest`, `icon-192.png`, `icon-512.png` — 웹 앱 매니페스트와 설치 아이콘(같은 `icon.svg`에서 생성)
- `apps/app/public/brand/zip-icon-180.png` — 아이폰 홈 화면 아이콘(같은 `icon.svg`에서 생성)
- 아이콘은 대학생zip 심볼(학사모 + 지퍼 폴더)입니다. 파비콘은 작은 크기에서 읽히도록 지퍼 이빨을 뺀 모양입니다.
