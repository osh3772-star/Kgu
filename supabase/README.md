# Supabase

## 마이그레이션

- `migrations/20261217000000_init.sql` — 테이블 10개(`admins` 포함), 열거형, 인덱스, 트리거, RLS, 최소 권한 grant
- `migrations/20261218000000_income_band_zero.sql` — 소득분위 0구간(기초·차상위) 허용
- `migrations/20261219000000_documents_review_rules.sql` — 서류 보관함(`documents` + 비공개 버킷 `documents`), AI 추출 검토(`notice_extractions`, `approve_extraction`·`reject_extraction`), 판정 규칙 버전(`fit_rule_sets`, `activate_fit_rule_set`). 설명은 `docs/security-review-rules.md`
- `tests/check-migration.mts` — Docker 없이 PGlite 인메모리 PostgreSQL에서 마이그레이션·RLS·제약·트리거·enum·함수 권한·security definer 검사, 공유 zod 스키마가 실제 DB 행을 통과하고 컬럼 집합이 정확히 같은지 검사

### 검사

```powershell
pnpm test:db   # supabase/migrations/*.sql 적용 후 전체 검사
```

### 적용

```powershell
# 로컬 (Docker 필요). config.jsonc가 없으면 최초 1회 init 후 project_id를 영문으로 바꾼다.
pnpm exec supabase init --yes
pnpm exec supabase start
pnpm exec supabase db reset

# 원격 (연결 후)
pnpm exec supabase link --project-ref "<project-ref>"
pnpm exec supabase db push
```

`pnpm exec supabase init --yes`는 `supabase/config.jsonc`를 만듭니다(한글 경로에서는 `project_id`를 영문으로 바꿔 주세요). `.temp/`는 `.gitignore`에 포함됩니다. CLI는 루트 devDependency입니다.

## 접근 권한 한눈에

| 테이블 | anon | 로그인 학생 | 관리자(`admins`에 있는 authenticated) | `service_role` |
| --- | --- | --- | --- | --- |
| `admins` | 없음 | 본인 행만 SELECT | SELECT 전체 | 전체 |
| `sources` | 없음 | 없음 | SELECT·INSERT·UPDATE·DELETE | 전체 |
| `notices` | 없음 | 없음 | SELECT·INSERT·UPDATE·DELETE | 전체 |
| `scholarship_rules` | SELECT 전체 | SELECT 전체 | SELECT + INSERT·UPDATE·DELETE | 전체 |
| `schedules` | SELECT `verified`만 | SELECT `verified`만 | SELECT 전체 + INSERT·UPDATE·DELETE | 전체 |
| `profiles` | 없음 | 본인 행만 전체 | 본인 행만 전체(관리자 예외 없음) | 전체 |
| `interests` | 없음 | 본인 행만 전체 | 본인 행만 전체(관리자 예외 없음) | 전체 |
| `notifications` | 없음 | 본인 행만 SELECT | 본인 행만 SELECT(관리자 예외 없음) | 전체 |
| `graduation_requirements` | SELECT 전체 | SELECT 전체 | SELECT + INSERT·UPDATE·DELETE | 전체 |
| `graduation_checks` | 없음 | 본인 행만 SELECT·DELETE | 본인 행만 SELECT·DELETE(관리자 예외 없음) | 전체 |
| `documents` | 없음 | 본인 행만 전체 | 본인 행만 전체(관리자 예외 없음) | 전체 |
| `storage.objects` (버킷 `documents`) | 없음 | 본인 폴더(`<user_id>/`)만 전체 | 본인 폴더만(관리자 예외 없음) | 전체 |
| `notice_extractions` | 없음 | 없음 | SELECT·INSERT(검토 대기로만)·DELETE, 승인·반려는 함수로만 | 전체 |
| `fit_rule_sets` | SELECT 활성 버전만 | SELECT 활성 버전만 | SELECT 전체 + INSERT(꺼진 상태로) + 활성화, 내용 수정·삭제 불가 | 전체 |

- `service_role`은 RLS를 우회하는 서버 전용 역할입니다. `notifications`·`graduation_checks` INSERT/UPDATE와 `admins` 쓰기는 `service_role`만 합니다.
- `admins` 본인 행 SELECT는 관리자 여부를 확인하기 위한 최소 권한입니다. 비관리자는 자기 행이 없으므로 아무 행도 보지 못합니다.
- 모든 테이블에 `authenticated`·`anon`의 기본 grant를 회수하고 필요한 권한만 다시 부여했습니다.

## 설계 메모

- 학생에게 보이는 `scholarship_rules`, `schedules`, `graduation_requirements`는 `source_url`이 `NOT NULL`입니다.
- `schedules.status` 기본값은 `draft`입니다. 학생(anon·authenticated 비관리자)은 RLS로 `verified`만 봅니다.
- `notices.content_hash`가 바뀌면 트리거가 연결된 `schedules`를 `draft`로 되돌리고 `verified_by`·`verified_at`을 비웁니다.
- `admins` 판별은 RLS 재귀를 피하려고 `security definer` 함수 `public.is_admin()`으로 분리했습니다.
- `service_role`만 쓰는 테이블(`admins`, `notifications`, `graduation_checks`의 INSERT/UPDATE 등)에는 authenticated용 쓰기 정책을 만들지 않았습니다.
- `graduation_checks`에는 영역별 결과 요약(`result`)만 저장합니다. 성적표 원본·과목 목록 컬럼은 없습니다.
- 시각은 모두 `timestamptz`입니다. 해석·표시는 `Asia/Seoul` 기준입니다.
- 로컬 검증은 `pnpm test:db`(PGlite)로 144개 검사를 통과했고, `supabase/tsconfig.json`으로 검사 스크립트 자체도 strict 타입 검사를 통과했지만, 실제 Supabase 적용은 아직 확인하지 못했습니다.
