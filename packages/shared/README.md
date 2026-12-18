# @kgu/shared

앱과 Workers가 함께 쓰는 타입·스키마 자리입니다.

## 파일

- `src/enums.ts` — SQL enum `source_kind`, `schedule_kind`, `schedule_status`와 1:1인 zod enum
- `src/schemas.ts` — 마이그레이션 테이블과 같은 모양의 최소 zod 스키마. SQL 제약(공백 금지, URL, `source_url`, `list_url`, 범위, 관심 대상 하나 등)과 같은 규칙을 반영합니다. 기능 구현 때 입력 스키마와 추출 결과 파싱 스키마를 더합니다
- `src/schemas.test.ts` — Node 내장 테스트 러너(`node --test`)로 스키마 검증. 루트에서 `pnpm test`
- `src/constants.ts` — `APP_TIME_ZONE`(`Asia/Seoul`), `DEFAULT_SCHOOL`(`경기대학교`)
- `src/index.ts` — 공개 export

상대 import는 Node의 TypeScript 실행(`node --test`)과 맞추려고 `.ts` 확장자를 붙입니다(`tsconfig.base.json`의 `allowImportingTsExtensions`).

## DB 타입 생성

DB 행 타입은 손으로 쓰지 않고 Supabase CLI로 생성합니다.

```powershell
# 로컬 Supabase가 떠 있을 때 (Docker 필요)
pnpm --filter @kgu/shared gen:types

# 원격 프로젝트와 연결한 뒤
pnpm --filter @kgu/shared gen:types:remote
```

둘 다 `src/database.types.ts`를 만듭니다. 생성 파일은 직접 고치지 않습니다.
CLI는 루트 devDependency이며(스크립트에서 자동으로 찾음), `--schema public`만 포함하고 Supabase CLI 3.x 문법(기본 로컬, `--remote`면 연결 프로젝트)을 따릅니다. 로컬 생성은 Docker와 `supabase start`가 필요합니다.
