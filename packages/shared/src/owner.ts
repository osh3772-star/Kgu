import { z } from "zod";

import { adminRoleSchema, scheduleStatusSchema, sourceKindSchema } from "./enums.ts";

/**
 * 개발자 화면(/dev)이 부르는 /api/owner/* 응답의 모양. Workers가 만들고 앱이 다시 검사한다.
 * 문의를 누가 보냈는지(user_id)와 AI를 누가 썼는지(bucket_key)는 서버 밖으로 내보내지 않는다.
 */

// ── 관리 현황 ────────────────────────────────────────────────────────────────

export const adminSummarySchema = z.object({
  userId: z.string(),
  role: adminRoleSchema,
  label: z.string().nullable(),
  createdAt: z.string().nullable(),
});
export type AdminSummary = z.infer<typeof adminSummarySchema>;

export const crawlSourceSummarySchema = z.object({
  id: z.string(),
  school: z.string(),
  name: z.string(),
  listUrl: z.string().nullable(),
  kind: sourceKindSchema,
  crawlEnabled: z.boolean(),
  lastCheckedAt: z.string().nullable(),
});
export type CrawlSourceSummary = z.infer<typeof crawlSourceSummarySchema>;

export const auditEntrySchema = z.object({
  id: z.string(),
  title: z.string(),
  status: scheduleStatusSchema,
  updatedAt: z.string().nullable(),
  verifiedAt: z.string().nullable(),
  verifiedBy: z.string().nullable(),
  updatedBy: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

/** Workers 시크릿 이름. 값은 절대 내보내지 않고, 들어 있는 것의 이름만 알려 준다. */
export const SERVER_KEYS = [
  "AI_API_KEY",
  "DECISION_API_KEY",
  "TIMETABLE_AI_API_KEY",
  "DATA_GO_KR_KEY",
  "YOUTH_POLICY_API_KEY",
  "RESEND_API_KEY",
  "VAPID_PRIVATE_KEY",
  "GA4_SERVICE_ACCOUNT_KEY",
  "FIRECRAWL_API_KEY",
  "SARAMIN_API_KEY",
] as const;
export type ServerKey = (typeof SERVER_KEYS)[number];

export const aiUsageSchema = z.object({
  /** 하루 전체 한도 */
  limit: z.number(),
  /** 오늘(한국 시간) 전체 호출 수 */
  today: z.number(),
  explain: z.number(),
  jobs: z.number(),
  timetable: z.number(),
  /** 장학팀 안내 글. 이 칸이 없던 서버의 답도 읽는다 */
  notice: z.number().default(0),
  /** AI가 실패해서 학생에게 횟수를 돌려준 수. 전체 호출 수에는 들어 있다 */
  refunded: z.number(),
  /** 오늘부터 거꾸로 7일. 부르지 않은 날은 0 */
  days: z.array(z.object({ date: z.string(), count: z.number() })),
  /** 기룡이 챗봇이 AI에 물어본 수. 위의 전체 한도와 따로 센다. 이 칸이 없던 서버의 답도 읽는다 */
  chat: z.object({ today: z.number(), limit: z.number() }).optional(),
});
export type AiUsage = z.infer<typeof aiUsageSchema>;

export const ownerOverviewSchema = z.object({
  counts: z.object({
    draft: z.number(),
    verified: z.number(),
    hidden: z.number(),
    expiredVerified: z.number(),
    pendingReports: z.number(),
  }),
  admins: z.array(adminSummarySchema),
  sources: z.array(crawlSourceSummarySchema),
  recentAudit: z.array(auditEntrySchema),
  /** 아래 셋은 읽지 못하면 null. 하나가 막혀도 나머지 현황은 보여 준다 */
  newInquiries: z.number().nullable(),
  /** 처리하지 않은 챗봇의 "틀렸어요". 이 칸이 없던 서버의 답도 읽는다 */
  newChatFlags: z.number().nullable().optional(),
  jobs: z.object({ draft: z.number(), verified: z.number() }).nullable(),
  aiUsage: aiUsageSchema.nullable(),
  configuredKeys: z.array(z.string()),
});
export type OwnerOverview = z.infer<typeof ownerOverviewSchema>;

// ── 자동 수집 상태 ───────────────────────────────────────────────────────────

export const FEED_IDS = ["youth", "alio", "kosaf", "saramin", "notices"] as const;
export type FeedId = (typeof FEED_IDS)[number];

export const feedStatusSchema = z.object({
  id: z.enum(FEED_IDS),
  /**
   * ok: 정상 · late: 새로 받지 못해 지난 자료를 보여 주는 중 ·
   * failed: 보여 줄 자료가 없음 · off: 키나 출처가 없어 쓰지 않음
   */
  state: z.enum(["ok", "late", "failed", "off"]),
  /** 학생에게 보이는 건수(notices는 켜 둔 출처 수) */
  count: z.number(),
  /** 마지막으로 받은 시각. kosaf는 자료 기준일(YYYY-MM-DD) */
  updatedAt: z.string().nullable(),
});
export type FeedStatus = z.infer<typeof feedStatusSchema>;
export const feedStatusListSchema = z.object({ feeds: z.array(feedStatusSchema) });

export const crawlSummarySchema = z.object({
  checked: z.number(),
  draftsCreated: z.number(),
  skipped: z.number(),
  failed: z.number(),
});
export type CrawlSummary = z.infer<typeof crawlSummarySchema>;

/** 청년정책 다시 받기 응답 중 화면이 쓰는 칸. nextPage가 있으면 이어서 불러야 끝난다. */
export const youthSyncSchema = z.object({
  nextPage: z.number().nullable(),
  activeUpserted: z.number(),
  failedPages: z.array(z.number()),
});
export type YouthSync = z.infer<typeof youthSyncSchema>;

// ── 백업 ─────────────────────────────────────────────────────────────────────

export const backupInfoSchema = z.object({
  /** 백업을 시작한 시각 */
  at: z.string(),
  /** 표마다 몇 줄을 담았는지 */
  rows: z.record(z.string(), z.number()),
  /** 줄을 담은 자리. 같은 날 다시 백업하면 새 자리에 담는다(예전 것에는 없다) */
  run: z.string().optional(),
});
export const backupDaySchema = backupInfoSchema.extend({ day: z.iso.date() });
export type BackupDay = z.infer<typeof backupDaySchema>;
export const backupListSchema = z.object({ backups: z.array(backupDaySchema) });

/** 비우면 사라진 학생 정보만 되살리고, 적으면 그 학생 한 명을 그날로 되돌린다 */
export const restoreRequestSchema = z.object({ userId: z.uuid().nullable() }).strict();
export const restoreResultSchema = z.object({
  restored: z.number(),
  /** 이미 있거나 탈퇴해서 그대로 둔 수 */
  left: z.number(),
});
export type RestoreResult = z.infer<typeof restoreResultSchema>;

// ── 문의함 ───────────────────────────────────────────────────────────────────

export const inquiryStatusSchema = z.enum(["new", "answered", "closed"]);
export type InquiryStatus = z.infer<typeof inquiryStatusSchema>;
export const inquiryStatusPatchSchema = z.object({ status: inquiryStatusSchema }).strict();

export const inquirySchema = z.object({
  id: z.string(),
  message: z.string(),
  replyEmail: z.string().nullable(),
  /** 문의를 보낸 화면 주소 */
  page: z.string().nullable(),
  status: inquiryStatusSchema,
  /** 운영자 메일로 알림이 갔는지 */
  notified: z.boolean(),
  createdAt: z.string(),
});
export type Inquiry = z.infer<typeof inquirySchema>;

// ── 위 응답을 만들 때 읽는 DB 행 ─────────────────────────────────────────────

export const inquiryRowsSchema = z.array(
  z.object({
    id: z.string(),
    message: z.string(),
    reply_email: z.string().nullable(),
    page: z.string().nullable(),
    status: inquiryStatusSchema,
    notified: z.boolean(),
    created_at: z.string(),
  }),
);

export const aiUsageRowsSchema = z.array(
  z.object({ usage_date: z.string(), scope: z.string(), bucket_key: z.string(), count: z.number() }),
);

/** 백업에 담긴 학생 정보. 다른 열은 이름을 몰라도 그대로 들고 간다 */
export const studentRowsSchema = z.array(z.looseObject({ user_id: z.uuid() }));
export const authUserPageSchema = z.object({ users: z.array(z.object({ id: z.uuid() })) });

export const syncedAtRowsSchema = z.array(z.object({ synced_at: z.string() }));

export const sourceCheckRowsSchema = z.array(
  z.object({ last_checked_at: z.string().nullable(), created_at: z.string() }),
);
