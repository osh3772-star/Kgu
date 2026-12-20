import { findKguDepartment, inferLangGroupForDepartment, type KguDepartment } from "@kgu/scholarship-data/departments";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from "react";

import { CertLangEditor } from "@/components/site/cert-lang-editor";
import { DepartmentPicker } from "@/components/site/department-picker";
import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink, Shape } from "@/components/site/nav-link";
import type { ShapeKind } from "@/content/screens";
import {
  CAMPUSES,
  completeness,
  FIELDS,
  FLAG_LABELS,
  GPA_SCALES,
  isReceivedActive,
  REGIONS,
  sectionMissing,
  STATUSES,
  type FlagKey,
  type InfoSection,
  type ManagerProfile,
  type Scholarship,
} from "@/lib/manager-engine";
import { useManager } from "@/state/manager-store";

type TextKey = {
  [K in keyof ManagerProfile]: ManagerProfile[K] extends string ? K : never;
}[keyof ManagerProfile];
type BoolKey = {
  [K in keyof ManagerProfile]: ManagerProfile[K] extends boolean ? K : never;
}[keyof ManagerProfile];

type TabKey = InfoSection | "received";

const TABS: readonly { readonly key: TabKey; readonly label: string; readonly shape: ShapeKind }[] = [
  { key: "academic", label: "학적", shape: "c" },
  { key: "grades", label: "성적·활동", shape: "t" },
  { key: "family", label: "가정·지역", shape: "s" },
  { key: "received", label: "받은 장학금", shape: "c" },
];

/** 입학년도 선택지(최근 연도부터) */
const ADMISSION_YEARS: readonly string[] = Array.from({ length: 19 }, (_, index) => String(2026 - index));

const FLAG_KEYS: readonly FlagKey[] = ["basic", "nearPoor", "disabled", "veteran", "singleParent", "sibling"];

function isTabKey(value: unknown): value is TabKey {
  return TABS.some((tab) => tab.key === value);
}

function Field({
  label,
  important,
  children,
  hint,
}: {
  readonly label: string;
  /** 추천 정확도에 중요한 항목(비워 둬도 저장된다) */
  readonly important?: boolean;
  readonly children: ReactNode;
  readonly hint?: ReactNode;
}) {
  return (
    <label className="field">
      <span>
        {label}
        {important ? (
          <span className="req" aria-hidden="true">
            {" "}
            *
          </span>
        ) : null}
      </span>
      {children}
      {hint ? <span className="small">{hint}</span> : null}
    </label>
  );
}

