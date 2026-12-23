import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { ExternalLink } from "@/components/site/nav-link";
import { topicOf, TOPICS, ZIP_FABRIC, type TopicKey } from "@/content/zip";
import { cellTitle } from "@/lib/calendar-mine";
import { monthDay, withDate, type CampusDate, type Result, type Term } from "@/lib/campus";
import { buildMonth, shiftMonth, WEEKDAYS } from "@/lib/month-grid";
import { screenText } from "@/lib/sentences";
import { sourceLinkText } from "@/lib/source-link";
import { BAG_MOVE, BAG_WAIT, openAfter, SMALL_WIDTH, zipInside, zipRails } from "@/lib/zipper";
import { colors } from "@/theme/tokens";
import { ZIP_CSS } from "@/theme/zip-css";

/** 두 화면의 겉 틀. 스타일은 이 화면이 떠 있을 때만 넣는다. */
export function ZipStyle() {
  // 휴대폰 주소창 색도 천 색에 맞추고, 장학닷컴으로 넘어가면 되돌린다
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) return undefined;
    meta.content = ZIP_FABRIC;
    return () => {
      meta.content = colors.paper;
    };
  }, []);
  return <style dangerouslySetInnerHTML={{ __html: ZIP_CSS }} />;
}

/** 정적 HTML과 첫 그림을 같게 두려고, 화면이 뜬 뒤에만 지금 시각을 준다. */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function Sticker({ topic, className }: { readonly topic: TopicKey; readonly className?: string }) {
  const { width, height } = topicOf(topic);
  return <img className={className} src={`/zip/${topic}.webp`} width={width} height={height} alt="" />;
}

const PULLER_TAB = "M38 40Q48 32 58 40L64 122Q64 138 48 138Q32 138 32 122Z";

/** 천에 달린 지퍼 손잡이 */
export function PullerArt() {
  return (
    <svg viewBox="0 0 96 150" aria-hidden="true">
      <g stroke="#0E2540" strokeWidth="4" strokeLinejoin="round">
        <path
          d="M12 12Q12 6 18 7L76 14Q84 15 84 23V45Q84 53 76 54L18 61Q12 62 12 56L24 34Z"
          fill="#A9C2B2"
        />
        <g className="z-tab">
          <path d={PULLER_TAB} fill="#C6D8CC" />
          <rect x="41" y="98" width="14" height="24" rx="6" fill="#193C61" />
        </g>
        <rect x="33" y="26" width="30" height="17" rx="8" fill="#F5EDD9" />
      </g>
    </svg>
  );
}

