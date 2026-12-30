import { NavLink } from "@/components/site/nav-link";
import { infoHref } from "@/lib/campus";
import { nextStanding, staleInfo } from "@/lib/profile-rules";
import { termName } from "@/lib/school-term";
import { screenText } from "@/lib/sentences";
import { useManager } from "@/state/manager-store";

type Notice = {
  readonly key: "grades" | "standing";
  readonly text: string;
  readonly href: string;
  readonly actions: readonly { readonly label: string; readonly run: () => void }[];
};

/** 학기가 바뀌어 다시 봐야 할 내 정보. 옛 평점과 학년으로 조용히 판정하지 않게 물어본다 */
function useStaleNotices(nowMs: number | null): readonly Notice[] {
  const { ready, state, setProfile } = useManager();
  if (!ready || nowMs === null) return [];
  const { profile } = state;
  const { grades, standing } = staleInfo(profile, nowMs);
  const next = standing ? nextStanding(profile) : null;
  return [
    ...(standing
      ? [
          {
            key: "standing" as const,
            text: `${termName(standing)}가 됐어요. 학년과 학기 수가 지난 학기 것이에요.`,
            href: infoHref({ tab: "academic", field: "year" }),
            actions: [
              ...(next
                ? [{ label: `${next.year}학년 ${next.semesters}학기로 바꾸기`, run: () => setProfile({ ...next, standingTerm: standing }) }]
                : []),
              { label: "그대로예요", run: () => setProfile({ standingTerm: standing }) },
            ],
          },
        ]
      : []),
    ...(grades
      ? [
          {
            key: "grades" as const,
            text: `${termName(grades)} 성적이 나왔어요. 넣어 둔 평점과 이수학점이 그 학기 것인가요?`,
            href: infoHref({ tab: "grades", field: "gpa" }),
            actions: [{ label: "네, 맞아요", run: () => setProfile({ gradesTerm: grades }) }],
          },
        ]
      : []),
  ];
}

/** zip: 내 대학생활의 알림 모양 · site: 장학금 찾기와 내 정보의 알림 모양 */
export function StaleInfoNotice({ nowMs, look }: { readonly nowMs: number | null; readonly look: "zip" | "site" }) {
  const notices = useStaleNotices(nowMs);
  if (notices.length === 0) return null;
  const button = look === "zip" ? undefined : "btn sm";
  return (
    <>
      {notices.map((notice) => (
        <div key={notice.key} className={look === "zip" ? "z-alert" : "warnbar"} role="status">
          <div className={look === "zip" ? undefined : "row"}>
            <span>{screenText(notice.text)}</span>
            {notice.actions.map((action) => (
              <button key={action.label} type="button" className={button} onClick={action.run}>
                {screenText(action.label)}
              </button>
            ))}
            <NavLink href={notice.href} className={button}>
              {notice.key === "grades" ? "성적 고치기" : "직접 고치기"}
            </NavLink>
          </div>
        </div>
      ))}
    </>
  );
}
