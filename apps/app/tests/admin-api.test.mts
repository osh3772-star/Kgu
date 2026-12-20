import assert from "node:assert/strict";
import { test } from "node:test";

import { SCHOLARSHIP_CATALOG } from "../src/content/scholarship-catalog.ts";
import { isAdminAccess, lookupAdminRole } from "../src/lib/admin-access.ts";
import { kstIsoToParts, partsToKstIso } from "../src/lib/admin-api.ts";
import type { CalendarScheduleItem } from "../src/lib/calendar-engine.ts";
import { adminFailureMessage, adminRequest, parseScheduleRow } from "../src/lib/live-data.ts";
import { mergeCatalogWithSchedules } from "../src/lib/manager-engine.ts";

test("kstIsoToParts와 partsToKstIso는 한국 시간(KST)으로 왕복 변환한다", () => {
  assert.deepEqual(kstIsoToParts("2027-01-07T09:00:00Z"), { date: "2027-01-07", time: "18:00" });
  assert.deepEqual(kstIsoToParts("2026-12-22T09:00:00+09:00"), { date: "2026-12-22", time: "09:00" });
  assert.deepEqual(kstIsoToParts(null), { date: "", time: "" });
  assert.equal(partsToKstIso("2027-01-07", "18:00"), "2027-01-07T18:00:00+09:00");
  assert.equal(partsToKstIso("2027-01-07", "", "23:59"), "2027-01-07T23:59:00+09:00");
  assert.equal(partsToKstIso("", "18:00"), null);
  assert.equal(partsToKstIso("invalid", "18:00"), null);
});

test("mergeCatalogWithSchedules는 catalogKey가 같으면 중복 카드를 만들지 않고 최신 일정으로 합친다", () => {
  const newUuidSchedule: CalendarScheduleItem = {
    id: "99999999-9999-4999-8999-999999999999",
    kind: "scholarship",
    title: "2027-1 미래잡끼 장학금 유형Ⅰ",
    startsAt: "2027-05-01T09:00:00+09:00",
    endsAt: "2027-05-12T18:00:00+09:00",
    amount: "최대 60만 원",
    summary: "신규 학기 일정",
    evidenceQuote: "발췌",
    sourceUrl: "https://job.kyonggi.ac.kr/ko/intro/notice/view/99999",
    sourceLabel: "관리자 검수 완료",
    status: "verified",
    target: {},
    verifiedAt: "2027-04-20T09:00:00+09:00",
    catalogKey: "mj1",
  };
  const merged = mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, [newUuidSchedule]);
  assert.equal(merged.length, SCHOLARSHIP_CATALOG.length);
  const mj1 = merged.find((item) => item.id === "mj1");
  assert.ok(mj1);
  assert.equal(mj1.deadline, "2027-05-12");
  assert.equal(mj1.deadlineTime, "18:00");
  assert.equal(mj1.verifiedNotice, true);
  assert.equal(merged.some((item) => item.id === `sched_${newUuidSchedule.id}`), false);
});

test("adminRequest는 HTTP 400 invalid_request를 반려 사유로 오표시하지 않고 서버 문구를 돌려준다", async () => {
  const res = await adminRequest(
    "https://api.test",
    "tok",
    "/api/admin/schedules/x",
    "PATCH",
    async () =>
      new Response(
        JSON.stringify({ error: "invalid_request", message: "마감 시각 형식을 확인해 주세요." }),
        { status: 400, headers: { "content-type": "application/json" } },
      ),
    {},
  );
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.reason, "invalid_request");
    assert.equal(adminFailureMessage(res.reason, res.message), "마감 시각 형식을 확인해 주세요.");
  }
});

test("parseScheduleRow는 any 모드와 catalogKey/rejectReason/updatedBy를 파싱한다", () => {
  const row = parseScheduleRow(
    {
      id: "s1",
      kind: "scholarship",
      title: "테스트 일정",
      startsAt: null,
      endsAt: null,
      sourceUrl: "https://www.kosaf.go.kr/ko/notice.do",
      status: "hidden",
      catalogKey: "nat1",
      rejectReason: "날짜 오류",
      updatedBy: "11111111-1111-4111-8111-111111111111",
    },
    "any",
  );
  assert.ok(row);
  assert.equal(row.status, "hidden");
  assert.equal(row.catalogKey, "nat1");
  assert.equal(row.rejectReason, "날짜 오류");
  assert.equal(row.updatedBy, "11111111-1111-4111-8111-111111111111");
});

test("lookupAdminRole은 owner/staff/미등록 계정을 정확히 구분한다", async () => {
  assert.equal(isAdminAccess("owner"), true);
  assert.equal(isAdminAccess("staff"), true);
  assert.equal(isAdminAccess("denied"), false);

  const mockClient = (row: unknown) =>
    ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: row, error: null }),
          }),
        }),
      }),
    }) as never;

  assert.equal(await lookupAdminRole(mockClient({ user_id: "u1", role: "owner" }), "u1"), "owner");
  assert.equal(await lookupAdminRole(mockClient({ user_id: "u2", role: "staff" }), "u2"), "staff");
  assert.equal(await lookupAdminRole(mockClient(null), "u3"), null);
  assert.equal(await lookupAdminRole(mockClient({ user_id: "other", role: "owner" }), "u4"), null);
});