function useWidth(): readonly [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1440);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    const measure = () => setWidth(box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function SmallPuller({ x, y, scale }: { readonly x: number; readonly y: number; readonly scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${-scale} ${scale})`} stroke="#0E2540" strokeWidth="4" strokeLinejoin="round">
      <path
        d="M-36 -22Q-36 -28 -30 -27L28 -20Q36 -19 36 -11V11Q36 19 28 20L-30 27Q-36 28 -36 22L-24 0Z"
        fill="#A9C2B2"
      />
      <path d="M-10 6Q0 -2 10 6L15 76Q15 92 0 92Q-15 92 -15 76Z" fill="#C6D8CC" />
      <rect x="-7" y="56" width="14" height="22" rx="6" fill="#193C61" />
      <rect x="-15" y="-8" width="30" height="17" rx="8" fill="#F5EDD9" />
    </g>
  );
}

const sidePad = (width: number): number =>
  width <= SMALL_WIDTH ? 20 : Math.max(width * 0.044, (width - 1300) / 2);

/**
 * 가방 지퍼의 윗줄과 아랫줄. 320에서 닫힌 지퍼와 만난다.
 * 오른쪽 끝에서 왼쪽으로 그려야 손잡이가 지나갈 때 닫힌 이빨이 그대로 벌어진 입으로 이어진다.
 * 오른쪽으로 길게 뺀 것은 입이 작게 줄었을 때도 닫힌 지퍼가 가방 끝까지 닿게 하려는 것이다.
 */
const LIP = "M4300 70L320 70C288 44 232 24 164 24C108 24 44 44 -14 92";
const LIP_LOW = "M4300 72L320 72C288 100 232 122 164 122C108 122 44 98 -14 50";

/**
 * 첫 화면 가방. 다 열린 모습이 기본이고, 처음 한 번만 닫힌 채로 시작해 지퍼를 당겨 연다(움직임은 CSS).
 * 가방이 화면 아래에 있으면 내려왔을 때 연다. 움직임 줄이기를 켜면 열린 그림만 보인다.
 */
export function HeroBag() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bag = ref.current;
    const moves = bag?.getAnimations?.({ subtree: true }) ?? [];
    const opening = moves.some((move) => Number(move.currentTime) >= BAG_WAIT);
    if (!bag || moves.length === 0 || opening) return undefined;
    // 닫힌 모습을 잠깐 보여 준 다음 당긴다
    let at = BAG_WAIT - 300;
    let before = 0;
    let frame = 0;
    const show = (): void => {
      for (const move of moves) move.currentTime = at;
    };
    // 한 장면에 많아야 1/30초만 나아간다. 첫 화면을 그리느라 잠깐 멈춰도 지퍼가 건너뛰지 않는다
    const step = (now: number): void => {
      if (before > 0) at += Math.min(now - before, 34);
      before = now;
      show();
      if (at < BAG_WAIT + BAG_MOVE) frame = requestAnimationFrame(step);
    };
    for (const move of moves) move.pause();
    show();
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watch.disconnect();
        frame = requestAnimationFrame(step);
      },
      { threshold: 0.6 },
    );
    watch.observe(bag);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <div className="z-bag" aria-hidden="true" ref={ref}>
      {TOPICS.map((topic) => (
        <Sticker key={topic.key} topic={topic.key} className={`z-in-${topic.key}`} />
      ))}
      <BagMouth />
    </div>
  );
}

/** 숫자는 다 열린 모습의 굵기와 간격이다. 열리는 동안은 zip-css.ts가 벌어진 만큼 맞춰 바꾼다 */
function BagMouth() {
  return (
    <>
      <svg className="z-lip" viewBox="0 0 360 260">
        <g fill="none" transform="translate(0 13)">
          <path className="z-grow z-shade" d={LIP} strokeOpacity=".34" strokeWidth="34" />
        </g>
        <g transform="translate(0 -3)">
          <path className="z-grow z-cloth" d={`${LIP}V-9000H4300Z`} />
          <g fill="none">
            <g transform="translate(0 -14)">
              <path className="z-grow z-tape" d={LIP} strokeWidth="26" />
            </g>
            <g transform="translate(0 -35)">
              <path className="z-grow z-seam" d={LIP} strokeWidth="2" strokeDasharray="9 7" />
            </g>
            <path className="z-grow z-teeth" d={LIP} strokeWidth="14" strokeDasharray="7 7" />
          </g>
        </g>
      </svg>
      <svg className="z-lip z-low" viewBox="0 0 360 520">
        {/* 닫혔을 때 윗천과의 틈으로 가방 속이 비치지 않게 천만 조금 올린다 */}
        <g transform="translate(0 -1)">
          <path className="z-grow z-cloth" d={`${LIP_LOW}V9000H4300Z`} />
        </g>
        <g fill="none" transform="translate(0 3)">
          <g transform="translate(0 14)">
            <path className="z-grow z-tape" d={LIP_LOW} strokeWidth="26" />
          </g>
          <g transform="translate(0 35)">
            <path className="z-grow z-seam" d={LIP_LOW} strokeWidth="2" strokeDasharray="9 7" />
          </g>
          <path className="z-grow z-teeth" d={LIP_LOW} strokeWidth="14" strokeDasharray="7 7" strokeDashoffset="7" />
        </g>
      </svg>
      <span className="z-hang">
        <PullerArt />
      </span>
    </>
  );
}

/** 주제 사이를 잇는 바느질 실(휴대폰). 다음 그림이 있는 쪽으로 눈길을 데려간다 */
export function Thread({ to }: { readonly to: "left" | "right" }) {
  return (
    <svg className={`z-thread z-to-${to}`} viewBox="0 0 360 96" preserveAspectRatio="none" aria-hidden="true">
      <path
        d="M36 0C36 62 300 28 300 96"
        fill="none"
        strokeWidth="2.5"
        strokeDasharray="10 8"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** 내 대학생활 머리 아래의 학점 지퍼. 남은 학점 글자는 지퍼가 충분히 벌어진 곳에만 올린다. */
export function GradZipper({
  earned,
  total,
  guessed,
}: {
  readonly earned: number;
  readonly total: number;
  readonly guessed: boolean;
}) {
  const [ref, width] = useWidth();
  const earnedRef = useRef<HTMLSpanElement>(null);
  const leftRef = useRef<HTMLSpanElement>(null);
  const about = guessed ? "약 " : "";
  const done = Math.min(earned, total);
  const left = total - done;
  const small = width <= SMALL_WIDTH;
  const y = small ? 20 : 24;
  const pad = sidePad(width);
  const x = pad + ((width - 2 * pad) * done) / total;
  const depth = Math.min(1, left / 24) * (small ? 58 : 84);
  const span = Math.min(small ? 84 : 340, width - x + 60);
  const gape = (at: number): readonly [number, number] => [0, openAfter(at, x, span, depth, 0.85)];
  const [upper, lower] = zipRails(width, y, gape, 0, [x]);
  const tape = zipRails(width, y, gape, small ? 12 : 15, [x])[1];
  const dash = small ? 6 : 8;

  useLayoutEffect(() => {
    const heard = earnedRef.current;
    const rest = leftRef.current;
    if (!heard || !rest) return;
    const need = depth * 0.5 + rest.offsetHeight / 2 + (small ? 9 : 12);
    let from = x;
    while (from < width && gape(from)[1] < need) from += 4;
    const inside = left > 0 && width - from - rest.offsetWidth > (small ? 8 : 24);
    rest.style.visibility = inside ? "" : "hidden";
    rest.style.transform = `translate(${from + (Math.min(width, from + 900) - from - rest.offsetWidth) / 2}px,${y + depth * 0.5}px) translateY(-50%)`;
    const heardText = `${about}${earned}학점 들었어요`;
    const leftTextValue = `${about}${left}학점 남았어요`;
    heard.textContent = inside || left === 0 ? heardText : small ? leftTextValue : `${heardText}, ${leftTextValue}`;
    const at = x - heard.offsetWidth - (small ? 22 : 30);
    heard.style.transform = `translate(${Math.max(pad, at)}px,${y + (small ? 34 : 42)}px)`;
    heard.style.visibility = at < pad - 4 && x < pad + heard.offsetWidth ? "hidden" : "";
  });

  return (
    <div className="z-grad" ref={ref}>
      <svg aria-hidden="true">
        <path d={`${upper}L${width + 20} -10L-20 -10Z`} className="z-cloth" />
        <path d={zipInside(upper, lower)} fill="#A9C2B2" />
        <g fill="none">
          <path d={tape} className="z-edge" strokeWidth={small ? 34 : 40} />
          <path d={tape} className="z-tape" strokeWidth={small ? 28 : 34} />
          <g className="z-teeth" strokeWidth={small ? 12 : 16} strokeDasharray={dash}>
            <path d={upper} />
            <path d={lower} strokeDashoffset={dash} />
          </g>
        </g>
        <SmallPuller x={x} y={y} scale={small ? 0.7 : 0.86} />
      </svg>
      <p className="z-sr">
        졸업 학점 {total}학점 중 {about}
        {earned}학점을 들었고 {about}
        {left}학점 남았어요.
      </p>
      <span className="z-gl" ref={earnedRef} aria-hidden="true" />
      <span className="z-gr z-in" ref={leftRef} aria-hidden="true">
        {about}
        {left}학점 남았어요
      </span>
      {/* 지퍼를 누르면 학점을 고치는 칸으로 간다 */}
      <a href="#credits" aria-label="남은 학점 보기" />
    </div>
  );
}

export function TermList({ terms, rowsFrom }: { readonly terms: readonly Term[]; readonly rowsFrom?: number }) {
  const rows = rowsFrom !== undefined && terms.length >= rowsFrom;
  const many = !rows && terms.length > 5;
  return (
    <ol
      className={`z-terms${rows ? " z-rows" : ""}${many ? " z-many" : ""}`}
      style={{ "--n": Math.max(terms.length, 3) } as CSSProperties}
    >
      {terms.map((term, index) => (
        <li key={term.name}>
          <div className="z-pile">
            {term.blocks.map((block, k) => (
              <span
                key={block.name}
                className={block.required ? "z-r" : undefined}
                style={
                  { "--c": block.credits, "--d": `${index * 60 + (term.blocks.length - k) * 40}ms` } as CSSProperties
                }
              >
                {block.name}
              </span>
            ))}
          </div>
          <b>{term.name}</b>
          <small>{term.credits}학점</small>
        </li>
      ))}
    </ol>
  );
}

/** 이번 달부터 석 달 */
function monthsFrom(today: string): readonly { year: number; month: number; key: string }[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return [0, 1, 2].map((delta) => {
    const next = shiftMonth(year, month, delta);
    return { ...next, key: `${next.year}-${String(next.month).padStart(2, "0")}` };
  });
}

/** 마감일(주황)과 학사일정(초록)을 모은 달력과 목록 */
export function DeskCalendar({
  dates,
  today,
  focus,
  render,
}: {
  readonly dates: readonly CampusDate[];
  readonly today: string | null;
  /** 처음 펼칠 달을 정할 날짜 */
  readonly focus: string | null;
  readonly render: (calendar: ReactNode, list: ReactNode) => ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  if (today === null) return render(<div className="z-desk" style={{ minHeight: 420 }} />, <ul />);
  const months = monthsFrom(today);
  const wanted = picked ?? focus?.slice(0, 7);
  const current = months.find((month) => month.key === wanted) ?? months[0];
  if (!current) return null;
  const shown = dates.filter((date) => date.from.startsWith(current.key) || date.to.startsWith(current.key));
  const dayOf = (date: CampusDate): string => (date.kind === "deadline" ? date.to : date.from);
  const listed = shown.filter((date) => dayOf(date).startsWith(current.key)).sort((a, b) => dayOf(a).localeCompare(dayOf(b)));
  const tone = (day: string): string => {
    if (listed.some((date) => date.kind === "deadline" && date.to === day)) return "z-m";
    // 기간 내내 칠하면 매일 일정이 있는 것처럼 보인다. 시작하는 날과 끝나는 날만 칠한다
    return shown.some((date) => date.kind === "academic" && (date.from === day || date.to === day)) ? "z-h" : "";
  };
  const gapText = (date: CampusDate): string => {
    const gap = Math.round((Date.parse(dayOf(date)) - Date.parse(today)) / 86_400_000);
    if (date.to < today) return "지났어요";
    if (date.kind === "academic" && gap > 0) return `${gap}일 뒤 시작`;
    return gap > 0 ? `${gap}일 남음` : "진행 중";
  };
  return render(
    <div className="z-desk">
      <div className="z-rings" aria-hidden="true">
        {WEEKDAYS.map((name) => (
          <i key={name} />
        ))}
      </div>
      <div className="z-seg z-months" role="group" aria-label="달 고르기">
        {months.map((month) => (
          <button
            key={month.key}
            type="button"
            aria-pressed={month.key === current.key}
            onClick={() => setPicked(month.key)}
          >
            {month.month}월
          </button>
        ))}
      </div>
      <div className="z-grid">
        {WEEKDAYS.map((name) => (
          <em key={name}>{name}</em>
        ))}
        {buildMonth(current.year, current.month)
          .flat()
          .map((day) =>
            day.inMonth ? (
              <span key={day.date} className={`${tone(day.date)}${day.date === today ? " z-now" : ""}`}>
                {day.day}
              </span>
            ) : (
              <i key={day.date} />
            ),
          )}
      </div>
    </div>,
    <ul>
      {listed.length === 0 ? <li className="z-none">이 달에는 챙길 날이 없어요.</li> : null}
      {listed.map((date) => (
        <li key={date.id} className={date.kind === "deadline" ? "z-m" : "z-h"}>
          <time dateTime={dayOf(date)}>{Number(dayOf(date).slice(8, 10))}일</time>
          <span>
            <strong>
              {screenText(date.kind === "deadline" ? `${cellTitle(date.title)} 마감` : date.title)}
            </strong>
            <em>
              {date.kind === "deadline"
                ? withDate(date.to, date.until)
                : date.from === date.to
                  ? monthDay(date.from)
                  : `${monthDay(date.from)}부터 ${monthDay(date.to)}까지`}
              , {gapText(date)}
            </em>
          </span>
          <ExternalLink className="z-src" href={date.sourceUrl} label={`${date.title} ${sourceLinkText(date.sourceUrl, "원문 보기")} (새 탭)`}>
            {sourceLinkText(date.sourceUrl, "원문 보기")}
          </ExternalLink>
        </li>
      ))}
    </ul>,
  );
}

export function ResultText({ name, result }: { readonly name: string; readonly result: Result }) {
  return (
    <span>
      <em>{name}</em>
      <strong>{result.value}</strong>
      <i>{result.detail}</i>
    </span>
  );
}
