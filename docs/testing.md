# 테스트 · 검증 추적표

`AGENTS.md`의 규칙과 데이터 요구사항을 어디서 검사하는지 정리합니다. 명령은 모두 루트에서 실행합니다.

## 빠른 실행

```powershell
pnpm check         # strict typecheck + 단위 테스트 + PGlite DB 검사
pnpm export:web    # 정적 웹 내보내기 + HTML·헤더·CSP·매니페스트 검사
pnpm test:screens  # 크롬으로 화면을 눌러 저장·합치기·두 기기·끊김을 검사(가짜 계정 서버, 30초쯤)
```

## 규칙별 추적표

| 규칙 | 구현 | 자동 검사 |
| --- | --- | --- |
| 전부 TypeScript, `any` 금지, strict | `tsconfig.base.json`, `apps/app/tsconfig.scripts.json`, `supabase/tsconfig.json` | `pnpm typecheck`·`pnpm check`의 strict 검사, `repo-hygiene.test.mts`의 `any`·`console` 부재 검사 |
| 원문 링크 필수 (`source_url`) | 마이그레이션 `NOT NULL` + `check` 제약, zod `httpUrlSchema` | `check-migration.mts`의 source_url 누락·잘못된 URL 거부 검사, `schemas.test.ts` |
| AI 결과는 초안, `verified`만 학생에게 | `schedules.status` 기본값 `draft`, RLS 정책, `admins`/`is_admin()` | `check-migration.mts`의 anon·학생·관리자 가시성 검사, `schemas.test.ts` |
| 변경 감지 (`notices.content_hash`) | `notices_reset_schedules_on_hash_change` 트리거 | `check-migration.mts`의 해시 변경 시 `draft` 전환·`verified_by`/`verified_at` 초기화 검사 |
| 한국 시간 기준 | `APP_TIME_ZONE = "Asia/Seoul"`, `timestamptz`, cron `0 22 * * *` | `index.test.ts`의 cron 설정 검사, `schemas.test.ts`의 오프셋 있는 시각 검사 |
| 성적표 원본·과목 목록 비저장 | `graduation_checks.result`만 허용 | `check-migration.mts`의 민감정보 컬럼 부재·컬럼 화이트리스트 검사 |
| 시간표 캡처: 그림·교수 이름 비저장, 요일·시간은 잰 값 | `timetable-vision.ts`, `packages/shared/src/timetable.ts`, `workers/api/src/timetable-ai.ts` | `timetable-vision.test.mts`·`timetable-plan.test.mts`·`timetable.test.ts`(공유·API). 진짜 AI로 잰 정확도는 `docs/timetable.md` |
| 학생 정보를 잃거나 섞지 않음 | `account-sync.ts`, `state-rebase.ts`, `pending-copy.ts`, `manager-store.tsx` | `account-sync.test.mts`(두 기기·끊김·늦은 답), `apps/app/e2e/saving.e2e.mts`(실제 화면) |
| 맞물린 칸은 양쪽이 같이 바뀜 | `profile-rules.ts`, `received-state.ts` | `profile-rules.test.mts`, `received-state.test.mts`, `manager-engine.test.mts`의 짝 검사 |
| 개인정보 보관 기간 | `workers/api/src/retention.ts` | `operations.test.ts` |
| 비밀값 커밋 금지, `.env.example` 키 이름만 | `.gitignore`, `.env.example` | `repo-hygiene.test.mts`의 키 빈 값·`EXPO_PUBLIC_*` 시크릿 이름 차단·비밀값 파일 부재 검사, `pnpm audit` |
| `any` 없는 공유 타입·zod 스키마 | `packages/shared/src/*` | `schemas.test.ts` 20개, `check-migration.mts`의 DB 행·컬럼 집합 계약 검사 |
| 정적 웹 보안 헤더·CSP | `apps/app/public/_headers`, `after-export-web.mts` | `after-export-web.test.mts`, `serve-web.test.mts`, `pnpm export:web` |
| 태블릿·접는 폰·화면 나누기 | `apps/mobile/src/lib/size.ts`, `screen.tsx` | `size.test.mts`, `apps/mobile/e2e/tablet.e2e.mts`(진짜 태블릿은 손으로) |
| 접근성·반응형 | `docs/design.md`, `apps/app/src/components/*` | `theme.test.mts`, `content.test.mts`, `pnpm export:web`의 정적 표식 검사, axe·Lighthouse(수동 확인 기록은 README) |
| iOS 없음 | `app.json`의 `platforms: ["web"]` | `repo-hygiene.test.mts`의 플랫폼·`ios` 부재 검사 |
| 자동 신청·포털 로그인 없음 | 일정마다 공식 원문 링크만 제공 | `live-data.test.mts`(원문 주소 없는 일정은 버림), `docs/sources.md` 확인 기록 |

## 의도적으로 자동화하지 않은 것

- 실제 Supabase 프로젝트에 마이그레이션 적용·`database.types.ts` 생성(Docker·프로젝트 필요)
- 실제 도메인 배포 후 Lighthouse·헤더 확인(도메인·호스팅 계정 필요)
- 외부 공식 사이트의 실시간 변경(수집하지 않고 `docs/sources.md` 스냅샷으로 관리)

이 항목들은 `README.md`와 `docs/deploy.md`에 `TODO(확인 필요)`로 남겨 두었습니다.
