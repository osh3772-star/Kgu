import type { DemoNoticeAi } from "./demo-notice.ts";

/** 가상 공지로 받은 실제 AI 글을 저장하는 자리. 아직 받지 않았으면 null이고, 화면은 규칙으로 쓴 글을 보여 준다. */
export const DEMO_NOTICE_AI: DemoNoticeAi | null = null;