function ReceivedList({ catalog }: { readonly catalog: readonly Scholarship[] }) {
  const { state, setReceived } = useManager();
  const nowMs = Date.now();
  const groups = (["교내", "교외"] as const).map((kind) => ({
    kind,
    items: catalog.filter((item) => item.kind === kind),
  }));

  return (
    <>
      <p className="meta">
        이미 받고 있는 장학금을 고르면 장학금 추천과 한눈에 보기에서 빠져요. 언제든 다시 풀 수 있어요.
      </p>
      <p className="note" style={{ marginTop: 8, marginBottom: 12 }}>
        학기·연간 반복 장학금은 다음 주기에 자동으로 다시 추천돼요.
      </p>
      {groups.map((group) =>
        group.items.length > 0 ? (
          <fieldset key={group.kind} className="recv-group">
            <legend className="group-title">
              <Shape kind={group.kind === "교내" ? "c" : "t"} /> {group.kind} 장학금
            </legend>
            <div className="checks">
              {group.items.map((item) => (
                <label key={item.id} className="chk">
                  <input
                    type="checkbox"
                    checked={isReceivedActive(item, state.received, nowMs)}
                    onChange={(event) => setReceived(item.id, event.target.checked, item)}
                  />
                  <span>
                    {item.name}
                    <span className="small recv-org"> · {item.org}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null,
      )}
    </>
  );
}

export function InfoView() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const { state, catalog, setProfile, signedIn, notify, isDemoPreset, hasUserData, loadDemoStudent, clearDemoStudent } = useManager();
  const profile = state.profile;
  const percent = completeness(profile);
  const [tab, setTab] = useState<TabKey>("academic");
  const [confirmDemo, setConfirmDemo] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});

  // /info?tab=received 처럼 들어오면 그 탭을 연다. 정적 HTML과 첫 그림이 같도록 그린 뒤에 바꾼다.
  const requested = params.tab;
  useEffect(() => {
    if (isTabKey(requested)) setTab(requested);
  }, [requested]);

  const text = (key: TextKey) => ({
    value: profile[key],
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setProfile({ [key]: event.target.value } as Partial<ManagerProfile>),
  });
  const choose = (key: TextKey) => ({
    value: profile[key],
    onChange: (value: string) => setProfile({ [key]: value } as Partial<ManagerProfile>),
  });
  const check = (key: BoolKey) => ({
    checked: profile[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setProfile({ [key]: event.target.checked } as Partial<ManagerProfile>),
  });
  const needsGrades = !profile.firstSem;
  const matchedDept = findKguDepartment(profile.major);
  const matchedDept2 = profile.doubleMajor ? findKguDepartment(profile.major2) : null;
  const resolvedCollege = matchedDept?.college ?? profile.college;

  const applyMajorChange = (rawMajor: string) => {
    const dept = findKguDepartment(rawMajor);
    if (!dept) {
      setProfile({ major: rawMajor, college: "" });
      return;
    }
    const inferredLangGroup = inferLangGroupForDepartment(dept, profile.admissionYear);
    setProfile({
      major: rawMajor,
      college: dept.college,
      ...(dept.field ? { field: dept.field } : {}),
      ...(!profile.langGroup && inferredLangGroup ? { langGroup: inferredLangGroup } : {}),
      ...(!profile.campus && dept.campus ? { campus: dept.campus } : {}),
    });
  };

  const applyMajorSelect = (dept: KguDepartment) => {
    const inferredLangGroup = inferLangGroupForDepartment(dept, profile.admissionYear);
    setProfile({
      major: dept.name,
      college: dept.college,
      field: dept.field,
      ...(inferredLangGroup ? { langGroup: inferredLangGroup } : {}),
      ...(!profile.campus && dept.campus ? { campus: dept.campus } : {}),
    });
  };

  const index = TABS.findIndex((item) => item.key === tab);
  const current = TABS[index] ?? TABS[0];
  const next = TABS[index + 1] ?? null;
  const missingHere = tab === "received" ? [] : sectionMissing(profile, tab);

  const select = (key: TabKey, focus: boolean) => {
    setTab(key);
    if (focus) tabRefs.current[key]?.focus();
  };

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = TABS.length - 1;
    const target =
      event.key === "ArrowRight"
        ? (index + 1) % TABS.length
        : event.key === "ArrowLeft"
          ? (index - 1 + TABS.length) % TABS.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (target === null) return;
    event.preventDefault();
    const key = TABS[target]?.key;
    if (key) select(key, true);
  };

  // 값은 바꿀 때마다 저장된다. 버튼은 "여기까지 저장됐다"를 알려 주고 다음 탭으로 넘긴다.
  const saveAndContinue = () => {
    notify(
      missingHere.length > 0
        ? `${current?.label ?? ""} 정보를 저장했어요. 비운 항목은 나중에 채워도 돼요.`
        : `${current?.label ?? ""} 정보를 저장했어요`,
    );
    if (next) {
      select(next.key, true);
    } else {
      router.push("/recommend" as Href);
    }
  };

  const nowMs = Date.now();
  const activeReceivedCount = catalog.filter((item) => isReceivedActive(item, state.received, nowMs)).length;

  const tabBadge = (key: TabKey): { readonly text: string; readonly done: boolean } => {
    if (key === "received") {
      return activeReceivedCount > 0
        ? { text: `${activeReceivedCount}개`, done: true }
        : { text: "없음", done: true };
    }
    const left = sectionMissing(profile, key).length;
    return left > 0 ? { text: `${left}개 남음`, done: false } : { text: "다 채움", done: true };
  };

  return (
    <section className="card" aria-labelledby="info-form-title">
      <h2 id="info-form-title" className="sr-only">
        학생 정보 입력
      </h2>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span className="meta">
          입력 {percent}% · 탭마다 따로 저장돼요. <span aria-hidden="true">*</span> 표시는 채우면 추천이 더 정확해져요
        </span>
        {isDemoPreset ? (
          <button
            type="button"
            className="btn sm"
            disabled={demoBusy}
            onClick={() => {
              setDemoBusy(true);
              void clearDemoStudent().finally(() => setDemoBusy(false));
            }}
          >
            {demoBusy ? "초기화 중…" : "데모 초기화"}
          </button>
        ) : confirmDemo ? (
          <span className="row" style={{ gap: 6 }}>
            <span className="meta small">입력한 내용을 데모 예시로 바꿀까요?</span>
            <button
              type="button"
              className="btn sm primary"
              disabled={demoBusy}
              onClick={() => {
                setDemoBusy(true);
                setConfirmDemo(false);
                void loadDemoStudent().finally(() => setDemoBusy(false));
              }}
            >
              바꾸기
            </button>
            <button type="button" className="btn sm" onClick={() => setConfirmDemo(false)}>
              취소
            </button>
          </span>
        ) : (
          <button
            type="button"
            className="btn sm"
            disabled={demoBusy}
            onClick={() => {
              if (signedIn || (hasUserData && !isDemoPreset)) {
                setConfirmDemo(true);
                return;
              }
              setDemoBusy(true);
              void loadDemoStudent().finally(() => setDemoBusy(false));
            }}
          >
            {demoBusy ? "불러오는 중…" : "데모 학생 예시 채우기"}
          </button>
        )}
      </div>
      <div className="prog" role="progressbar" aria-label="입력 완성도" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <i style={{ width: `${percent}%` }} />
      </div>

      <div className="seg" role="tablist" aria-label="내 정보 나눠 입력하기">
        {TABS.map((item) => {
          const selected = item.key === tab;
          const badge = tabBadge(item.key);
          return (
            <button
              key={item.key}
              ref={(node) => {
                tabRefs.current[item.key] = node;
              }}
              type="button"
              role="tab"
              id={`info-tab-${item.key}`}
              aria-selected={selected}
              aria-controls={`info-panel-${item.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(item.key, false)}
              onKeyDown={onTabKey}
            >
              <Shape kind={item.shape} />
              {item.label}
              <span className={`badge${badge.done ? " done" : ""}`}>
                <span className="sr-only">, </span>
                {badge.text}
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`info-panel-${tab}`}
        aria-labelledby={`info-tab-${tab}`}
        tabIndex={0}
        className="seg-panel"
      >
        {tab === "academic" ? (
          <>
            <div className="grid">
              <Field label="학교" important>
                <input type="text" autoComplete="organization" {...text("school")} />
              </Field>
              <Field label="학과·전공" important hint="목록에서 고르면 단과대학·계열이 자동으로 채워져요">
                <DepartmentPicker
                  value={profile.major}
                  onChange={applyMajorChange}
                  onPick={(name) => {
                    const dept = findKguDepartment(name);
                    if (dept) applyMajorSelect(dept);
                  }}
                  placeholder="예: 경영학부, AI컴퓨터공학부"
                />
              </Field>
              <Field
                label="소속 단과대학 (자동 입력)"
                hint={
                  matchedDept
                    ? `${matchedDept.school ? `${matchedDept.school} · ` : ""}${
                        matchedDept.field
                          ? `장학 판정 계열: ${matchedDept.field}`
                          : "단과대 통합·자유전공(아래에서 계열을 직접 고를 수 있어요)"
                      }`
                    : profile.major.trim()
                      ? "경기대 학과 목록에 없는 이름이에요. 아래에서 계열을 직접 골라 주세요."
                      : "예: 경영학부 → 소프트웨어경영대학"
                }
              >
                <input
                  type="text"
                  readOnly
                  className="auto-field"
                  value={resolvedCollege}
                  placeholder="학과를 고르면 자동으로 채워져요"
                />
              </Field>
              {!matchedDept || !matchedDept.field ? (
                <Field label="계열 (장학 판정용)" hint="목록 밖 전공이나 자유전공은 직접 고를 수 있어요">
                  <Dropdown
                    {...choose("field")}
                    options={[
                      { value: "", label: "선택 안 함" },
                      ...FIELDS.map((field) => ({ value: field, label: field })),
                    ]}
                  />
                </Field>
              ) : null}
              <div className="field">
                <span>복수전공</span>
                <label className="chk">
                  <input
                    type="checkbox"
                    checked={profile.doubleMajor}
                    onChange={(event) =>
                      setProfile(event.target.checked ? { doubleMajor: true } : { doubleMajor: false, major2: "" })
                    }
                  />
                  복수전공을 하고 있어요
                </label>
              </div>
              {profile.doubleMajor ? (
                <Field
                  label="복수전공 학과"
                  hint={
                    matchedDept2
                      ? `${matchedDept2.college}${matchedDept2.field ? ` · ${matchedDept2.field}` : ""}`
                      : undefined
                  }
                >
                  <DepartmentPicker
                    value={profile.major2}
                    onChange={(next) => setProfile({ major2: next })}
                    placeholder="예: 경영학과"
                  />
                </Field>
              ) : null}
              <Field label="현재 학년" important>
                <Dropdown
                  {...choose("year")}
                  options={[
                    { value: "", label: "선택" },
                    ...[1, 2, 3, 4, 5, 6].map((year) => ({ value: String(year), label: `${year}학년` })),
                  ]}
                />
              </Field>
              <Field label="입학년도" hint="미래잡끼 어학 표가 학번마다 달라요">
                <Dropdown
                  value={profile.admissionYear}
                  onChange={(value) => {
                    const dept = findKguDepartment(profile.major);
                    const nextLangGroup = dept ? inferLangGroupForDepartment(dept, value) : null;
                    setProfile({ admissionYear: value, langGroup: nextLangGroup ?? "" });
                  }}
                  options={[
                    { value: "", label: "선택 안 함" },
                    ...ADMISSION_YEARS.map((year) => ({ value: year, label: `${year}년(${year.slice(2)}학번)` })),
                  ]}
                />
              </Field>
              <Field label="재학 학기 수" hint="이번 학기까지 등록한 정규학기">
                <input type="number" inputMode="numeric" min={1} max={16} placeholder="예: 5" {...text("semesters")} />
              </Field>
              <Field label="학적 상태">
                <Dropdown {...choose("status")} options={STATUSES.map((status) => ({ value: status, label: status }))} />
              </Field>
            </div>
            <div className="checks" style={{ marginTop: 14 }}>
              <label className="chk">
                <input type="checkbox" {...check("firstSem")} />
                입학 후 첫 학기예요(성적 없음)
              </label>
            </div>
            <details className="id-box" open={Boolean(profile.realName || profile.studentId)}>
              <summary>제출 서류용 정보 (선택)</summary>
              <p className="meta small">
                미래잡끼처럼 메일 제목·본문에 이름·학번을 꼭 적어야 하는 장학금의 제출 문구를 채울 때만 써요. 본인만 볼 수
                있고, 비워 둬도 돼요.
              </p>
              <div className="grid">
                <Field label="이름">
                  <input type="text" autoComplete="name" maxLength={30} placeholder="예: 홍길동" {...text("realName")} />
                </Field>
                <Field label="학번">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    placeholder="예: 202312345"
                    value={profile.studentId}
                    onChange={(event) => setProfile({ studentId: event.target.value.replace(/\D/g, "") })}
                  />
                </Field>
                <Field label="연락처">
                  <input
                    type="tel"
                    autoComplete="tel"
                    maxLength={15}
                    placeholder="예: 010-1234-5678"
                    value={profile.phone}
                    onChange={(event) => setProfile({ phone: event.target.value.replace(/[^0-9-]/g, "") })}
                  />
                </Field>
                <Field label="캠퍼스">
                  <Dropdown
                    value={profile.campus}
                    onChange={(value) => setProfile({ campus: value === "수원" || value === "서울" ? value : "" })}
                    options={[{ value: "", label: "선택 안 함" }, ...CAMPUSES.map((campus) => ({ value: campus, label: campus }))]}
                  />
                </Field>
              </div>
            </details>
          </>
        ) : tab === "grades" ? (
          <>
            <div className="grid">
              <Field label="직전학기 평점" important={needsGrades}>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min={0}
                  max={4.5}
                  placeholder={needsGrades ? "예: 3.6" : "첫 학기는 비워도 돼요"}
                  {...text("gpa")}
                />
              </Field>
              <Field label="만점 기준">
                <Dropdown {...choose("gpaMax")} options={GPA_SCALES.map((scale) => ({ value: scale, label: `${scale} 만점` }))} />
              </Field>
              <Field label="직전학기 이수학점" important={needsGrades}>
                <input type="number" inputMode="numeric" min={0} max={30} placeholder="예: 18" {...text("credits")} />
              </Field>
              <Field label="누적 봉사활동 시간">
                <input type="number" inputMode="numeric" min={0} placeholder="예: 40" {...text("volunteer")} />
              </Field>
            </div>
            <div className="checks" style={{ marginTop: 14 }}>
              <label className="chk">
                <input type="checkbox" {...check("hasCert")} />
                국가·공인 자격증이 있어요
              </label>
              <label className="chk">
                <input type="checkbox" {...check("hasLang")} />
                공인 어학 성적이 있어요
              </label>
            </div>
            <CertLangEditor profile={profile} setProfile={setProfile} />
            <div className="grid" style={{ marginTop: 14 }}>
              <Field label="지금 KGU+ 포인트" hint="BARUN > 비교과활동 > 나의 비교과내역 > KGU+포인트에서 확인해요">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  placeholder="예: 240"
                  value={profile.kguPoints}
                  onChange={(event) => setProfile({ kguPoints: event.target.value.replace(/\D/g, "") })}
                />
              </Field>
              <Field label="미래잡끼 유형Ⅱ로 이미 받은 등급" hint="등급마다 한 번만 받고, 더 높은 등급은 차액만 받아요">
                <Dropdown
                  value={profile.type2Received}
                  onChange={(value) =>
                    setProfile({ type2Received: value === "A" || value === "B" || value === "C" ? value : "" })
                  }
                  options={[
                    { value: "", label: "받은 적 없음" },
                    { value: "C", label: "C등급(300점) 받았어요" },
                    { value: "B", label: "B등급(400점) 받았어요" },
                    { value: "A", label: "A등급(500점) 받았어요" },
                  ]}
                />
              </Field>
            </div>
          </>
        ) : tab === "family" ? (
          <>
            <div className="grid">
              <Field
                label="소득분위(학자금지원구간)"
                hint={
                  <>
                    모르면 비워 두세요 ·{" "}
                    <ExternalLink href="https://www.kosaf.go.kr" label="한국장학재단 사이트 열기, 소득분위 확인 (새 탭)">
                      한국장학재단에서 확인
                    </ExternalLink>
                  </>
                }
              >
                <Dropdown
                  value={profile.basic || profile.nearPoor ? "0" : profile.bracket}
                  onChange={(value) => {
                    if (value === "0") {
                      setProfile({ bracket: "0" });
                    } else if (value === "") {
                      setProfile({ bracket: "", basic: false, nearPoor: false });
                    } else {
                      setProfile({ bracket: value, basic: false, nearPoor: false });
                    }
                  }}
                  options={[
                    { value: "", label: "모름" },
                    { value: "0", label: "0구간 (기초·차상위)" },
                    ...Array.from({ length: 10 }, (_, band) => band + 1).map((band) => ({
                      value: String(band),
                      label: `${band}구간`,
                    })),
                  ]}
                />
              </Field>
              <Field label="거주지" important>
                <Dropdown
                  {...choose("region")}
                  options={[{ value: "", label: "선택" }, ...REGIONS.map((region) => ({ value: region, label: region }))]}
                />
              </Field>
              <Field label="가구 내 자녀 수" hint="본인 포함">
                <input type="number" inputMode="numeric" min={1} max={12} placeholder="예: 2" {...text("children")} />
              </Field>
            </div>
            <div className="checks" style={{ marginTop: 14 }}>
              {FLAG_KEYS.map((key) => (
                <label key={key} className="chk">
                  <input type="checkbox" {...check(key)} />
                  {FLAG_LABELS[key]}
                </label>
              ))}
              <label className="chk">
                <input type="checkbox" {...check("hasJob")} />
                아르바이트 등 근로소득이 있어요
              </label>
            </div>
            <p className="note">
              근로소득 여부는 일정 캘린더의 근로장려금 안내에, 학년·학기 수·소득분위는 교내·국가장학금 일정 판단에도 같이 쓰여요. 기초·차상위·장애·보훈·한부모 등 자격 항목은 해당 장학금 추천에만 쓰이며, 비워 두어도 앱을 쓸 수 있고 외부 AI로 보내지 않아요.
            </p>
          </>
        ) : (
          <ReceivedList catalog={catalog} />
        )}

        <div className="actbar">
          <p className="meta" aria-live="polite">
            {tab === "received"
              ? activeReceivedCount > 0
                ? `받은 장학금 ${activeReceivedCount}개는 추천에서 빼고 보여 드려요.`
                : "받은 장학금이 없으면 그냥 넘어가도 돼요."
              : missingHere.length > 0
                ? `채우면 좋은 항목: ${missingHere.join(", ")}. 비워 둬도 저장돼요.`
                : "이 탭은 다 채웠어요."}
            {" "}
            {signedIn ? "내 계정에 저장돼요." : "로그인 전에는 이 브라우저에만 저장돼요."}
          </p>
          <div className="row">
            {next ? (
              <button type="button" className="btn" onClick={() => router.push("/recommend" as Href)}>
                지금 정보로 추천 보기
              </button>
            ) : null}
            <button type="button" className="btn primary" onClick={saveAndContinue}>
              {next ? `저장하고 ${next.label}` : "저장하고 추천 보기"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
