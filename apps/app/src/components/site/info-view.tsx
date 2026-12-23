import { findKguDepartment, inferLangGroupForDepartment, type KguDepartment } from "@kgu/scholarship-data/departments";
import { useLocalSearchParams, useRouter, type Href } from "expo-router";
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from "react";

import { CertLangEditor } from "@/components/site/cert-lang-editor";
import { DepartmentPicker } from "@/components/site/department-picker";
import { Dropdown } from "@/components/site/dropdown";
import { ExternalLink, NavLink, Shape } from "@/components/site/nav-link";
import { JOB_CATEGORY_OPTIONS, JOB_REGION_OPTIONS, roleOptionsFor } from "@/content/job-catalog";
import type { ShapeKind } from "@/content/screens";
import { CAREER_SPECS } from "@/content/zip";
import { specsOf, toggleSpec } from "@/lib/campus";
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
import { EARNED_MAX, LOADS } from "@/lib/student-plan";
import { useManager } from "@/state/manager-store";

type TextKey = {
  [K in keyof ManagerProfile]: ManagerProfile[K] extends string ? K : never;
}[keyof ManagerProfile];
type BoolKey = {
  [K in keyof ManagerProfile]: ManagerProfile[K] extends boolean ? K : never;
}[keyof ManagerProfile];

type TabKey = InfoSection | "received";

const TABS: readonly { readonly key: TabKey; readonly label: string; readonly shape: ShapeKind }[] = [
  { key: "academic", label: "학적·기본", shape: "c" },
  { key: "grades", label: "학점·스펙·취업", shape: "t" },
  { key: "family", label: "가정·지원금", shape: "s" },
  { key: "received", label: "받은 장학금", shape: "c" },
];

/** 입학년도 선택지(최근 연도부터) */
const ADMISSION_YEARS: readonly string[] = Array.from({ length: 19 }, (_, index) => String(2026 - index));
/** 출생연도 선택지(온통청년 연령 판정용, 선택 항목) */
const BIRTH_YEARS: readonly string[] = Array.from({ length: 24 }, (_, index) => String(2009 - index));

function toggleTag<T extends string>(list: readonly T[], value: T, max: number): T[] {
  if (list.includes(value)) return list.filter((item) => item !== value);
  if (list.length >= max) return [...list];
  return [...list, value];
}

const FLAG_KEYS: readonly FlagKey[] = ["basic", "nearPoor", "disabled", "veteran", "singleParent", "sibling"];

function isTabKey(value: unknown): value is TabKey {
  return TABS.some((tab) => tab.key === value);
}

