import { useEffect, useRef, useState } from "react";

import { ExternalLink } from "@/components/site/nav-link";
import { CapturePicker, type TimetableImport } from "@/components/zip/timetable-import";
import { everytimeLink } from "@/lib/timetable-client";

/** 에브리타임 메뉴에서 누르는 항목. image: 이미지로 저장, url: URL 복사 */
type Way = "image" | "url";

/**
 * 에브리타임 앱에서 시간표를 가져오는 길: 톱니바퀴 → "이미지로 저장" 또는 "URL 복사" → 여기에 넣기.
 * 앱 화면은 누를 곳만 알아보게 간단히 다시 그렸다(2026-12-22 안드로이드 앱 화면 기준).
 *
 * 주소만으로 시간표를 대신 읽지는 않는다. everytime.kr의 robots.txt가 자동 읽기를 막고 있어서(Disallow: /),
 * 주소는 학생이 직접 열어 캡처하는 데만 쓴다(AGENTS.md 6장).
 */
export function EverytimeGuide({ flow }: { readonly flow: TimetableImport }) {
  const [way, setWay] = useState<Way>("image");
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLElement>(null);
  const link = everytimeLink(typed);

  // 컴퓨터에서는 주소를 열어 지난 학기까지 한 번에 캡처하는 길이 편하다
  useEffect(() => {
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) setWay("url");
  }, []);
  // 화면 아무 데나 에브리타임 주소를 붙여 넣었으면 그 길을 펼쳐 준다
  useEffect(() => {
    if (!flow.link) return;
    setWay("url");
    setTyped(flow.link);
    box.current?.scrollIntoView({ block: "center" });
  }, [flow.link]);

  return (
    <section className="z-guide" aria-labelledby="guide-title" ref={box}>
      <h2 id="guide-title">에브리타임에서 이렇게 가져와요</h2>
      <div className="z-guide-ways" role="group" aria-label="가져오는 방법">
        <button type="button" aria-pressed={way === "image"} onClick={() => setWay("image")}>
          <b>이미지로 저장</b>
          <span>휴대폰에서 가장 빨라요</span>
        </button>
        <button type="button" aria-pressed={way === "url"} onClick={() => setWay("url")}>
          <b>URL 복사</b>
          <span>컴퓨터로 지난 학기까지 한 번에</span>
        </button>
      </div>

      <ol className="z-guide-steps">
        <li>
          <TimetableScreenArt />
          <p>
            <b>톱니바퀴</b>를 눌러요.
          </p>
        </li>
        <li>
          <MenuArt way={way} />
          <p>
            {way === "image" ? (
              <>
                <b>이미지로 저장</b>, 확인을 눌러요.
              </>
            ) : (
              <>
                <b>URL 복사</b>를 눌러요.
              </>
            )}
          </p>
        </li>
      </ol>
      <p className="z-field-note">
        시간표가 비어 있거나 톱니바퀴가 안 보이면, 왼쪽 위 <b>시간표</b>를 눌러 학기부터 골라요.
      </p>

      {way === "image" ? (
        <div className="z-guide-last">
          <p className="z-guide-no">저장된 사진을 여기에 넣으면 끝이에요.</p>
          <CapturePicker flow={flow} className="z-btn z-n">
            저장한 사진 고르기
          </CapturePicker>
          <p className="z-field-note">여러 학기를 넣을 땐 시간표 화면을 그대로 캡처하는 게 편해요. 학기까지 같이 읽어요.</p>
        </div>
      ) : (
        <div className="z-guide-last">
          <label className="z-guide-no" htmlFor="everytime-url">
            복사한 URL을 붙여 넣고 열어요.
          </label>
          <div className="z-guide-url">
            <input
              id="everytime-url"
              type="url"
              inputMode="url"
              autoComplete="off"
              placeholder="https://everytime.kr/@…"
              value={typed}
              aria-invalid={typed.trim() !== "" && !link}
              aria-describedby="everytime-url-help"
              onChange={(event) => setTyped(event.target.value)}
            />
            {link ? (
              <ExternalLink href={link} className="z-btn z-n" label="에브리타임 시간표 열기 (새 탭)">
                열기
              </ExternalLink>
            ) : (
              <button type="button" className="z-btn z-n" disabled>
                열기
              </button>
            )}
          </div>
          <p id="everytime-url-help" className={typed.trim() !== "" && !link ? "z-field-err" : "z-field-note"}>
            {typed.trim() !== "" && !link ? (
              "everytime.kr/@ 뒤에 글자가 이어지는 주소를 넣어 주세요."
            ) : (
              <>
                열린 화면 왼쪽에서 학기를 고르고, 시간표를 캡처해<span className="z-mouse-only">(Win+Shift+S)</span> 이 화면에 넣어
                주세요<span className="z-mouse-only">(Ctrl+V)</span>. 에브리타임이 자동 읽기를 막아 두어, 주소만으로는 읽지 못해요.
              </>
            )}
          </p>
        </div>
      )}
    </section>
  );
}

/** 시간표 화면: 톱니바퀴 자리만 또렷하게 */
function TimetableScreenArt() {
  return (
    <div className="z-phone" aria-hidden="true">
      <div className="z-phone-top">
        <span>
          <small>2026년 2학기</small>
          <b>
            시간표 1
            <svg viewBox="0 0 24 24">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </b>
        </span>
        <svg viewBox="0 0 24 24">
          <path d="M12 4v16M4 12h16" />
        </svg>
        <span className="z-tap">
          <svg viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="3" />
            <path d="M10.3 3.6 9.8 5.7 7.9 6.8 5.8 6.2 4.1 9.1 5.6 10.7V13.3L4.1 14.9 5.8 17.8 7.9 17.2 9.8 18.3 10.3 20.4H13.7L14.2 18.3 16.1 17.2 18.2 17.8 19.9 14.9 18.4 13.3V10.7L19.9 9.1 18.2 6.2 16.1 6.8 14.2 5.7 13.7 3.6Z" />
          </svg>
        </span>
      </div>
      <div className="z-phone-grid">
        <i style={{ gridArea: "1/2/4/3", background: "#EBC46A" }} />
        <i style={{ gridArea: "1/5/4/6", background: "#78A3E8" }} />
        <i style={{ gridArea: "3/1/6/2", background: "#F28675" }} />
        <i style={{ gridArea: "4/4/6/5", background: "#7DD1C1" }} />
      </div>
    </div>
  );
}

const MENU_ICONS = {
  widget: "M5 7h14M5 12h14M5 17h14M9 5v4M15 10v4M8 15v4",
  image: "M12 4v10M8 10.5l4 4 4-4M4 15v5h16v-5",
  url: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  share: "M19 13v6H5V5h6M14 5h5v5M19 5l-8 8",
} as const;

/** 톱니바퀴를 누르면 올라오는 메뉴: 누를 줄만 또렷하게 */
function MenuArt({ way }: { readonly way: Way }) {
  const row = (icon: keyof typeof MENU_ICONS, label: string) => (
    <li className={icon === way ? "z-tap" : undefined}>
      <svg viewBox="0 0 24 24">
        <path d={MENU_ICONS[icon]} />
      </svg>
      {label}
    </li>
  );
  return (
    <div className="z-phone z-phone-dim" aria-hidden="true">
      <ul>
        {row("widget", "위젯 스타일 설정")}
        {row("image", "이미지로 저장")}
        {row("url", "URL 복사")}
        {row("share", "시간표 링크 공유")}
      </ul>
    </div>
  );
}
