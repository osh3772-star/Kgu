import { SCHOLARSHIP_CATALOG } from "@/content/scholarship-catalog.ts";
import { buildDates, buildTodos, type CampusDate, type Todo, type TodoGroup } from "@/lib/campus.ts";
import { parseLiveSchedules } from "@/lib/live-data.ts";
import { analyze, mergeCatalogWithSchedules, withoutReceived, type Evaluation, type ManagerState, type Scholarship } from "@/lib/manager-engine.ts";

export type Overview = {
  readonly nowMs: number;
  readonly state: ManagerState;
  /** 첫 질문에 답했거나 웹에서 정보를 넣어 두었는지. 그 전에는 남의 할 일을 세어 보여 주지 않는다 */
  readonly started: boolean;
  readonly catalog: readonly Scholarship[];
  readonly evaluations: readonly Evaluation[];
  readonly todos: Readonly<Record<TodoGroup, readonly Todo[]>>;
  readonly dates: readonly CampusDate[];
};

/** 웹과 똑같은 계산으로 앱 화면에 보일 것을 뽑는다. 모두 휴대폰 안에서 하므로 인터넷이 없어도 된다 */
export function buildOverview(state: ManagerState, notices: unknown, nowMs: number): Overview {
  const { profile } = state;
  const schedules = parseLiveSchedules(notices) ?? [];
  const catalog = [...mergeCatalogWithSchedules(SCHOLARSHIP_CATALOG, schedules), ...state.custom];
  const evaluations = analyze(withoutReceived(catalog, state.received, nowMs), profile, nowMs);
  const nameOf = (sid: string): string | null => catalog.find((item) => item.id === sid)?.name ?? null;
  return {
    nowMs,
    state,
    started: profile.plan.answered || profile.major !== "",
    catalog,
    evaluations,
    todos: buildTodos({ profile, schedules, evaluations, prepared: state.prepared, nameOf, nowMs }),
    dates: buildDates(schedules, profile, evaluations, nowMs),
  };
}
