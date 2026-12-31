import { CoursesPane, CreditsPane } from "@/components/zip/my-view";
import { ZipStyle } from "@/components/zip/parts";
import type { StudentPlan } from "@/lib/student-plan";
import { useManager } from "@/state/manager-store";
import { useEffect, useState } from "react";

const TABS = [
  { key: "credits", name: "남은 학점" },
  { key: "plan", name: "필수과목" },
] as const;

/** 웹의 내 대학생활에서 학점과 필수과목 두 칸만 뗐다. 할 일·장학금·마감일은 앱 화면이 따로 있다 */
export function MyScreen({ tab }: { readonly tab: string | undefined }) {
  const { state, setProfile } = useManager();
  const { profile } = state;
  const [open, setOpen] = useState(tab ?? "credits");
  useEffect(() => {
    if (tab) setOpen(tab);
  }, [tab]);
  const setPlan = (patch: Partial<StudentPlan>): void => setProfile((now) => ({ plan: { ...now.plan, ...patch } }));
  const props = { profile, setProfile, setPlan };
  return (
    <div className="zip z-mypage">
      <ZipStyle />
      <div className="app-my">
        <div className="app-seg" role="group" aria-label="볼 것">
          {TABS.map(({ key, name }) => (
            <button key={key} type="button" aria-pressed={open === key} onClick={() => setOpen(key)}>
              {name}
            </button>
          ))}
        </div>
        <main className="z-pane z-mypane">{open === "plan" ? <CoursesPane {...props} /> : <CreditsPane {...props} />}</main>
      </div>
    </div>
  );
}
