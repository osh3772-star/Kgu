import type { IconName } from "~/components/ui";

/** 아래 탭. 앞의 셋은 매일 여는 화면이라 앱 화면으로 그렸다 */
export const TABS = [
  { name: "index", label: "할 일", sf: "checkmark.circle.fill", md: "check_circle" },
  { name: "scholarships", label: "장학금", sf: "wonsign.circle.fill", md: "payments" },
  { name: "calendar", label: "캘린더", sf: "calendar", md: "calendar_month" },
  { name: "files", label: "서류함", sf: "doc.text.fill", md: "folder_open" },
  { name: "me", label: "나", sf: "person.crop.circle.fill", md: "account_circle" },
] as const satisfies readonly { readonly name: string; readonly label: string; readonly sf: IconName["ios"]; readonly md: IconName["android"] }[];
