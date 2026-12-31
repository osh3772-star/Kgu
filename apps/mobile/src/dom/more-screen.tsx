import { PublicScholarshipsCard } from "@/components/public-scholarships-card";
import { EntryDialog, entryToDraft, type EntryDraft } from "@/components/site/entry-dialog";
import { YouthPoliciesSection } from "@/components/site/youth-policies-section";
import { publicToEntryDraft, youthPolicyToEntryDraft } from "@/lib/calendar-mine";
import { activeEntries, findLinkedEntry } from "@/lib/manager-engine";
import { useManager } from "@/state/manager-store";
import { useMemo, useState } from "react";

/** 앱의 장학금 목록에 없는 것: 재단·기업 장학금(공공데이터)과 우리 지역 청년정책. 캘린더에 넣으면 앱 달력에 나온다 */
export function MoreScreen() {
  const { ready, state, catalog } = useManager();
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const refs = useMemo(() => new Set(activeEntries(state.entries).flatMap(({ ref }) => (ref ? [ref] : []))), [state.entries]);
  const edit = (next: EntryDraft): void => {
    const existing = findLinkedEntry(state.entries, next.ref, catalog);
    setDraft(existing ? entryToDraft(existing) : next);
  };
  return (
    <div className="app-more">
      <PublicScholarshipsCard compact existingRefs={refs} onAddToCalendar={(item) => edit(publicToEntryDraft(item))} />
      <YouthPoliciesSection ready={ready} profile={state.profile} existingRefs={refs} onAddToCalendar={(policy, today) => edit(youthPolicyToEntryDraft(policy, today))} />
      <EntryDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}
