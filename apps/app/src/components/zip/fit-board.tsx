import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { NavLink } from "@/components/site/nav-link";
import { FIT_GROUPS, objectParticle, quickNeeds, type FitGroups, type FitItem } from "@/lib/campus";
import { prefersReducedMotion } from "@/lib/page-motion";
import { screenText } from "@/lib/sentences";

type Kind = "전체" | "교내" | "교외";
const KINDS: readonly Kind[] = ["전체", "교내", "교외"];

/** 조건이 맞는 만큼 열린 지갑 */
const PURSE = {
  high: { src: "/zip/purse-open.webp", width: 626, height: 520 },
  mid: { src: "/zip/purse-half.webp", width: 584, height: 426 },
  low: { src: "/zip/purse-closed.webp", width: 588, height: 362 },
} as const;

/** 좁은 화면에서 먼저 보여 줄 개수. 나머지는 "더 보기"로 편다 */
const FIRST = { high: 3, mid: 1, low: 2 } as const;

/** small: "하" 목록처럼 작게 늘어놓을 때는 이름을 앞에 둔다 */
function FitRow({ item, small, later }: { readonly item: FitItem; readonly small: boolean; readonly later: boolean }) {
  const known = !small && /\d|전액/.test(item.amount);
  return (
    <li data-fit={item.id} className={later ? "z-later" : undefined}>
      {/* 금액을 모르면 이름을 크게 보여 준다 */}
      <b>{known ? item.amount : screenText(item.name)}</b>
      <strong>{known ? screenText(item.name) : item.amount}</strong>
      <span>
        {item.kind}
        {item.daysLeft !== null ? (
          <i className={item.daysLeft <= 7 ? "z-hot" : undefined}>
            {item.daysLeft > 0 ? `${item.daysLeft}일 남음` : "오늘까지"}
          </i>
        ) : null}
      </span>
      {item.needs.length > 0 ? <em>{item.needs.join(", ")} 확인이 필요해요</em> : null}
    </li>
  );
}

/**
 * 장학금을 상·중·하로 나눠, 잘 맞을수록 크게 보여 준다.
 * 판정은 장학닷컴 추천과 같은 규칙(manager-engine)이 한다. 정보가 바뀌면 장학금이 새 자리로 옮겨 간다.
 */
export function FitBoard({
  groups,
  linked = [],
  children,
}: {
  readonly groups: FitGroups;
  /** children이 따로 보여 주는 장학금. "다음 신청을 준비해요" 줄에 또 적지 않는다 */
  readonly linked?: readonly string[];
  /** "하" 바로 아래에 붙는 판. 하는 몇 개뿐이라 넓은 화면에서 그 아래가 빈다 */
  readonly children?: ReactNode;
}) {
  const [kind, setKind] = useState<Kind>("전체");
  const [wide, setWide] = useState<readonly string[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);
  const places = useRef(new Map<string, { x: number; y: number }>());
  const keep = (items: readonly FitItem[], by: Kind = kind): readonly FitItem[] =>
    by === "전체" ? items : items.filter((item) => item.kind === by);
  const count = (by: Kind): number => FIT_GROUPS.reduce((sum, group) => sum + keep(groups[group.key], by).length, 0);
  const ready = keep(groups.준비).filter((item) => !linked.includes(item.id));
  const types = keep(groups.유형);
  const { labels } = quickNeeds(groups);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const origin = box.getBoundingClientRect();
    const next = new Map<string, { x: number; y: number }>();
    for (const row of box.querySelectorAll<HTMLElement>("[data-fit]")) {
      const id = row.dataset["fit"] ?? "";
      const rect = row.getBoundingClientRect();
      if (rect.height === 0) continue;
      const place = { x: rect.left - origin.left, y: rect.top - origin.top };
      const before = places.current.get(id);
      next.set(id, place);
      if (!before || prefersReducedMotion()) continue;
      const dx = before.x - place.x;
      const dy = before.y - place.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) {
        row.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], {
          duration: 460,
          easing: "cubic-bezier(.2,.8,.2,1)",
        });
      }
    }
    places.current = next;
  }, [groups, kind, wide]);

  const tiers = FIT_GROUPS.map((group) => {
    const items = keep(groups[group.key]);
    const all = wide.includes(group.key);
    const more = items.length - FIRST[group.tone];
    return (
      <section key={group.key} className={`z-tier z-t-${group.tone}`} aria-label={`적합도 ${group.key}`}>
        <header>
          <img {...PURSE[group.tone === "high" && items.length === 0 ? "low" : group.tone]} alt="" loading="lazy" decoding="async" />
          <h3>
            <span>{group.key}</span> {group.text}
          </h3>
          <p className="z-cnt">
            <b>{items.length}</b>개
          </p>
        </header>
        {items.length > 0 ? (
          <>
            <ul>
              {items.map((item, index) => (
                <FitRow
                  key={item.id}
                  item={item}
                  small={group.tone === "low"}
                  later={!all && index >= FIRST[group.tone]}
                />
              ))}
            </ul>
            {more > 0 ? (
              <button
                type="button"
                className="z-more"
                aria-expanded={all}
                onClick={() =>
                  setWide((keys) => (all ? keys.filter((key) => key !== group.key) : [...keys, group.key]))
                }
              >
                {all ? "접기" : `${more}개 더 보기`}
              </button>
            ) : null}
          </>
        ) : (
          <p className="z-none">
            {group.tone === "high" && labels.length > 0
              ? `${labels.join(", ")}${objectParticle(labels[labels.length - 1] ?? "")} 알려 주면 여기로 올라와요.`
              : "지금은 없어요."}
          </p>
        )}
      </section>
    );
  });

  return (
    <div className="z-fits" ref={boxRef}>
      <div className="z-seg z-kinds" role="group" aria-label="교내·교외 고르기">
        {KINDS.map((name) => (
          <button key={name} type="button" aria-pressed={kind === name} onClick={() => setKind(name)}>
            {name} {count(name)}
          </button>
        ))}
      </div>
      {children ? (
        <>
          {tiers.slice(0, -1)}
          <div className="z-side">
            {tiers.slice(-1)}
            {children}
          </div>
        </>
      ) : (
        tiers
      )}
      {ready.length > 0 ? (
        <p className="z-ready">
          <b>다음 신청을 준비해요</b> {ready.map((item) => screenText(item.name)).join(", ")}
        </p>
      ) : null}
      {types.length > 0 ? (
        <p className="z-ready">
          <b>공고마다 조건이 달라요</b> {types.map((item) => screenText(item.name)).join(", ")}.{" "}
          <NavLink href="/recommend">모집 중인 공고 보기</NavLink>
        </p>
      ) : null}
    </div>
  );
}
