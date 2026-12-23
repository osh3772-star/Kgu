import type { ReactNode } from "react";

import { PHONE_QR } from "@/content/phone-qr";

/**
 * 캘린더 안내 그림. 실제 화면(갤럭시 S23 One UI 8, 삼성 인터넷·크롬, 2026-12-23)에서 누를 곳만 남겨 다시 그렸다.
 * 캡처를 쓰지 않아 계정 이름이나 개인 일정이 들어갈 일이 없고, 확대해도 또렷하다.
 * 같은 내용이 옆에 글로 있으므로 화면 낭독기에는 숨긴다.
 */
function Frame({ part, children }: { readonly part: "top" | "bottom"; readonly children: ReactNode }) {
  return (
    <div className={`pf pf-${part}`} aria-hidden="true">
      {children}
    </div>
  );
}

/** 눌러야 하는 곳 */
function Tap({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <b className={`pf-tap${className ? ` ${className}` : ""}`}>{children}</b>;
}

function Row({ title, sub, tap, side }: { readonly title: string; readonly sub?: string; readonly tap?: boolean; readonly side?: ReactNode }) {
  return (
    <div className={`pf-row${tap ? " pf-tap" : ""}`}>
      <span>
        {title}
        {sub ? <i>{sub}</i> : null}
      </span>
      {side}
    </div>
  );
}

/** 받은 뒤 뜨는 "열기". 삼성 인터넷은 아래, 크롬은 위에 뜬다 */
export function OpenFileFrame({ browser }: { readonly browser: "samsung" | "chrome" }) {
  if (browser === "chrome") {
    return (
      <Frame part="top">
        <div className="pf-url">kgu-calendar.pages.dev</div>
        <div className="pf-banner">
          다운로드 1개 완료 <Tap>열기</Tap>
        </div>
      </Frame>
    );
  }
  return (
    <Frame part="bottom">
      <div className="pf-snack">
        파일을 다운로드했어요. <Tap>파일 열기</Tap>
      </div>
      <div className="pf-nav">
        <i />
        <i />
        <i />
      </div>
    </Frame>
  );
}

/** 삼성 캘린더의 가져오기 화면 */
export function SamsungSaveFrame() {
  return (
    <Frame part="bottom">
      <div className="pf-list">
        <Row title="국가장학금 1차 마감" sub="1월 7일 (목)" />
      </div>
      <Tap className="pf-save">저장</Tap>
    </Frame>
  );
}

export function AppleSubscribeFrame() {
  return (
    <Frame part="top">
      <div className="pf-alert">
        <span>대학생zip 캘린더</span>
        <div>
          <span>취소</span>
          <Tap>구독</Tap>
        </div>
      </div>
    </Frame>
  );
}

export function GoogleAllowFrame() {
  return (
    <Frame part="top">
      <div className="pf-title">계정 선택</div>
      <div className="pf-list">
        <Row title="내 구글 계정" tap side={<em className="pf-face">나</em>} />
      </div>
    </Frame>
  );
}

/** 일정이 들어간 달력 */
export function MonthFrame() {
  return (
    <Frame part="top">
      <div className="pf-title">1월</div>
      <div className="pf-week">
        {[4, 5, 6, 7, 8].map((day) => (
          <span key={day} className={day === 7 ? "on" : undefined}>
            {day}
          </span>
        ))}
      </div>
      <div className="pf-event">국가장학금 1차 마감</div>
    </Frame>
  );
}

export function AccountListFrame() {
  return (
    <Frame part="top">
      <div className="pf-title">계정 관리</div>
      <div className="pf-list">
        <Row title="내 구글 계정" sub="Google" tap />
      </div>
    </Frame>
  );
}

export function AccountSyncFrame() {
  return (
    <Frame part="top">
      <div className="pf-title">Google</div>
      <div className="pf-list">
        <Row title="계정 동기화" sub="항목 8개 중 5개 켜짐" tap />
      </div>
    </Frame>
  );
}

export function CalendarSwitchFrame() {
  return (
    <Frame part="top">
      <div className="pf-title">계정 동기화</div>
      <div className="pf-list">
        <Row title="캘린더" tap side={<em className="pf-switch" />} />
      </div>
    </Frame>
  );
}

/** 컴퓨터에서 보다가 휴대폰으로 이어서 하기 */
export function PhoneQr() {
  return (
    <svg className="pf-qr" viewBox={`-3 -3 ${PHONE_QR.size + 6} ${PHONE_QR.size + 6}`} role="img" aria-label="휴대폰으로 이 안내를 여는 QR 코드" shapeRendering="crispEdges">
      <rect x={-3} y={-3} width={PHONE_QR.size + 6} height={PHONE_QR.size + 6} fill="#fff" />
      <path d={PHONE_QR.path} fill="#102A46" />
    </svg>
  );
}
