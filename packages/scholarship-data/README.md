# @kgu/scholarship-data

공식 공지와 첨부 PDF를 사람이 옮긴 장학금 기준 데이터입니다. 앱과 Workers가 함께 읽고, `supabase/seed.sql`의 원본이 됩니다.

## 들어 있는 것 (2026-12-18 확인)

| 파일 | 내용 | 출처 |
| --- | --- | --- |
| `src/mirae-jobkki-certificates.ts` | 미래잡끼 유형Ⅰ 자격증 등급표(등급별 A 30만·B 20만·C 10만 원) | 인재개발처 공지 38402 붙임1 |
| `src/mirae-jobkki-language.ts` | 미래잡끼 유형Ⅰ 어학 등급표 8쪽(학번별, A 60만·B 40만·C 20만 원) | 인재개발처 공지 38402 붙임2 |
| `src/kgu-plus.ts` | 자격증·공모전 KGU+ 포인트, 미래잡끼 유형Ⅱ 등급 | 인재개발처 공지 38382, 전공설계융합지원센터 공지 |
| `src/national.ts` | 국가장학금 I유형 구간별 금액(**확인 필요**) | 한국장학재단 안내 페이지 |

모든 묶음에 출처 주소, 공지 작성 시각, 첨부 파일 이름, 확인한 날, 읽은 방법이 붙어 있습니다.

## 옮긴 규칙

- PDF 글자를 그대로 옮겼습니다. 오타로 보여도 고치지 않고 `needs_check: true`와 이유를 남겼습니다(승강기가사, JNCIA-JONOS, 국내안내여행사, 샵마스터 3급, ~2017학번 표의 OPIC "M2", JLPT 두 줄 칸).
- 표의 `/`(해당 등급 없음)와 그 쪽에 없는 열은 `null`입니다.
- 2026학번 어학 표는 첨부에 없습니다. `findLanguageTable(2026)`은 `undefined`를 돌려줍니다.
- 교내 비교과 프로그램별 KGU+ 포인트를 한데 모은 공식 표는 찾지 못했습니다.

## 시드

```powershell
pnpm --filter @kgu/scholarship-data gen:seed   # supabase/seed.sql 다시 만들기
pnpm --filter @kgu/scholarship-data test       # 스키마·시드 동기화·PGlite 적용 검사
```

`seed.sql`은 `supabase db reset` 때 마이그레이션 다음에 실행됩니다. 원격 DB에는 자동으로 들어가지 않습니다. 행 id가 고정이라 여러 번 실행해도 행이 늘지 않습니다. 모든 행은 관리자 검수 전이라 `verified_at`이 비어 있습니다.