function Field({
  label,
  important,
  children,
  hint,
  name,
}: {
  readonly label: string;
  /** /info?field=… 로 들어왔을 때 찾아갈 이름 */
  readonly name?: string;
  /** 추천 정확도에 중요한 항목(비워 둬도 저장된다) */
  readonly important?: boolean;
  readonly children: ReactNode;
  readonly hint?: ReactNode;
}) {
  return (
    <label className="field" data-field={name}>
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
  const params = useLocalSearchParams<{ tab?: string; field?: string }>();
  const { ready, state, catalog, setProfile, signedIn, notify, isDemoPreset, hasUserData, loadDemoStudent } = useManager();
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

  // 내 대학생활의 빈 칸에서 왔으면(/info?tab=…&field=…) 그 칸으로 바로 가서 커서를 둔다
  const wanted = params.field;
  useEffect(() => {
    if (!wanted || !ready) return undefined;
    const timer = setTimeout(() => {
      const box = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(wanted)}"]`);
      if (!box) return;
      box.scrollIntoView({ block: "center", behavior: "instant" });
      box.querySelector<HTMLElement>("input, select, button, [tabindex]")?.focus({ preventScroll: true });
    }, 60);
    return () => clearTimeout(timer);
  }, [wanted, tab, ready]);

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
      router.push("/my" as Href);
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
      <div className="info-more">
        <div className="lines">
          <p>
            <b>넣을수록 내 대학생활이 꽉 차요.</b>
          </p>
          <p>
            장학금 <span className="unit">상·중·하가</span> 정확해지고, 졸업까지 남은 학점과 인턴·취업 추천이 내 정보로
            바뀌어요.
          </p>
          {signedIn ? null : (
            <p>
              <NavLink href="/login?next=/info">로그인</NavLink>하면 폰·PC 어디서든 이어서 넣을 수 있어요.
            </p>
          )}
        </div>
        <NavLink className="btn sm" href="/my">
          내 대학생활 보기
        </NavLink>
      </div>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span className="meta">
          입력 {percent}% · 탭마다 따로 저장돼요. <span aria-hidden="true">*</span> 표시는 채우면 추천이 더 정확해져요
        </span>
        {signedIn || isDemoPreset ? null : confirmDemo ? (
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
              if (hasUserData && !isDemoPreset) {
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

      <div className="seg info-tabs" role="tablist" aria-label="내 정보 나눠 입력하기">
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
            <div className="info-uses" aria-label="이 정보가 쓰이는 곳">
              <strong>자동 연동</strong>
              <span className="u-chip">졸업학점·필수과목</span>
              <span className="u-chip">장학금</span>
              <span className="u-chip">온통청년 청년정책</span>
              <span className="u-chip">인턴·취업</span>
            </div>
            <div className="grid">
              <Field label="학교" important>
                <input type="text" autoComplete="organization" {...text("school")} />
              </Field>
              <Field name="major" label="학과·전공" important hint="목록에서 고르면 단과대학·계열이 자동으로 채워져요">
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
              <Field name="year" label="현재 학년" important>
                <Dropdown
                  {...choose("year")}
                  options={[
                    { value: "", label: "선택" },
                    ...[1, 2, 3, 4, 5, 6].map((year) => ({ value: String(year), label: `${year}학년` })),
                  ]}
                />
              </Field>
              <Field label="입학년도" hint="졸업학점·교양 기준과 미래잡끼 어학 표가 학번마다 달라요">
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
              <Field label="출생연도 (선택)" hint="온통청년 청년정책 연령 조건 판정에만 써요">
                <Dropdown
                  {...choose("birthYear")}
                  options={[
                    { value: "", label: "선택 안 함" },
                    ...BIRTH_YEARS.map((year) => ({ value: year, label: `${year}년생` })),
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
            <div className="info-uses" aria-label="이 정보가 쓰이는 곳">
              <strong>자동 연동</strong>
              <span className="u-chip">졸업학점·학기 계획</span>
              <span className="u-chip">졸업인증제</span>
              <span className="u-chip">성적·미래잡끼 장학금</span>
              <span className="u-chip">인턴·취업 AI</span>
            </div>
            <div className="grid">
              <Field name="earned" label="지금까지 들은 학점" hint="내 대학생활(/my) 남은 학점·학기 계획에 바로 반영돼요">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={EARNED_MAX}
                  placeholder="예: 72"
                  value={profile.plan.earned === null ? "" : String(profile.plan.earned)}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, "");
                    if (!digits) {
                      setProfile({ plan: { ...profile.plan, earned: null, guessed: false } });
                      return;
                    }
                    const nextEarned = Math.min(EARNED_MAX, Math.max(0, Number(digits)));
                    setProfile({
                      plan: { ...profile.plan, answered: true, earned: nextEarned, guessed: false },
                    });
                  }}
                />
              </Field>
              <Field label="한 학기 목표 학점" hint="남은 학기 계산 기준이에요">
                <Dropdown
                  value={String(profile.plan.load)}
                  onChange={(value) => {
                    const nextLoad = LOADS.find((v) => String(v) === value);
                    if (nextLoad) setProfile({ plan: { ...profile.plan, load: nextLoad } });
                  }}
                  options={LOADS.map((load) => ({ value: String(load), label: `학기당 ${load}학점` }))}
                />
              </Field>
              <Field name="gpa" label="직전학기 평점" important={needsGrades}>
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
              <Field name="credits" label="직전학기 이수학점" important={needsGrades}>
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
              <Field label="미래잡끼 유형 2로 이미 받은 등급" hint="등급마다 한 번만 받고, 더 높은 등급은 차액만 받아요">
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
            <div className="info-career-box">
              <h3 className="group-title" style={{ marginTop: 0 }}>
                <Shape kind="t" /> 스펙 · 인턴·취업 희망 조건 (선택)
              </h3>
              <p className="meta small">
                여기에 골라 두면{" "}
                <NavLink href="/jobs">인턴·취업 AI</NavLink>와{" "}
                <NavLink href="/my#jobs">내 대학생활</NavLink> 추천 순위에 바로 반영돼요.
              </p>
              <div style={{ marginTop: 12 }} data-field="specs">
                <span className="meta small">보유 스펙</span>
                <div className="info-pills" role="group" aria-label="보유 스펙">
                  {CAREER_SPECS.map((spec) => {
                    const active = specsOf(profile).includes(spec.key);
                    return (
                      <button
                        key={spec.key}
                        type="button"
                        className="pill"
                        aria-pressed={active}
                        onClick={() => setProfile(toggleSpec(profile, spec.key))}
                      >
                        {spec.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ marginTop: 12 }}>
                <span className="meta small">희망 직무 (최대 3개)</span>
                {(() => {
                  const { near, rest } = roleOptionsFor(profile.major);
                  const pill = (opt: (typeof JOB_CATEGORY_OPTIONS)[number]) => {
                    const active = profile.plan.career.targetRoles.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className="pill"
                        aria-pressed={active}
                        onClick={() =>
                          setProfile({
                            plan: {
                              ...profile.plan,
                              career: {
                                ...profile.plan.career,
                                targetRoles: toggleTag(profile.plan.career.targetRoles, opt.key, 3),
                              },
                            },
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  };
                  return near.length > 0 ? (
                    <>
                      <span className="meta small role-near">전공과 가까운 직무</span>
                      <div className="info-pills" role="group" aria-label="전공과 가까운 희망 직무">
                        {near.map(pill)}
                      </div>
                      <span className="meta small role-near">다른 직무</span>
                      <div className="info-pills" role="group" aria-label="다른 희망 직무">
                        {rest.map(pill)}
                      </div>
                    </>
                  ) : (
                    <div className="info-pills" role="group" aria-label="희망 직무">
                      {rest.map(pill)}
                    </div>
                  );
                })()}
              </div>
              <div style={{ marginTop: 12 }}>
                <span className="meta small">희망 근무 지역 (최대 3개)</span>
                <div className="info-pills" role="group" aria-label="희망 근무 지역">
                  {JOB_REGION_OPTIONS.map((opt) => {
                    const active = profile.plan.career.preferredRegions.includes(opt.key);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        className="pill"
                        aria-pressed={active}
                        onClick={() =>
                          setProfile({
                            plan: {
                              ...profile.plan,
                              career: {
                                ...profile.plan.career,
                                preferredRegions: toggleTag(profile.plan.career.preferredRegions, opt.key, 3),
                              },
                            },
                          })
                        }
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </>
        ) : tab === "family" ? (
          <>
            <div className="info-uses" aria-label="이 정보가 쓰이는 곳">
              <strong>자동 연동</strong>
              <span className="u-chip">국가·교외 장학금</span>
              <span className="u-chip">온통청년(지역 맞춤)</span>
              <span className="u-chip">근로장려금 일정</span>
            </div>
            <div className="grid">
              <Field
                name="bracket"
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
              <Field name="region" label="거주지" important hint="지자체 장학금과 온통청년 청년정책 맞춤 추천에 함께 쓰여요">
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
              <button type="button" className="btn" onClick={() => router.push("/my" as Href)}>
                내 대학생활 보기
              </button>
            ) : null}
            <button type="button" className="btn primary" onClick={saveAndContinue}>
              {next ? `다음: ${next.label}` : "다 넣었어요, 내 대학생활 보기"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
