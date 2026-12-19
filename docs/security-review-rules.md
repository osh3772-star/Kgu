# 서류 보관함 보안 · AI 검토 단계 · 판정 규칙 버전

2026-12-19. 제품은 웹만 만든다(모바일 앱은 뺌). 마이그레이션은 `supabase/migrations/20261219000000_documents_review_rules.sql`.

## 1. 서류 보관함: 본인만 보기 (RLS)

- 학생은 구글로 로그인하면 자기 서류만 보고, 올리고, 지운다. 다른 학생도 관리자도 못 본다.
- 목록은 `public.documents` 표(카테고리, 제목, 파일 경로, 메모)에, 파일은 비공개 Storage 버킷 `documents`에 둔다.
- 파일 경로는 반드시 `<내 user_id>/파일이름`이다. 표의 제약과 Storage 정책이 둘 다 막는다.
- 공개 링크나 잠깐 열리는 링크(signed URL)는 만들지 않는다. 웹은 로그인 세션으로 직접 내려받는다.

```ts
// 웹에서 (supabase-js, 로그인한 세션)
const path = `${user.id}/${crypto.randomUUID()}.pdf`;
await supabase.storage.from("documents").upload(path, file);
await supabase.from("documents").insert({ category: "certificate", title: "정보처리기사", storage_path: path });
const { data: blob } = await supabase.storage.from("documents").download(path); // 본인 파일만 성공
```

- 버킷은 PDF·PNG·JPEG만, 파일당 10MB까지 받는다.
- 대회 데모에는 가상의 서류만 넣는다.

## 2. AI 결과 검토 단계

- AI가 공지에서 뽑은 조건은 `public.notice_extractions`에 `pending_review`(검토 대기)로만 들어간다. 원문 링크(`source_url`)는 필수다.
- 학생은 이 표를 아예 못 읽는다.
- 관리자가 `approve_extraction(id, 고칠값)`을 부르면 원문 링크가 붙은 `verified` 일정이 생기고, 그때부터 학생에게 보인다. 고칠 값은 `{"title": "...", "startsAt": "...", "endsAt": "...", "target": {...}}` 중 필요한 것만 넣는다.
- 반려는 `reject_extraction(id, 사유)`. 사유가 없으면 막힌다.
- 상태는 함수로만 바뀐다. 관리자도 표를 직접 고쳐서 승인할 수 없다.
- 지금 Workers API(`/api/extract`, `/api/admin/drafts/:id/approve|reject`)는 아직 메모리 저장소를 쓴다. 같은 규칙(검토 대기 → 승인/반려, 반려 사유 필수, 이미 검토한 건 다시 못 함)을 따른다. Supabase에 연결하는 건 다음 단계다.

```ts
// 관리자 웹 (관리자 계정으로 구글 로그인)
await supabase.rpc("approve_extraction", { p_extraction_id: id, p_edits: { title: "고친 제목" } });
await supabase.rpc("reject_extraction", { p_extraction_id: id, p_note: "날짜가 원문과 달라요" });
```

## 3. 판정 규칙을 데이터로 (상·중·하)

- 장학금마다 판정 규칙을 `public.fit_rule_sets.rules`에 JSON으로 넣고, 버전 번호가 자동으로 붙는다.
- 만든 버전의 내용은 고칠 수 없다. 바꾸려면 새 버전을 넣고 `activate_fit_rule_set(id)`로 켠다. 장학금마다 켜진 버전은 하나뿐이다.
- 학생과 비로그인 방문자는 켜진 버전만 읽는다. 지난 버전은 지우지 않고 근거로 남긴다.
- 판정은 `packages/shared`의 `judgeFit()`(또는 DB 행을 그대로 넣는 `judgeFitFromRow()`)이 한다. 같은 규칙과 같은 입력이면 항상 같은 결과다.

```json
{
  "required": [
    { "type": "gpa_min", "value": 3.5 },
    { "type": "income_band_max", "value": 8 }
  ],
  "preferred": [
    { "type": "volunteer_hours_min", "value": 20, "label": "봉사" },
    { "type": "certificate_count_min", "value": 1 },
    { "type": "has_document", "category": "self_intro" }
  ],
  "levels": { "high": 2, "mid": 1 }
}
```

판정 순서:

1. 필수 조건(`required`)을 본다. 넣은 값이 하나라도 안 맞으면 "대상 아님"으로 뺀다. 아직 안 넣은 값은 빼지 않고 "확인 필요"로 둔다.
2. 우대 조건(`preferred`)을 몇 개 채웠는지 센다. `levels.high`개 이상이면 상, `levels.mid`개 이상이면 중, 그보다 적으면 하.
3. 결과에 채운 조건(`met`), 부족한 점(`shortfalls`, 예: "학점 0.20 모자람"), 확인 필요(`unknown`), 한 줄 요약, 쓴 규칙 버전이 같이 나온다.

조건 종류: `gpa_min`, `income_band_max`, `grade_in`, `semester_min`, `semester_max`, `parttime_job`, `volunteer_hours_min`, `kgu_plus_points_min`, `certificate_count_min`, `has_document`(서류 보관함에 그 카테고리 서류가 있는지).

위 예시는 가상의 규칙이다. 실제 장학금 규칙은 공고를 보고 관리자가 넣는다.

## 사장님이 할 일 (Supabase 대시보드)

1. 마이그레이션 적용: `pnpm exec supabase link --project-ref <project-ref>` 후 `pnpm exec supabase db push`.
2. Storage에 `documents` 버킷이 비공개(Public 꺼짐)로 생겼는지 확인한다.
3. Authentication > Providers에서 Google이 켜져 있는지 확인한다(이미 정한 로그인 방식).
4. 관리자 계정 등록: 관리자로 쓸 구글 계정으로 한 번 로그인한 뒤, SQL Editor에서
   `insert into public.admins (user_id) values ('<Authentication > Users에 보이는 그 계정 id>');`
5. 새로 넣을 키는 없다. 웹에는 anon 키만 들어가고, 서비스 키는 Workers 비밀 값에만 둔다.
