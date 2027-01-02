import { RARE_HANGUL } from "./rare-hangul.ts";
import { colors, fonts, layout } from "./tokens.ts";

/**
 * 대학생zip 웹 화면 공통 전역 스타일. +html.tsx가 <style>로 넣는다.
 *
 * 대학생zip 패브릭 베이지(#F3E8D2)·딥네이비(#163B63)·오렌지(#F29F3D) 톤으로 통일했다.
 *   - 글꼴이 굵기 한 가지라 굵게(synthesis) 대신 크기·색으로 위계를 만든다.
 *   - 입력칸은 16px(모바일 확대 방지), 버튼은 44px 이상.
 *   - 기본 select를 그대로 쓰고 모양만 바꾼다(키보드·터치 동작 유지).
 *   - 움직임은 짧게, 동작 줄이기 설정이면 바로 결과를 보여 준다.
 */

const TRIANGLE_MASK =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Cpath d='M50 14L88 84H12Z' fill='%23000' stroke='%23000' stroke-width='12' stroke-linejoin='round'/%3E%3C/svg%3E\")";

const SELECT_ARROW = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M4 7h12l-6 8z' fill='%23${colors.primary.slice(1)}' stroke='%23${colors.primary.slice(1)}' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E")`;

export const SITE_CSS = `
@font-face {
  font-family: 'BRR';
  src: url('${fonts.file}') format('opentype');
  font-weight: 100 900;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Wanted Sans Variable';
  src: url('${fonts.bodyFile}') format('woff2');
  font-weight: 400 1000;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Wanted Sans Variable';
  src: url('${fonts.bodyRareFile}') format('woff2');
  font-weight: 400 1000;
  font-style: normal;
  font-display: swap;
  unicode-range: ${RARE_HANGUL};
}
:root {
  --font: ${fonts.family};
  --font-body: ${fonts.body};
  --bg: ${colors.paper};
  --bg2: ${colors.artCell};
  --card: ${colors.surface};
  --card2: ${colors.surfaceMuted};
  --ink: ${colors.ink};
  --muted: ${colors.muted};
  --line: ${colors.line};
  --line-strong: ${colors.lineStrong};
  --brand: ${colors.primary};
  --brand-press: ${colors.primaryPressed};
  --brand-soft: ${colors.primarySoft};
  --on-brand: ${colors.inverse};
  --accent: ${colors.accent};
  --ok: ${colors.ok};
  --ok-bg: ${colors.okSoft};
  --warn: ${colors.accentInk};
  --warn-bg: ${colors.accentSoft};
  --warn-line: ${colors.accentBorder};
  --no: ${colors.no};
  --no-bg: ${colors.noSoft};
  --max: ${layout.maxWidth}px;
  --tri: ${TRIANGLE_MASK};
}
html { -webkit-text-size-adjust: 100%; }
body { overflow-x: clip; }
html body, html body * { font-family: var(--font) !important; font-synthesis: none; }
/* 제목(h1~h3)과 위 메뉴만 배스킨라빈스로 두고, 작은 글씨는 첫 화면과 같은 본문 글꼴로 그린다 */
html body .site :not(h1, h2, h3, h1 *, h2 *, h3 *, .tmenu, .tmenu *) { font-family: var(--font-body) !important; }
.site { font-weight: 500; word-break: keep-all; overflow-wrap: anywhere; position: relative; min-height: 100vh; min-height: 100dvh; overflow-x: clip; color: var(--ink); font-size: 16px; line-height: 1.6; background: var(--bg); }
.site *, .site *::before, .site *::after { box-sizing: border-box; }
:where(.site) a { color: var(--brand); text-underline-offset: 3px; }
:where(.site) :is(h1, h2, h3, h4) { font-weight: 400; margin: 0; color: var(--brand); line-height: 1.3; }
:where(.site) p { margin: 0; }
:where(.site) :is(ul, ol) { margin: 0; padding: 0; }
.sr-only { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

/* 배경 도형: 받은 디자인의 원·삼각·사각. 글 읽기를 방해하지 않게 옅게 */
.bgdeco { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
.bgdeco i { position: absolute; display: block; background: var(--bg2); opacity: .55; }
.bgdeco i.w { background: #fff; opacity: .35; }
.bgdeco i.c { border-radius: 50%; }
.bgdeco i.s { border-radius: 16%; }
.bgdeco i.t { -webkit-mask: var(--tri) center/100% 100% no-repeat; mask: var(--tri) center/100% 100% no-repeat; }

/* 도형 아이콘 */
.shape { display: inline-block; width: .8em; height: .8em; background: currentColor; flex: none; vertical-align: -.05em; }
.shape.c { border-radius: 50%; }
.shape.s { border-radius: 2px; }
.shape.t { -webkit-mask: var(--tri) center/100% 100% no-repeat; mask: var(--tri) center/100% 100% no-repeat; }

/* 모든 화면이 같은 좌우 폭: 대학생zip 화면(.zip의 --pad, 1300px)과 같은 값이라 탭을 옮겨도 로고·메뉴·본문이 같은 자리에 있다 */
:root { --page-pad: clamp(20px, 4.4vw, 72px); --page-max: 1300px; }
.wrap { position: relative; z-index: 1; width: 100%; max-width: calc(var(--page-max) + 2 * var(--page-pad)); margin: 0 auto; padding-left: max(var(--page-pad), env(safe-area-inset-left, 0px)); padding-right: max(var(--page-pad), env(safe-area-inset-right, 0px)); }

.skip { position: absolute; left: 16px; top: -80px; z-index: 50; background: var(--brand); color: var(--on-brand) !important; padding: 10px 16px; border-radius: 999px; text-decoration: none; }
.skip:focus { top: 12px; }

/* 머리말 */
.site-header { position: relative; z-index: 5; padding-top: calc(18px + env(safe-area-inset-top, 0px)); }
@media (max-width: 820px) { .site-header { padding-top: calc(14px + env(safe-area-inset-top, 0px)); } }
.top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
/* 오른쪽 위 메뉴(TopMenu): 모든 화면이 같은 글자·같은 간격·같은 밑줄. 좁은 화면은 "메뉴" 단추 하나로 접는다. */
html body .tmenu { position: relative; margin-left: auto; color: #102A46; }
html body .tmenu ul { list-style: none; margin: 0; padding: 0; display: flex; align-items: center; gap: 0 clamp(14px, 1.8vw, 26px); }
html body .tmenu a { display: inline-flex; align-items: center; min-height: 44px; color: inherit !important; text-decoration: none; white-space: nowrap; }
html body .tmenu a:hover, html body .tmenu a[aria-current] { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 7px; }
html body .tmenu-btn { display: none; }
/* 글꼴도 모든 화면에서 같게: 어디서나 이미 받아 둔 BRR을 쓴다(대학생zip 화면의 본문 글꼴 지정보다 앞선다). */
html body .tmenu a, html body .tmenu .tmenu-btn { font-family: 'BRR', "Wanted Sans Variable", Pretendard, sans-serif !important; font-weight: 400; font-synthesis: none; font-size: 17px; letter-spacing: -.005em; }
@media (max-width: 820px) {
  html body .tmenu-btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 18px; border: 1.5px solid currentColor; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; }
  html body .tmenu ul { display: none; position: absolute; right: 0; top: calc(100% + 8px); z-index: 40; flex-direction: column; align-items: stretch; min-width: 210px; padding: 8px; border-radius: 16px; background: #fff; color: #102A46; box-shadow: 0 14px 36px rgba(16, 42, 70, .2); }
  html body .tmenu ul.tmenu-open { display: flex; }
  html body .tmenu a { width: 100%; min-height: 48px; padding: 0 14px; border-radius: 10px; }
  html body .tmenu a:hover, html body .tmenu a[aria-current] { text-decoration: none; background: rgba(16, 42, 70, .07); }
  html body .tmenu .tmenu-login { margin-top: 4px; padding-top: 4px; border-top: 1px solid rgba(16, 42, 70, .1); }
}
.logo-link { display: inline-flex; border-radius: 10px; align-items: center; min-height: 44px; }
.logo { width: clamp(128px, 11vw, 158px); height: auto; display: block; }
.tabs { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
.tab { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 14px; border-radius: 14px; color: var(--brand) !important; text-decoration: none; font-size: 16px; white-space: nowrap; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.tab:hover { background: rgba(16, 42, 70, .08); }
.tab[aria-current=page] { background: var(--brand); color: var(--on-brand) !important; }
.tab .count { min-width: 22px; padding: 0 7px; border-radius: 999px; background: rgba(16, 42, 70, .12); font-size: 13px; text-align: center; }
.tab[aria-current=page] .count { background: rgba(255, 253, 248, .24); }
@media (max-width: 640px) {
  .tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
  .tabs > li { min-width: 0; }
  .tab { width: 100%; justify-content: center; gap: 5px; min-height: 44px; padding: 6px 6px; border-radius: 12px; font-size: 14px; }
    .tab .count { min-width: 18px; padding: 0 5px; font-size: 13px; }
  }
@media (max-width: 350px) {
  .tab { font-size: 13px; gap: 4px; padding: 6px 4px; }
}

/* 본문 */
.main { padding-top: 26px; padding-bottom: 72px; }
.main:focus { outline: none; }
.page-head { margin-bottom: 20px; max-width: 720px; }
.page-head h1 { font-size: 34px; letter-spacing: -0.02em; }
.page-head h1:focus { outline: none; }
.lead { margin-top: 8px; color: var(--muted); font-size: 17px; }
@media (max-width: 640px) {
  .main { padding-top: 18px; padding-bottom: 48px; }
  .page-head { margin-bottom: 16px; }
  .page-head h1 { font-size: 26px; }
  .lead { font-size: 15px; }
}

.card { position: relative; background: var(--card); border: 2px solid var(--line-strong); border-radius: 22px; padding: 22px; margin-bottom: 16px; min-width: 0; box-shadow: 0 2px 10px rgba(16, 42, 70, .05); }
.card > h2 { font-size: 21px; }
.card-sub { color: var(--muted); font-size: 15px; margin-top: 4px; }
@media (max-width: 640px) { .card { padding: 16px; border-radius: 18px; margin-bottom: 14px; } .card > h2 { font-size: 19px; } }

.row { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.grow { flex: 1; }
.stack > * + * { margin-top: 12px; }
.meta { color: var(--muted); font-size: 15px; }
/* 긴 글을 문장마다 한 문단으로(readable-text.tsx). .unit은 줄이 바뀔 때 통째로 넘어가는 짧은 항목 */
/* minmax(0,1fr): 띄어쓰기 없는 긴 주소가 있어도 칸이 넓어지지 않고 그 안에서 줄이 바뀐다 */
.lines { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.unit { display: inline-block; }
.small { font-size: 14px; }

/* 입력 */
.group-title { display: flex; align-items: center; gap: 8px; font-size: 17px; color: var(--brand); margin: 22px 0 12px; }
.group-title:first-child { margin-top: 4px; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 14px 16px; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 15px; color: var(--muted); }
.field .req { color: var(--no); }
.field .fix { color: var(--warn); font-weight: 600; }
/* 제목처럼 긴 글을 넣는 칸은 한 줄을 다 쓴다 */
.grid > .field.wide { grid-column: 1 / -1; }
.site input[type=text], .site input[type=email], .site input[type=tel], .site input[type=url], .site input[type=number], .site input[type=date], .site input[type=search], .site select, .site textarea {
  width: 100%; min-width: 0; min-height: 46px; font-size: 16px; color: var(--ink); background: #fff;
  border: 2px solid var(--line); border-radius: 12px; padding: 9px 12px;
}
.site textarea { resize: vertical; min-height: 84px; line-height: 1.5; }
.site select { -webkit-appearance: none; appearance: none; padding-right: 38px; background: #fff ${SELECT_ARROW} no-repeat right 12px center / 14px 14px; cursor: pointer; }
.site input:focus-visible, .site select:focus-visible, .site textarea:focus-visible { outline: 3px solid rgba(22, 59, 99, .32); outline-offset: 0; border-color: var(--brand); }
.site input::placeholder, .site textarea::placeholder { color: #5F7187; }
.checks { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; }
.chk { display: flex; align-items: center; gap: 10px; min-height: 46px; padding: 8px 12px; border: 2px solid var(--line); border-radius: 12px; background: #fff; color: var(--ink); font-size: 15px; cursor: pointer; }
.chk:has(input:checked) { border-color: var(--brand); background: var(--brand-soft); }
.chk input { width: 18px; height: 18px; accent-color: var(--brand); margin: 0; flex: none; }
.note { margin-top: 14px; padding: 12px 14px; border-radius: 14px; background: var(--card2); border: 2px solid var(--line); color: var(--muted); font-size: 14px; }
.warnbar { padding: 12px 14px; border-radius: 14px; background: var(--warn-bg); border: 2px solid var(--warn-line); color: var(--warn); font-size: 15px; margin-bottom: 16px; }

/* 버튼 */
.btn { font-weight: 700; display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; padding: 8px 18px; border-radius: 14px; border: 2px solid var(--brand); background: var(--card); color: var(--brand) !important; font-size: 16px; line-height: 1.2; text-decoration: none; cursor: pointer; white-space: nowrap; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.btn:hover { background: var(--brand-soft); }
.btn.primary { background: var(--brand); color: var(--on-brand) !important; }
.btn.primary:hover { background: var(--brand-press); }
.btn.danger { border-color: var(--no); color: var(--no) !important; }
.btn.danger:hover { background: var(--no-bg); }
.btn.sm { min-height: 40px; padding: 6px 12px; font-size: 15px; border-radius: 12px; }
.btn.icon { width: 44px; padding: 0; }
.btn:disabled, .btn[aria-disabled="true"] { opacity: .5; cursor: not-allowed; }
.site button { font: inherit; }
/* 위 규칙이 단추의 굵기를 지우므로 다시 준다. 링크 단추와 같은 굵기여야 한 줄에서 어긋나 보이지 않는다 */
.site .btn { font-weight: 700; }
.site a:focus-visible, .site button:focus-visible, .site summary:focus-visible, .site [tabindex]:focus-visible { outline: 3px solid var(--brand); outline-offset: 3px; }
@media (forced-colors: active) { .site a:focus-visible, .site button:focus-visible { outline: 3px solid Highlight; } }
.actbar { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 24px; padding-top: 18px; border-top: 2px solid var(--line); }
@media (max-width: 640px) {
  .grid, .checks { grid-template-columns: minmax(0, 1fr); gap: 10px 12px; }
  .btn { white-space: normal; text-align: center; }
  .btn.sm { min-height: 44px; }
  .actbar { flex-direction: column; align-items: stretch; gap: 12px; margin-top: 18px; padding-top: 14px; }
  .actbar .row { width: 100%; }
  .actbar .row .btn { flex: 1 1 100%; }
}

.prog { height: 10px; border-radius: 99px; background: #fff; border: 2px solid var(--line); overflow: hidden; }
.prog > i { display: block; height: 100%; background: var(--brand); transition: width .3s; }

/* 꼬리표 */
.tag { font-weight: 700; display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 99px; background: var(--brand-soft); color: var(--brand); font-size: 14px; line-height: 1.4; }
.tag.ok { background: var(--ok-bg); color: var(--ok); }
.tag.warn { background: var(--warn-bg); color: var(--warn); }
.tag.no { background: var(--no-bg); color: var(--no); }
.tag.gray { background: var(--line); color: var(--muted); }

/* 처음 화면 */
.home { position: relative; z-index: 1; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 40px 20px 56px; }
.home-in { width: 100%; max-width: 680px; text-align: center; }
.home-logo { width: min(440px, 82vw); height: auto; display: block; margin: 0 auto 22px; }
.home h1 { font-size: 26px; color: var(--brand); line-height: 1.4; }
.home .lead { font-size: 17px; }
.home-actions { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; margin: 28px 0 12px; }
.start { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; min-width: 210px; min-height: 76px; padding: 14px 36px; border-radius: 18px; border: 2px solid var(--brand); background: var(--brand); color: var(--on-brand) !important; font-size: 23px; text-decoration: none; transition: transform .15s, box-shadow .15s; touch-action: manipulation; }
.start small { font-size: 14px; opacity: .85; margin-top: 2px; }
.start.alt { background: var(--card); color: var(--brand) !important; }
.start:hover { transform: translateY(-2px); box-shadow: 0 5px 0 rgba(16, 42, 70, .22); }
.home-note { font-size: 15px; color: var(--muted); }
.home-steps { list-style: none; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 40px auto 0; max-width: 640px; text-align: left; }
.home-steps li { display: flex; gap: 10px; align-items: flex-start; font-size: 15px; color: var(--muted); }
.home-steps .shape { color: var(--brand); width: 1.05em; height: 1.05em; margin-top: .25em; }
.home-steps strong { display: block; font-weight: 400; color: var(--brand); font-size: 16px; }
.home-links { display: flex; flex-wrap: wrap; gap: 6px 18px; justify-content: center; margin-top: 28px; font-size: 15px; }
.home-links a { white-space: nowrap; }
@media (max-width: 640px) {
  .home { padding: calc(28px + env(safe-area-inset-top, 0px)) 16px calc(36px + env(safe-area-inset-bottom, 0px)); }
  .home-logo { width: min(320px, 80vw); margin-bottom: 16px; }
  .home-steps { grid-template-columns: 1fr; margin-top: 28px; gap: 10px; }
  .home h1 { font-size: 22px; }
  .home-actions { gap: 10px; margin: 22px 0 12px; }
  .start { min-width: 0; width: 100%; min-height: 64px; padding: 12px 24px; font-size: 20px; }
  .home-links { gap: 2px 14px; margin-top: 22px; font-size: 14px; }
  .home-links a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 2px; }
}

/* 추천 */
.stats { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 10px; margin-bottom: 16px; }
.stat { background: var(--card); border: 2px solid var(--brand); border-radius: 18px; padding: 12px 14px; }
.stat b { display: block; font-weight: 700; font-size: 30px; line-height: 1.1; }
.stat span { display: flex; align-items: center; gap: 6px; font-size: 14px; color: var(--muted); }
.stat.fit-상 b { color: var(--ok); }
.stat.fit-중 b, .stat.fit-하 b { color: var(--warn); }
.stat.fit-준비 b, .stat.fit-정보 b { color: var(--brand); }
.stat.fit-제외 b { color: var(--no); }
@media (max-width: 640px) {
  .stats { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .stat { padding: 10px 10px; border-radius: 14px; }
  .stat b { font-size: 24px; }
  .stat span { font-size: 13px; }
  .filters .grow { display: none; }
  .pill { min-height: 44px; padding: 6px 12px; font-size: 14px; }
  .sch { padding: 16px; border-radius: 18px; }
  .sch h3 { font-size: 18px; }
  .sch .actions { gap: 8px; }
  .ai-box { padding: 12px 14px; }
  .ai-box .btn { width: 100%; }
}
.save-err-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 14px; border-radius: 14px; background: var(--no-bg); border: 2px solid var(--no); color: var(--no); font-size: 15px; margin-bottom: 16px; }
.role-near { display: block; margin: 8px 0 4px; }
.info-more { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 16px; margin-bottom: 16px; padding: 14px 16px; border-radius: 14px; background: var(--card2); border: 2px solid var(--line); }
.info-more .lines { flex: 1 1 320px; gap: 4px; font-size: 15px; }
.info-more b { font-size: 17px; color: var(--brand); }
.demo-banner { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-radius: 14px; background: var(--warn-bg); border: 2px solid var(--warn-line); color: var(--warn); font-size: 14px; margin-bottom: 16px; }
.demo-banner .btn { flex: none; }
.next-cycle-note { margin-top: 6px; padding: 6px 10px; border-radius: 10px; background: var(--brand-soft); color: var(--brand); font-size: 13px; line-height: 1.5; }
.next-cycle-box { margin-top: 12px; padding: 12px 14px; border-radius: 14px; background: var(--brand-soft); border: 1px solid var(--line-strong); display: flex; flex-direction: column; gap: 4px; font-size: 14px; color: var(--ink); }
.next-cycle-box strong { color: var(--brand); font-size: 15px; }
.urgent-hub { background: var(--warn-bg); border-color: var(--warn-line); }
.urgent-hub h2 { color: var(--warn); font-size: 19px; }
.urgent-list { list-style: none; margin-top: 10px !important; }
.urgent-list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; border-top: 2px solid var(--warn-line); }
.urgent-list li:first-child { border-top: 0; padding-top: 4px; }
.urgent-list .t { flex: 1 1 200px; min-width: 0; color: var(--ink); }
.tag.prep { background: var(--brand-soft); color: var(--brand); border: 1px solid var(--brand); }
.report { background: var(--brand-soft); }
.report > summary { cursor: pointer; font-size: 18px; color: var(--brand); min-height: 32px; list-style-position: inside; }
.report-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 18px 24px; margin-top: 14px; }
.report h3 { font-size: 17px; margin-bottom: 6px; }
.report li { font-size: 15px; margin-left: 1.1em; }
.report li + li { margin-top: 3px; }
.search-row { display: flex; gap: 10px; align-items: center; margin: 6px 0 10px; }
.search-row input[type=search] { flex: 1 1 240px; }
.filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin: 4px 0 14px; }
@media (max-width: 640px) {
  .report-grid { grid-template-columns: minmax(0, 1fr); gap: 14px; }
  .search-row { flex-direction: column; align-items: stretch; }
  .search-row input[type=search] { flex: none; width: 100%; }
  .filters { gap: 6px; }
  .urgent-list li { flex-direction: column; align-items: flex-start; gap: 8px; }
  .urgent-list .t { flex: none; width: 100%; }
}
.pill { min-height: 44px; padding: 6px 15px; border-radius: 99px; border: 2px solid var(--brand); background: var(--card); color: var(--brand); font-size: 15px; cursor: pointer; }
.pill[aria-pressed="true"] { background: var(--brand); color: var(--on-brand); }
.sch { background: var(--card); border: 2px solid var(--brand); border-radius: 20px; padding: 18px 20px; margin-bottom: 12px; }
.sch.preparable { border-color: var(--line-strong); border-style: dashed; }
.sch.excluded { border-color: var(--line-strong); }
/* 맞는 조건·확인할 것: 한 줄에 하나씩. 넓은 화면에서는 이름 옆으로 나란히 놓인다 */
.sch-evidence { margin-top: 10px; font-size: 14px; color: var(--muted); }
.sch-evidence:is(.met, .left) { display: flex; flex-wrap: wrap; gap: 2px 14px; }
.sch-evidence b { color: var(--brand); }
.sch-evidence ul { flex: 1 1 260px; list-style: none; display: flex; flex-wrap: wrap; gap: 2px 16px; }
.sch-evidence li { position: relative; padding-left: 15px; }
.sch-evidence li::before { content: ""; position: absolute; left: 0; top: .55em; width: 8px; height: 8px; border-radius: 50%; background: var(--ok); }
.sch-evidence.left li::before { border-radius: 2px; background: var(--warn-line); }
.sch-group { margin: 22px 0 10px; }
.sch-group h2 span { color: var(--muted); font-size: .8em; margin-left: 4px; }
.empty-box { padding: 24px 18px; text-align: center; color: var(--muted); border: 2px dashed var(--line-strong); border-radius: 16px; display: flex; flex-direction: column; gap: 12px; align-items: center; }
.reminder-group { border: 0; padding: 0; margin: 14px 0 0; }
.reminder-group legend { padding: 0; margin-bottom: 8px; font-size: 15px; color: var(--muted); }
.reminder-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.reminder-chip { min-height: 44px; padding: 6px 14px; border-radius: 99px; border: 2px solid var(--line-strong); background: #fff; color: var(--ink); font-size: 15px; cursor: pointer; }
.reminder-chip.on { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.preview-text { margin: 0; padding: 14px; border-radius: 12px; background: var(--card2); border: 2px solid var(--line); color: var(--ink); font-size: 14px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; max-height: 60dvh; overflow-y: auto; }
.sch-head { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.sch h3 { font-size: 20px; margin-top: 8px; }
.sch-amount { margin-top: 6px; font-size: 17px; color: var(--ink); }
.sch-amount.mine .unit { font-size: 20px; font-weight: 800; }
.sch-band { font-size: 15px; color: var(--muted); }
.sch-amount .label { color: var(--muted); font-size: 15px; margin-right: 6px; }
.desc { margin-top: 10px; }
.sch h4 { font-size: 15px; color: var(--muted); margin: 14px 0 6px; }
.checks-list { list-style: none; display: flex; flex-direction: column; gap: 4px; font-size: 15px; }
.checks-list li { display: flex; gap: 8px; align-items: baseline; }
summary + .checks-list { margin-top: 8px; }
.checks-list .shape { width: .72em; height: .72em; }
.checks-list .pass { color: var(--ok); }
.checks-list .need { color: var(--warn); }
.checks-list .fail { color: var(--no); }
.checks-list .info { color: var(--muted); }
.checks-list li > span:last-child { color: var(--ink); }
.sch details { margin-top: 10px; }
.sch summary { cursor: pointer; color: var(--muted); font-size: 15px; min-height: 32px; }
.docs { display: flex; gap: 6px; flex-wrap: wrap; }
.dchip { display: inline-flex; align-items: center; gap: 4px; font-size: 14px; padding: 3px 10px; border-radius: 99px; border: 2px solid var(--line); background: #fff; }
.dchip.have { border-color: var(--ok); color: var(--ok); background: var(--ok-bg); }
.dchip.miss { border-color: var(--warn-line); color: var(--warn); }
.sch .actions { margin-top: 14px; }
.cert-hit { margin-top: 8px; font-size: 15px; color: var(--ok); }
.ai-box { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; margin-top: 14px; padding: 14px 16px; border-radius: 16px; background: var(--brand-soft); border: 2px solid var(--line); font-size: 15px; }
.ai-box > p { margin: 0; }
/* details 안쪽에는 바깥 상자의 gap이 닿지 않아서, 본문을 .ai-body 한 겹으로 싸서 간격을 준다 */
details.ai-box { display: block; }
.ai-body { display: grid; gap: 16px; width: 100%; }
details.ai-box > .ai-body { margin-top: 12px; }
.ai-body h3 { margin-bottom: 6px; font-size: 16px; }
.ai-sum p:first-child { font-size: 17px; line-height: 1.5; color: var(--brand); }
.ai-note { padding: 12px 14px; border-radius: 12px; background: var(--warn-bg); }
.ai-note h3 { color: inherit; }
/* 배지 바탕이 상자 바탕과 같으면 배지가 안 보인다 */
.ai-body .tag:not(.ok, .gray) { background: var(--card); }
.ai-title { display: flex; align-items: center; gap: 8px; color: var(--brand); font-size: 16px; }
.ai-title .shape { width: .8em; height: .8em; }
.ai-steps { padding-left: 1.3em; display: grid; gap: 8px; }
.ai-caution { color: var(--warn); }
.ai-privacy { max-width: 46ch; }
.ai-jev { width: 100%; padding: 10px 12px; border-radius: 12px; background: var(--surface, #fff); border: 2px solid var(--line); display: flex; flex-direction: column; gap: 6px; }
.ai-jev.warn { border-color: var(--warn); background: var(--warn-bg); }
.ai-jev-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ai-jev-meta { margin: 0; }

/* 신청 준비함 */
.pcard .head { display: flex; gap: 12px; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; }
.pcard h2 { font-size: 21px; }
.pcard .controls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.pcard .controls input[type=date], .pcard .controls select { width: auto; min-height: 42px; }
.docrow { display: grid; grid-template-columns: minmax(160px, 1.2fr) minmax(200px, 2fr) auto auto; gap: 8px; align-items: center; padding: 10px 0; border-top: 2px solid var(--line); }
.docrow .dn { display: flex; gap: 8px; align-items: center; font-size: 16px; }
.dot { width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 2px solid var(--line-strong); flex: none; }
.dot.on { background: var(--ok); border-color: var(--ok); }
@media (max-width: 720px) { .docrow { grid-template-columns: minmax(0, 1fr) auto auto; gap: 6px; } .docrow > * { min-width: 0; } .docrow .dn { grid-column: 1 / -1; } }
@media (max-width: 640px) {
  .pcard .controls { width: 100%; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
  .pcard .controls .dd.auto { width: 100%; min-width: 0; }
  .pcard .controls input[type=date], .pcard .controls select { width: 100%; min-height: 44px; }
}
@media (max-width: 380px) {
  .pcard .controls { grid-template-columns: minmax(0, 1fr); }
}

/* 서류함 */
.vault { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 20px; }
.vault > * { min-width: 0; }
@media (max-width: 820px) { .vault { grid-template-columns: minmax(0, 1fr); gap: 14px; } }
.cats { list-style: none; display: flex; flex-direction: column; gap: 6px; }
@media (max-width: 820px) {
  .cats { flex-direction: row; flex-wrap: wrap; gap: 6px; }
  .cats li { flex: none; }
  .cat { width: auto; padding: 6px 12px; font-size: 14px; gap: 6px; }
}
.cat { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; min-height: 44px; padding: 8px 12px; border: 2px solid var(--line); border-radius: 12px; background: #fff; color: var(--ink); font-size: 16px; cursor: pointer; text-align: left; }
.cat[aria-pressed="true"] { border-color: var(--brand); background: var(--brand); color: var(--on-brand); }
.cat small { min-width: 24px; text-align: center; border-radius: 99px; padding: 0 7px; background: var(--line); color: var(--muted); font-size: 13px; }
.cat[aria-pressed="true"] small { background: rgba(255, 253, 248, .24); color: var(--on-brand); }
.drop { display: block; width: 100%; margin-top: 14px; border: 2px dashed var(--brand); border-radius: 16px; padding: 22px; text-align: center; color: var(--brand); background: #fff; cursor: pointer; font-size: 17px; }
.drop small { display: block; color: var(--muted); font-size: 14px; margin-top: 4px; }
.drop.over, .drop:hover { background: var(--brand-soft); }
.files { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; margin-top: 16px; }
.file { border: 2px solid var(--brand); border-radius: 16px; padding: 14px; background: #fff; display: flex; flex-direction: column; gap: 6px; }
.file .nm { color: var(--ink); word-break: break-all; font-size: 16px; }
.file .kind { display: inline-grid; place-items: center; min-width: 44px; height: 26px; padding: 0 6px; border-radius: 8px; background: var(--brand); color: var(--on-brand); font-size: 13px; }
.file .warn { color: var(--warn); font-size: 14px; }
/* 단추 네 개를 늘 한 줄에 둔다 */
.file-acts { display: flex; gap: 6px; margin-top: 6px; }
.file-acts .btn { flex: 1 1 auto; min-width: 0; padding-inline: 4px; }
.empty { padding: 28px; text-align: center; color: var(--muted); border: 2px dashed var(--line-strong); border-radius: 16px; }
@media (max-width: 640px) {
  .files { grid-template-columns: minmax(0, 1fr); gap: 10px; }
  .drop { padding: 18px 14px; font-size: 16px; }
  .empty { padding: 20px 14px; }
}

/* 대화상자·알림 */
.modal { border: 2px solid var(--brand); border-radius: 22px; padding: 22px; background: var(--card); color: var(--ink); width: min(760px, calc(100vw - 32px)); max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px); overflow-y: auto; overscroll-behavior: contain; }
.modal::backdrop { background: rgba(16, 42, 70, .55); }
@media (max-width: 640px) {
  .modal { width: calc(100vw - 20px); max-height: calc(100dvh - 24px); padding: 16px; border-radius: 18px; }
}

/* 둥근 드롭다운(받은 디자인의 .dd) */
.dd { position: relative; display: block; width: 100%; min-width: 0; }
.dd.auto { display: inline-block; width: auto; min-width: 130px; }
.dd-btn { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; min-height: 46px; text-align: left; font-size: 16px; color: var(--ink); background: #fff; border: 2px solid var(--line); border-radius: 12px; padding: 9px 12px; cursor: pointer; }
.dd-btn:focus-visible { outline: 3px solid rgba(22, 59, 99, .32); outline-offset: 0; border-color: var(--brand); }
.dd.open .dd-btn { border-color: var(--brand); }
.dd-lab { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }
.dd-tri { width: 14px; height: 14px; flex: none; color: var(--brand); transition: transform .2s; }
.dd.open .dd-tri { transform: rotate(180deg); }
.dd-panel { position: fixed; z-index: 500; box-sizing: border-box; background: var(--card); border: 2px solid var(--brand); border-radius: 14px; padding: 6px; overflow-y: auto; overscroll-behavior: contain; box-shadow: 0 10px 30px rgba(16, 42, 70, .22); font-size: 16px; line-height: 1.4; color: var(--ink); text-align: left; }
.dd-opt { display: block; padding: 9px 12px; border-radius: 9px; cursor: pointer; word-break: break-all; }
.dd-opt.hi { background: var(--brand-soft); }
.dd-opt.sel { background: var(--brand); color: var(--on-brand); }
.dd-opt-row { display: flex; flex-direction: column; gap: 2px; word-break: keep-all; }
/* 이름과 설명을 한 줄에. 이름이 길면 설명만 다음 줄로 내려간다 */
.dd-opt-line { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 14px; word-break: keep-all; overflow-wrap: anywhere; }
.dd-opt-line .dd-sub { white-space: nowrap; }
.dd-sub { font-size: 13px; color: var(--muted); }
.dd-opt.sel .dd-sub { color: rgba(255, 255, 255, .86); }
.site input[readonly].auto-field { background: var(--card2); color: var(--brand); }
@media (max-width: 640px) { .dd-opt { min-height: 44px; display: flex; align-items: center; } .dd-opt-row { align-items: flex-start; justify-content: center; } .dd-opt-line { align-content: center; }
  /* 휴대폰은 칸이 좁아 파일 이름이 "…tx…"로 잘린다. 긴 이름만 두 줄로 보여 준다 */
  .dd-lab { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; overflow-wrap: anywhere; line-height: 1.35; } }

/* 시작 화면 버튼이 다음 화면 카드로 늘어나는 전환(받은 디자인의 morph) */
.morph { position: fixed; z-index: 200; display: grid; place-items: center; box-sizing: border-box; background: var(--brand); border: 2px solid var(--brand); border-radius: 18px; color: var(--on-brand); font-size: 23px; pointer-events: none; overflow: hidden; white-space: nowrap;
  transition: left .8s cubic-bezier(.65, 0, .2, 1), top .8s cubic-bezier(.65, 0, .2, 1), width .8s cubic-bezier(.65, 0, .2, 1), height .8s cubic-bezier(.65, 0, .2, 1), border-radius .8s, background-color .5s .3s, color .25s; }
.morph.go { background: var(--card); color: transparent; border-radius: 22px; }
.pre { visibility: hidden; }
.reveal > * { opacity: 0; }
.card > * { transition: opacity .45s; }
.home { transition: opacity .28s; }
.home.leaving { opacity: 0; }
.arrive .site-header { animation: down .5s both; }
@keyframes down { from { transform: translateY(-100%); } to { transform: none; } }
.returning .enter, .returning .enter-late { animation: none; }
.modal h2 { font-size: 21px; margin-bottom: 12px; }
.modal .preview img { max-width: 100%; border-radius: 10px; display: block; }
.modal .preview iframe { width: 100%; height: 70vh; border: 0; border-radius: 10px; }
.modal-actions { display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap; margin-top: 18px; }
.toast { position: fixed; left: 50%; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); z-index: 60; width: max-content; max-width: min(560px, calc(100vw - 24px)); line-height: 1.45; text-wrap: balance; padding: 11px 18px; border-radius: 14px; background: var(--brand); color: var(--on-brand); font-size: 15px; }
.toast:empty { display: none; }

.site-footer { padding-top: 8px; padding-bottom: calc(32px + env(safe-area-inset-bottom, 0px)); display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; color: var(--muted); font-size: 14px; }
.site-footer .legal-links a { color: var(--muted); }
.site-footer .copy { color: var(--muted); font-size: 13px; }
@media (max-width: 640px) {
  .modal .preview iframe { height: 60dvh; }
  .modal-actions { gap: 8px; }
  .modal-actions .grow { display: none; }
  .modal-actions .btn { flex: 1 1 auto; }
  .site-footer { flex-direction: column; align-items: flex-start; gap: 2px; padding-bottom: calc(24px + env(safe-area-inset-bottom, 0px)); }
  .site-footer .legal-links a { display: inline-flex; align-items: center; min-height: 44px; }
}
.legal { max-width: 760px; }
.legal section { margin-top: 26px; }
.legal h2 { font-size: 19px; margin-bottom: 8px; }
.legal .lines { gap: 10px; }

/* 만든 과정(/making): 표는 좁은 화면에서 줄마다 쌓고, 칸 이름을 앞에 적는다 */
.mk > p { margin-top: 8px; font-size: 17px; }
.mk > p.small { font-size: 15px; }
.mk .mk-lead { margin-top: 10px; font-size: 26px; font-weight: 750; line-height: 1.45; color: var(--brand); word-break: keep-all; text-wrap: balance; }
.mk h2 { font-size: 26px; }
.mk h3 { margin-top: 32px; font-size: 21px; }
.mk-core { list-style: none; margin-top: 8px; counter-reset: core; }
.mk-core li { display: grid; grid-template-columns: 170px minmax(0, 1fr) auto; gap: 4px 20px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line-strong); counter-increment: core; word-break: keep-all; }
.mk-core strong { font-size: 18px; font-weight: 750; color: var(--brand); }
.mk-core strong::before { content: counter(core) ". "; }
.mk-core a { display: inline-flex; align-items: center; min-height: 44px; font-weight: 650; }
.mk-table { width: 100%; border-collapse: collapse; margin-top: 14px; }
.mk-table th, .mk-table td { padding: 13px 18px 13px 0; border-top: 1px solid var(--line-strong); text-align: left; vertical-align: top; font-weight: 500; word-break: keep-all; }
.mk-table thead th { padding-top: 0; border-top: 0; color: var(--muted); font-size: 15px; white-space: nowrap; }
.mk-table tbody th { min-width: 118px; color: var(--brand); font-weight: 750; }
.mk-table tr > :last-child { padding-right: 0; }
.mk-num td:not(:last-child) { white-space: nowrap; font-size: 18px; font-weight: 700; }
.mk-table .mk-sum :is(th, td) { border-top: 2px solid var(--brand); font-weight: 750; }
.mk-log tbody th { white-space: nowrap; }
.mk-log td { width: 23%; }
.mk-measured { list-style: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px 40px; margin-top: 14px; }
.mk-measured strong { font-size: 24px; font-weight: 750; line-height: 1.35; color: var(--brand); }
.mk-measured p { margin: 4px 0 2px; }
.mk-list { margin-top: 10px; padding-left: 22px; }
.mk-list li { margin-top: 6px; }
.mk-ethics { margin: 14px 0 0; }
.mk-ethics div { display: grid; grid-template-columns: 118px minmax(0, 1fr); gap: 4px 18px; padding: 13px 0; border-top: 1px solid var(--line-strong); }
.mk-ethics dt { color: var(--brand); font-weight: 750; }
.mk-ethics dd { margin: 0; }
@media (max-width: 820px) {
  .mk .mk-lead { font-size: 21px; }
  .mk h2 { font-size: 23px; }
  .mk-measured, .mk-core li { grid-template-columns: minmax(0, 1fr); }
  .mk-table, .mk-table tbody, .mk-table tr, .mk-table th, .mk-table td { display: block; width: auto; }
  .mk-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .mk-table tr { padding: 14px 0; border-top: 1px solid var(--line-strong); }
  .mk-table tbody th, .mk-table td, .mk-table .mk-sum :is(th, td) { padding: 0; border-top: 0; }
  .mk-table tbody th { font-size: 18px; }
  .mk-table td { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 10px; margin-top: 7px; }
  .mk-table td::before { content: attr(data-label); color: var(--muted); font-size: 15px; font-weight: 500; line-height: 1.7; }
  .mk-num td:not(:last-child) { font-size: 17px; }
  .mk-ethics div { grid-template-columns: minmax(0, 1fr); }
}

/* 내 정보 탭: 탭마다 따로 채우고 저장한다 */
.seg { display: flex; gap: 8px; flex-wrap: wrap; margin: 18px 0 18px; }
.seg [role=tab] { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 8px 14px; border-radius: 14px; border: 2px solid var(--brand); background: var(--card); color: var(--brand); font-size: 16px; cursor: pointer; white-space: nowrap; }
.seg [role=tab]:hover { background: var(--brand-soft); }
.seg [role=tab][aria-selected=true] { background: var(--brand); color: var(--on-brand); }
.seg .badge { padding: 1px 8px; border-radius: 999px; font-size: 13px; line-height: 1.5; background: var(--warn-bg); color: var(--warn); }
.seg .badge.done { background: var(--ok-bg); color: var(--ok); }
.seg [aria-selected=true] .badge { background: rgba(255, 255, 255, .18); color: inherit; }
.seg-panel:focus { outline: none; }
.seg-panel:focus-visible { outline: 3px solid rgba(22, 59, 99, .32); outline-offset: 6px; border-radius: 12px; }
@media (max-width: 640px) {
  .seg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin: 14px 0 16px; }
  .seg [role=tab] { justify-content: center; gap: 4px; min-height: 44px; padding: 8px 6px; border-radius: 12px; font-size: 13px; min-width: 0; }
  .seg .badge { padding: 1px 5px; font-size: 13px; }
  .recv-list li { flex-direction: column; align-items: flex-start; gap: 8px; }
}
/* 휴대폰 폭에서는 탭 이름과 배지가 한 줄에 안 들어가 테두리 밖으로 나간다. 위아래로 놓는다 */
@media (max-width: 430px) {
  .info-tabs [role=tab] { flex-direction: column; gap: 2px; font-size: 14px; }
  .info-tabs .shape { display: none; }
}
.recv-group { border: 0; padding: 0; margin: 0; min-width: 0; }
.recv-group legend { padding: 0; }
.recv-org { color: var(--muted); }
.recv-summary > summary { cursor: pointer; color: var(--brand); font-size: 17px; min-height: 28px; }
.recv-list { list-style: none; margin-top: 12px !important; }
.recv-list li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 8px 0; border-top: 2px solid var(--line); }

/* 일정 캘린더의 달력. 이 화면에서 가장 중요한 글자는 장학금 이름과 마감이므로 본문보다 작게 쓰지 않는다 */
.mcal { font-family: var(--font); }
.mcal-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mcal-head h2 { font-size: 28px; min-width: 9ch; text-align: center; }
.mcal-head .grow { flex: 1; }
.mcal-head > .btn { min-width: 48px; min-height: 48px; font-size: 17px; }
.mcal-head > .btn.nav { padding: 0; font-size: 26px; line-height: 1; }
.mcal-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin-top: 10px; color: var(--ink); font-size: 16px; font-weight: 600; }
.mcal-legend a { color: var(--ink); text-decoration: underline; text-underline-offset: 4px; }
.mcal-toggle { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; margin-left: auto; cursor: pointer; }
.mcal-toggle input { width: 20px; height: 20px; margin: 0; accent-color: var(--brand); }
.mcal-grid { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 6px; margin-top: 8px; }
.mcal-grid th { font-weight: 700; font-size: 17px; color: var(--ink); padding: 4px 0 6px; }
.mcal-grid th.sun, .mcal-day-btn.sun .num { color: var(--no); }
/* 같은 줄의 칸은 높이가 같아야 달력으로 읽힌다. 표 칸 안의 단추를 줄 높이까지 늘린다 */
.mcal-grid tbody tr { height: 1px; }
.mcal-grid td { height: inherit; padding: 0; vertical-align: top; }
.mcal-day-btn { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 6px; width: 100%; height: 100%; min-height: 116px; padding: 8px; border-radius: 14px; border: 2px solid #EFE8DA; background: #fff; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
/* 일정이 있는 날은 칸 테두리까지 색을 줘서 빈 날 사이에서 먼저 보이게 한다 */
.mcal-day-btn.has-start { border-color: var(--ok); }
.mcal-day-btn.has-mine { border-color: var(--warn); }
.mcal-day-btn.has-end { border-color: var(--no); }
.mcal-day-btn:hover { border-color: var(--brand); }
.mcal-day-btn.out { background: transparent; border-color: transparent; color: var(--muted); }
.mcal-day-btn.out .num { opacity: .8; }
.mcal-day-btn[aria-pressed=true] { border-color: var(--brand); box-shadow: inset 0 0 0 2px var(--brand); }
.mcal-top { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
.mcal-day-btn .num { margin-right: auto; font-size: 20px; font-weight: 700; line-height: 34px; font-variant-numeric: tabular-nums; }
.mcal-day-btn.today .num { display: inline-grid; place-items: center; min-width: 34px; height: 34px; border-radius: 50%; background: var(--brand); color: var(--on-brand); }
.mcal-tag { display: inline-block; padding: 5px 9px; border-radius: 8px; background: var(--brand); color: #fff; font-size: 15px; font-weight: 800; line-height: 1.2; white-space: nowrap; }
.mcal-tag.is-end { background: var(--no); }
.mcal-tag.is-start { background: var(--ok); }
.mcal-tag.is-mine { background: var(--warn); }
.mcal-tag i { font-style: normal; }
.mcal-ev { padding: 6px 8px; border-radius: 8px; border-left: 4px solid var(--brand); background: var(--card2); font-size: 16px; font-weight: 700; line-height: 1.35; }
/* 세 줄에서 자르는 것은 안쪽 글자에 건다. 바깥 칸에 걸면 여백으로 넷째 줄이 반쯤 비쳐 보인다 */
.mcal-ev > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; word-break: keep-all; overflow-wrap: anywhere; }
@media (min-width: 1360px) { .mcal-ev { font-size: 17px; } }
/* 여덟 글자짜리 이름(청년창업농장학금)이 낱말 중간에서 끊기지 않을 폭을 남긴다 */
@media (max-width: 1279px) { .mcal-day-btn { padding: 6px; } .mcal-ev { padding: 6px; font-size: 15px; } }
.mcal-ev b { font-weight: 800; }
.mcal-ev.is-end { border-left-color: var(--no); background: var(--no-bg); }
.mcal-ev.is-start { border-left-color: var(--ok); background: var(--ok-bg); }
.mcal-ev.is-mine { border-left-color: var(--warn); background: var(--warn-bg); }
.mcal-ev.is-end b { color: var(--no); }
.mcal-ev.is-start b { color: var(--ok); }
.mcal-ev.is-mine b { color: var(--warn); }
.mcal-more { font-size: 15px; font-weight: 600; color: var(--ink); padding-left: 4px; }
/* 수업은 매일 있어서 바탕색을 주면 마감이 묻힌다. 옅은 줄과 글자로만 적고, 한 줄에 다 안 들어가면 강의실을 아랫줄로 내린다 */
.mcal-class { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 6px; min-width: 0; font-size: 14px; line-height: 1.4; padding: 0 6px; border-left: 3px solid #C9D8CE; color: var(--muted); }
.mcal-class b, .mcal-class i { max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: inherit; font-style: normal; }
.mcal-class b { font-weight: 500; }
.mcal-class i { color: var(--muted); }
.mcal-line { display: none; width: 18px; height: 4px; border-radius: 2px; background: #6F9A80; }
/* 휴대폰과 태블릿: 칸이 좁아 이름이 낱말 중간에서 끊기므로 칸에는 "마감·시작"만 크게 적고, 이름은 바로 아래 목록에 적는다 */
.mcal-agenda { display: none; list-style: none; margin: 14px 0 0; padding: 0; }
.mcal-agenda button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 8px 4px; border: 0; border-top: 2px solid var(--line); background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; }
.mcal-agenda .d { flex: 0 0 auto; min-width: 4.6em; font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums; }
.mcal-agenda .t { flex: 1; min-width: 0; font-size: 17px; font-weight: 700; line-height: 1.35; word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance; }
.mcal-agenda .past { color: var(--muted); }
.mcal-agenda .past .mcal-tag { background: #55657A; }
@media (max-width: 1180px) {
  .mcal-head { gap: 8px; }
  .mcal-head h2 { font-size: 22px; min-width: 0; flex: 1; }
  .mcal-head .grow { display: none; }
  .mcal-grid { border-spacing: 3px; }
  .mcal-grid th { font-size: 16px; padding: 2px 0 4px; }
  .mcal-day-btn { min-height: 66px; padding: 4px 0; gap: 3px; border-radius: 10px; align-items: center; }
  .mcal-top { flex-direction: column; flex-wrap: nowrap; gap: 2px; }
  .mcal-day-btn .num { margin: 0; font-size: 18px; line-height: 28px; }
  .mcal-day-btn.today .num { min-width: 28px; height: 28px; }
  .mcal-top .mcal-tag { padding: 3px; border-radius: 6px; font-size: 13px; }
  .mcal-top .mcal-tag i, .mcal-ev, .mcal-more, .mcal-day-btn .mcal-class { display: none; }
  .mcal-line { display: block; }
  .mcal-agenda { display: block; }
}
@media (min-width: 641px) and (max-width: 1180px) {
  .mcal-day-btn { min-height: 80px; }
  .mcal-day-btn .num { font-size: 20px; }
  .mcal-top .mcal-tag { padding: 4px 9px; font-size: 15px; }
}
@media (max-width: 640px) {
  .card.mcal { padding: 16px 10px; }
  .mcal-day-head { gap: 6px; }
  .mcal-day-head h3 { width: 100%; }
  .mcal-day-head .grow { display: none; }
  .mcal-day-head .btn { flex: 1 1 auto; }
  .mcal-day li .t { flex: 1 1 100%; }
}
.mcal-day { margin-top: 16px; padding-top: 16px; border-top: 2px solid var(--line); }
.mcal-day-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.mcal-day h3 { font-size: 22px; }
.mcal-day ul { list-style: none; margin-top: 8px; }
.mcal-day li { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; padding: 12px 0; border-top: 2px solid var(--line); }
.mcal-day li:first-child { border-top: 0; }
.mcal-day .t { flex: 1 1 220px; color: var(--ink); font-size: 17px; font-weight: 600; }
.mcal-day .when { color: var(--muted); font-size: 15px; font-weight: 500; }
.mcal-day .memo { display: block; color: var(--muted); font-size: 15px; font-weight: 500; white-space: pre-line; }
.mcal-day .tag.lesson { background: #DCE8DF; color: var(--ink); }
.mcal-mine li .tag.mine { background: var(--warn-bg); color: var(--warn); }
.mcal-lessons .at { color: var(--ink); font-variant-numeric: tabular-nums; }
.mcal-lessons .room { color: var(--muted); }
.mcal-lessons-more { padding: 4px 0 10px; border-bottom: 2px solid var(--line); }
.mcal-lessons-more a { display: inline-flex; align-items: center; min-height: 44px; color: var(--ink); text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 640px) {
  .pick-list li { flex-wrap: wrap; gap: 8px; }
  .pick-list .t { flex: 1 1 100%; }
}
/* 로그인: 그림 하나, 한 줄 설명, 공식 마크가 붙은 버튼 두 개. 카카오·구글 버튼 색은 두 회사 규정값이라 바꾸지 않는다 */
.site[data-screen=login] .page-head { max-width: none; text-align: center; }
.lg { display: flex; flex-direction: column; align-items: stretch; gap: 10px; max-width: 440px; margin: 8px auto 0; padding: 28px; border-radius: 24px; background: var(--card); border: 2px solid var(--line-strong); text-align: center; }
.lg-art { align-self: center; width: 148px; height: auto; margin-top: -4px; }
.lg h2 { font-size: 26px; }
.lg-lead { margin-bottom: 10px; color: var(--muted); text-wrap: balance; }
/* .site button가 글꼴을 덮어쓰므로 .site를 붙인다 */
.site .lg-btn { position: relative; display: flex; align-items: center; justify-content: center; width: 100%; min-height: 54px; padding: 0 52px; border-radius: 12px; font-size: 17px; font-weight: 700; cursor: pointer; }
.lg-btn:disabled { opacity: .6; cursor: default; }
.lg-mark { position: absolute; left: 20px; top: 50%; width: 21px; height: 21px; transform: translateY(-50%); }
.lg-kakao { border: 0; background: #FEE500; color: rgba(0, 0, 0, .85); }
.lg-kakao:hover:not(:disabled) { background: #F5DC00; }
.lg-google { border: 1px solid #747775; background: #fff; color: #1F1F1F; }
.lg-google:hover:not(:disabled) { background: #F7F8F8; }
.lg-look { padding: 0 16px; border: 2px solid var(--brand); background: transparent; color: var(--brand); }
.lg-look:hover:not(:disabled) { background: var(--brand-soft); }
.lg-safe { margin-top: 2px; color: var(--muted); font-size: 14px; }
.lg-or { display: flex; align-items: center; gap: 12px; margin: 8px 0 2px; color: var(--muted); font-size: 14px; }
.lg-or::before, .lg-or::after { content: ""; flex: 1; height: 2px; background: var(--line); }
.lg-error { padding: 12px 14px; border-radius: 12px; background: var(--no-bg); color: var(--no); font-weight: 600; }
.lg-done { color: var(--ok); font-weight: 700; }
.site .lg-out, .site .lg-leave { align-self: center; min-height: 44px; color: var(--muted); }
.lg-confirm, .lg-delete { display: grid; gap: 10px; margin-top: 6px; padding: 16px; border-radius: 14px; background: var(--card2); }
.lg-delete { background: var(--no-bg); text-align: left; }
.lg-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
@media (max-width: 640px) { .lg { padding: 20px 18px 24px; border-radius: 20px; } .lg-art { width: 128px; } .lg h2 { font-size: 23px; } }

/* 휴대폰 캘린더에서도 보기: 쓰는 캘린더를 고르면 그 순서만 그림과 함께 보여 준다 */
.cs { margin-top: 16px; padding: 20px; border-radius: 16px; background: var(--card2); border: 2px solid var(--line); scroll-margin-top: 16px; }
.cs h3 { font-size: 20px; }
.cs-lead { margin-top: 4px; color: var(--muted); }
.cs-alert { display: grid; justify-items: start; gap: 10px; margin-top: 14px; }
.cs-alert .cs-note { margin-top: 0; }
.cs-apps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 14px; max-width: 560px; }
.cs-app { display: grid; align-content: start; justify-items: center; gap: 2px; padding: 12px 6px; border-radius: 14px; border: 2px solid var(--line); background: #fff; color: var(--ink); cursor: pointer; }
.cs-app:hover { border-color: var(--brand); }
.cs-app[aria-pressed=true] { border-color: var(--brand); box-shadow: inset 0 0 0 1px var(--brand); }
/* 휴대폰에서 늘 보는 진짜 앱 아이콘. 흰 아이콘이 흰 칸에 묻히지 않게 옅은 그림자를 준다 */
.cs-app img { width: 56px; height: 56px; margin-bottom: 6px; filter: drop-shadow(0 1px 2px rgba(16, 42, 70, .32)); }
.cs-app b { font-size: 16px; font-weight: 800; }
.cs-app span { font-size: 13px; color: var(--muted); }
.cs-msg:not(:empty) { margin-top: 14px; padding: 12px 14px; border-radius: 12px; border: 2px solid var(--line); font-weight: 600; }
.cs-msg.ok { background: var(--ok-bg); border-color: var(--ok); color: var(--ok); }
.cs-msg.err { background: var(--no-bg); border-color: var(--no); color: var(--no); overflow-wrap: anywhere; }
.cs-note { margin-top: 14px; padding: 12px 14px; border-radius: 12px; background: var(--warn-bg); color: var(--warn); font-weight: 600; }
/* 카카오톡 같은 앱 안에서 열었을 때만 보이는 안내 */
.cs-note.out { display: grid; justify-items: start; gap: 10px; text-align: left; }
.lg .cs-note.out { margin-top: 0; }
.cs-steps { display: grid; gap: 12px; margin-top: 14px; padding: 0; list-style: none; }
.cs-steps > li { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 16px; border-radius: 14px; background: #fff; }
.cs-steps > li.now { box-shadow: 0 0 0 3px #F2A136; }
.cs-steps h4 { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--ink); font-family: var(--font-body); font-size: 17px; font-weight: 800; line-height: 1.35; }
.cs-steps h4 span { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 50%; background: var(--brand); color: var(--on-brand); font-size: 14px; }
.cs-steps p { color: var(--muted); font-size: 15px; }
.site .cs-go { width: 100%; min-height: 52px; margin-top: 6px; font-size: 17px; }
.cs-help { margin-top: 12px; border-top: 2px solid var(--line); }
.cs-help summary { min-height: 44px; padding-top: 12px; font-weight: 700; cursor: pointer; }
.cs-help dl { margin: 4px 0 0; }
.cs-help dt { margin-top: 10px; font-weight: 700; }
.cs-help dt:first-child { margin-top: 0; }
.cs-help dd { margin: 2px 0 0; color: var(--muted); }
.cs-help > p { margin-top: 4px; color: var(--muted); }
.site .cs-link { min-height: 32px; padding: 0; border: 0; background: none; color: var(--ink); font-weight: 700; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
.cs-btns { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 10px; }
.cs-mine { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 12px; }
.cs-linked { margin-top: 14px; padding: 16px; border-radius: 14px; background: #fff; }
@media (min-width: 900px) { .cs-steps { grid-template-columns: repeat(3, minmax(0, 1fr)); } .cs-steps .pf, .cs-steps .pf-qr { margin-top: auto; } }
@media (max-width: 640px) { .cs { padding: 16px 14px; } .cs-steps > li { padding: 14px; } }

/* 안내 그림: 실제 화면에서 누를 곳만 남겨 그렸다. 주황 테두리가 누를 곳이다 */
.pf { display: flex; flex-direction: column; gap: 8px; width: 100%; max-width: 300px; height: 136px; margin-top: 6px; padding: 14px 12px 0; overflow: hidden; border: 3px solid #8593A3; border-bottom: 0; border-radius: 24px 24px 0 0; background: #EEF1F4; color: var(--ink); font-size: 14px; line-height: 1.35; }
.pf-bottom { justify-content: flex-end; padding: 0 12px 10px; border: 3px solid #8593A3; border-top: 0; border-radius: 0 0 24px 24px; }
.pf-tap { border-radius: 10px; box-shadow: 0 0 0 3px #F2A136; font-weight: 800; }
.pf-url { padding: 5px 12px; border-radius: 999px; background: #DDE2E8; color: var(--muted); font-size: 13px; }
.pf-banner { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px; border-radius: 14px; background: #fff; box-shadow: 0 2px 8px rgba(16, 42, 70, .16); font-weight: 600; }
.pf-banner .pf-tap, .pf-snack .pf-tap { flex: none; padding: 5px 12px; }
.pf-snack { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 12px; border-radius: 18px; background: #4A4F57; color: #fff; }
.pf-snack .pf-tap { background: #6A707A; border-radius: 999px; }
.pf-nav { display: flex; justify-content: space-around; padding: 4px 30px 0; }
.pf-nav i { width: 14px; height: 14px; border: 2px solid #8593A3; border-radius: 5px; }
.pf-title { font-size: 16px; font-weight: 800; }
.pf-list { overflow: hidden; border-radius: 14px; background: #fff; }
.pf-list:has(.pf-tap) { overflow: visible; }
.pf-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; font-weight: 700; }
.pf-row i { display: block; color: var(--muted); font-size: 13px; font-style: normal; font-weight: 500; }
.pf-save { align-self: stretch; padding: 9px; background: #fff; text-align: center; font-size: 16px; }
.pf-alert { margin-top: 4px; padding: 14px 12px 12px; border-radius: 16px; background: #fff; text-align: center; font-weight: 800; }
.pf-alert > div { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
.pf-alert > div > * { padding: 8px 0; border-radius: 10px; background: #EEF1F4; font-weight: 700; }
.pf-alert .pf-tap { background: #2F6FD6; color: #fff; }
.pf-face { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: #A9C2B2; font-style: normal; font-size: 13px; }
.pf-week { display: grid; grid-template-columns: repeat(5, 1fr); text-align: center; font-weight: 600; }
.pf-week span { padding: 3px 0; }
.pf-week .on { justify-self: center; width: 28px; border-radius: 50%; background: var(--brand); color: #fff; }
.pf-event { padding: 7px 10px; border-radius: 8px; border-left: 4px solid var(--no); background: var(--no-bg); font-weight: 700; }
.pf-switch { position: relative; width: 40px; height: 24px; border-radius: 999px; background: #3E7BEA; }
.pf-switch::after { content: ""; position: absolute; right: 3px; top: 3px; width: 18px; height: 18px; border-radius: 50%; background: #fff; }
.pf-qr { display: block; width: 150px; height: 150px; margin-top: 6px; border: 2px solid var(--line); border-radius: 12px; }

.pick-list { list-style: none; margin: 12px 0 0; padding: 0; max-height: min(52vh, 460px); overflow: auto; }
.pick-list li { display: flex; align-items: center; gap: 10px; padding: 10px 0; border-top: 2px solid var(--line); }
.pick-list li:first-child { border-top: 0; }
.pick-list .t { flex: 1; min-width: 0; }
.pub-matches { margin-top: 12px; padding: 12px 14px; border-radius: 14px; background: var(--card2); border: 2px solid var(--line); }
.pub-matches h4 { margin: 0 0 6px; }
.pub-matches ul { list-style: none; margin: 0; padding: 0; }
.pub-matches li { padding: 10px 0; border-top: 2px solid var(--line); }
.pub-matches li:first-child { border-top: 0; padding-top: 4px; }
.pub-matches .t { margin: 0; }
.mj-edit { margin-top: 18px; padding-top: 14px; border-top: 2px solid var(--line); }
.mj-edit h3 { margin: 14px 0 8px; font-size: 17px; }
.mj-add { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
/* 바로 위 안내 글과 붙어 한 문단처럼 보이지 않게 한다 */
.field + .mj-add { margin-top: 12px; }
.mj-add .field { min-width: 0; }
.mj-add .grow { flex: 1 1 200px; }
.mj-list { list-style: none; margin: 8px 0; padding: 0; }
.mj-list li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 0; border-top: 2px solid var(--line); }
.mj-list li:first-child { border-top: 0; }
.mj-list li > span:first-child { flex: 1 1 140px; min-width: 0; overflow-wrap: anywhere; }
.mj-list .tag { white-space: normal; }
/* 휴대폰: 이름이 한 줄을 다 쓰고, 등급과 "빼기"는 그 아래 양 끝에 나란히 둔다 */
@media (max-width: 640px) { .mj-edit .mj-list li > span:first-child { flex-basis: 100%; } .mj-edit .mj-list li > .btn { margin-left: auto; } }
.mj-worth { display: flex; flex-wrap: wrap; gap: 6px; }
.mj-similar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 10px; }
.mj-similar > .meta { flex-basis: 100%; }
.mj-panel { margin-top: 12px; padding: 12px 14px; border-radius: 14px; background: var(--card2); border: 2px solid var(--line); }
.mj-panel h4 { margin: 0 0 6px; }
.mj-total { margin: 8px 0 4px; }
.mj-guide { margin-top: 10px; }
.mj-guide h5 { margin: 12px 0 4px; font-size: 15px; }
.mj-guide ul, .mj-guide ol { margin: 0; padding-left: 20px; }
.mj-guide:not(.sub-helper) :is(ul, ol) { display: grid; gap: 6px; }
.mj-guide:not(.sub-helper) > ul + p { margin-top: 12px; }
.mj-unknown { color: var(--warn); }
.mj-ways { margin: 4px 0 6px; padding-left: 20px; }
.sub-copy { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 6px 0; }
.sub-copy .meta { flex: 0 0 64px; }
.sub-copy code { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; padding: 6px 10px; border-radius: 10px; background: var(--surface, #fff); border: 2px solid var(--line); font-size: 14px; }
@media (max-width: 640px) {
  .sub-copy .meta { flex: 1 1 100%; }
  .sub-copy code { flex: 1 1 0; }
}
.sub-uploads { display: flex; flex-wrap: wrap; gap: 8px; margin: 6px 0; }
.sub-order li > :nth-child(2) { flex: 0 1 200px; min-width: 150px; }
.sub-helper .btn.primary { margin-top: 10px; white-space: normal; }
.id-box { margin-top: 16px; padding-top: 12px; border-top: 2px solid var(--line); }
.id-box summary { cursor: pointer; font-weight: 700; }
.pub-matches .sch-amount { margin: 4px 0 2px; }
.pub-matches .actions { margin-top: 6px; }
.pub-wait { margin-top: 10px; }
.modal-actions .grow { flex: 1; }

/* 관리자 화면: 공고 관리(/admin)와 개발자 대시보드(/dev) */
.admin-wrap { display: flex; flex-direction: column; gap: 16px; }
.admin-role-bar { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.admin-list { display: flex; flex-direction: column; gap: 14px; }
.admin-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.admin-card-head h2 { font-size: 21px; }
.admin-card { display: flex; flex-direction: column; gap: 10px; }
.admin-card.flagged { border-color: var(--no); }
.admin-form-stack { display: flex; flex-direction: column; gap: 12px; }
.admin-span-2 { grid-column: 1 / -1; }
.admin-compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.admin-compare-box { padding: 12px 14px; border-radius: 14px; border: 2px solid var(--line); background: var(--card2); display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.admin-compare-box h4 { margin: 0; font-size: 15px; }
.admin-quote { margin: 0; padding: 8px 10px; border-left: 3px solid var(--brand); background: var(--surface, #fff); border-radius: 6px; font-size: 14px; white-space: pre-wrap; overflow-wrap: anywhere; }
.admin-reasons { margin: 0; padding-left: 18px; color: var(--no); font-size: 14px; }
.admin-sub-details { border: 2px solid var(--line); border-radius: 12px; padding: 10px 12px; background: var(--card2); }
.admin-sub-details > summary { cursor: pointer; font-weight: 700; min-height: 28px; }
.admin-target-checks { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
.admin-check { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; font-size: 15px; min-height: 36px; }
.admin-check input[type=checkbox] { width: 18px; height: 18px; }
.admin-msg { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 14px; border-radius: 12px; font-size: 14px; border: 2px solid var(--line); }
.admin-msg.ok { background: var(--ok-bg); border-color: var(--ok); color: var(--ok); }
.admin-msg.err { background: var(--no-bg); border-color: var(--no); color: var(--no); }
.admin-filter-card { display: flex; flex-direction: column; gap: 10px; }
.admin-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin-top: 10px; }
.admin-stats > div { padding: 12px; border-radius: 14px; border: 2px solid var(--line); background: var(--card2); display: flex; flex-direction: column; gap: 2px; }
.admin-stats strong { font-size: 20px; color: var(--ink); }
.admin-stats span { font-size: 13px; color: var(--muted); }
.admin-inline-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin: 12px 0; }
.admin-inline-form .field { flex: 1 1 200px; min-width: 0; }
.admin-simple-list { list-style: none; margin: 10px 0 0; padding: 0; }
.admin-simple-list li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 0; border-top: 2px solid var(--line); }
.admin-simple-list li:first-child { border-top: 0; }
@media (max-width: 640px) {
  .admin-role-bar { flex-direction: column; }
  .admin-card-head h2 { font-size: 19px; }
  .admin-compare { grid-template-columns: minmax(0, 1fr); }
  .admin-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .admin-simple-list li { flex-direction: column; align-items: flex-start; }
  .admin-inline-form .field { flex: 1 1 100%; }
  .admin-span-2 { grid-column: auto; }
}

/* 공지 도우미(/admin): 왼쪽은 공지와 빠진 내용, 오른쪽은 그 공지로 만든 결과 */
.nh { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; align-items: start; }
.nh-col { min-width: 0; }
.nh-form { margin-top: 14px; }
.nh .nh-text { font-size: 16px; line-height: 1.75; field-sizing: content; min-height: 200px; max-height: 60vh; }
.nh-msg { margin-top: 12px; }
.nh-meter { height: 12px; margin: 12px 0 4px; border-radius: 6px; background: linear-gradient(var(--brand), var(--brand)) 0 / calc(100% * var(--v)) 100% no-repeat var(--brand-soft); }
.nh-asks { list-style: none; margin: 0; padding: 0; }
.nh-asks li { display: flex; align-items: center; justify-content: space-between; gap: 10px 14px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.nh-asks li > div { min-width: 0; }
.nh-asks strong { display: block; font-weight: 400; font-size: 17px; line-height: 1.4; }
.nh-asks .btn { flex: none; }
.nh-all { margin-top: 12px; }
.nh-found { list-style: none; margin: 0; padding: 0; }
.nh-found li { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 10px; padding: 7px 0; border-top: 1px solid var(--line); font-size: 15px; }
.nh-found b { font-weight: 400; color: var(--muted); }
.nh-found span { overflow-wrap: anywhere; }
.nh-preview { margin-top: 14px; padding: 16px; border-radius: 16px; border: 2px solid var(--line); background: var(--card2); }
.nh-preview h3 { margin: 8px 0 10px; font-size: 19px; line-height: 1.35; overflow-wrap: anywhere; }
.nh-preview dl { margin: 0; display: grid; gap: 6px; }
.nh-preview dl > div { display: grid; grid-template-columns: 44px minmax(0, 1fr); gap: 10px; }
.nh-preview dt { color: var(--muted); }
.nh-preview dd { margin: 0; overflow-wrap: anywhere; }
.nh-preview dd.none { color: var(--warn); }
.nh-students { list-style: none; margin: 6px 0 0; padding: 0; }
.nh-students li { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 12px 0; border-bottom: 1px solid var(--line); }
.nh-students b { font-weight: 400; }
.nh-students p { margin-top: 2px; font-size: 15px; color: var(--muted); }
.nh-students .tag { flex: none; }
.nh-publish { margin-top: 14px; }
.nh-publish .row { margin-top: 10px; }
.nh-done { color: var(--ok); }
.nh-message { margin-top: 12px; padding: 14px 16px; border-radius: 14px; border: 2px solid var(--line); background: var(--card2); white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.65; }
.nh-faq-head { margin-top: 20px; }
.nh-faq-head h3 { font-size: 17px; }
.nh-faqs { margin: 4px 0 0; }
.nh-faqs > div { padding: 10px 0; border-top: 1px solid var(--line); }
.nh-faqs > div:first-child { border-top: 0; }
.nh-faqs dd { margin: 2px 0 0; color: var(--muted); overflow-wrap: anywhere; }
@media (max-width: 960px) { .nh { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 640px) {
  .nh-asks li { flex-direction: column; align-items: stretch; }
  .nh-all { width: 100%; }
  .nh-publish .btn { flex: 1 1 100%; }
}
@media (forced-colors: active) { .nh-meter { forced-color-adjust: none; } }

/* 개발자 대시보드(/dev). 크기를 견주는 막대는 남색 한 가지만 쓰고 숫자를 막대 끝에 붙인다. --v는 0~1 비율 */
.dv-tabs { margin: 0; }
.wc-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin: 14px 0 12px; }
.wc-form .field { flex: 1 1 260px; min-width: 0; }
.wc-answer { font-size: 18px; line-height: 1.7; white-space: pre-line; overflow-wrap: anywhere; }
.admin-card > .btn { align-self: flex-start; }
.wc-pieces { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.wc-piece { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 14px 16px; border: 1px solid var(--line-strong); border-radius: 12px; }
.wc-piece h4 { font-size: 16px; }
.wc-sources { display: grid; gap: 4px; margin: 0; padding-left: 20px; font-size: 15px; overflow-wrap: anywhere; }
.wiki-text { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; font-size: 16px; line-height: 1.7; overflow-wrap: anywhere; }
.wiki-text ul, .wiki-text ol { display: grid; gap: 4px; margin: 0; padding-left: 22px; }
.wiki-table { overflow-x: auto; }
.wiki-table table { border-collapse: collapse; min-width: 100%; }
.wiki-table th, .wiki-table td { padding: 8px 14px 8px 0; border-top: 1px solid var(--line); text-align: left; vertical-align: top; font-weight: 400; }
.wiki-table th { border-top: 0; color: var(--muted); font-size: 14px; }
/* 왼쪽: 방문자 → 관심 화면, 오른쪽: 확인할 것 → 어떤 사람들. 좁으면 한 줄로 쌓고 확인할 것을 방문자 바로 뒤로 올린다 */
.dv-home { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 0 16px; align-items: start; }
.dv-todos .admin-simple-list { margin-top: 4px; }
.dv-todos .admin-simple-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 2px 8px; }
.dv-todos .admin-simple-list b { font-weight: 400; }
.dv-todos .admin-simple-list .meta { grid-column: 1 / 3; }
.dv-todos .admin-simple-list .btn { grid-column: 3; grid-row: 1 / 3; }
.dv-figures { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 40px; margin: 14px 0 10px; }
.dv-figures strong { display: block; font-size: 28px; font-weight: 400; line-height: 1.15; color: var(--ink); }
.dv-figures span { color: var(--muted); font-size: 15px; }
.dv-figures .dv-hero strong { font-size: 56px; color: var(--brand); }
.dv-days { list-style: none; display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); height: 190px; margin: 14px 0 34px; padding: 0; }
.dv-days li { position: relative; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; min-width: 0; padding: 26px 2px 0; border-bottom: 2px solid var(--line-strong); }
.dv-days i { width: min(24px, 100%); height: calc(100% * var(--v)); border-radius: 4px 4px 0 0; background: var(--brand); }
.dv-days .today i { background: var(--card); border: 2px solid var(--brand); border-bottom: 0; }
.dv-days b { font-weight: 400; font-size: 15px; line-height: 1.3; color: var(--ink); margin-top: -20px; }
.dv-days span { position: absolute; top: calc(100% + 6px); font-size: 13px; color: var(--muted); white-space: nowrap; }
.dv-days li:first-child span { left: 0; }
.dv-days li:last-child span { right: 0; }
.dv-days li:hover::before { content: ""; position: absolute; inset: 0 0 -2px; background: var(--brand); opacity: .07; }
.dv-days li:hover::after { content: attr(data-tip); position: absolute; bottom: calc(100% - 22px); z-index: 2; padding: 3px 9px; border-radius: 8px; background: var(--brand); color: var(--on-brand); font-size: 14px; white-space: nowrap; pointer-events: none; }
.dv-days li:nth-child(-n+3):hover::after { left: 0; }
.dv-days li:nth-last-child(-n+3):hover::after { right: 0; }
.dv-more > summary { display: inline-flex; align-items: center; min-height: 44px; color: var(--brand); cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.dv-bar { display: flex; align-items: center; gap: 8px; }
.dv-bar i { flex: none; width: max(2px, calc((100% - 72px) * var(--v))); height: 14px; border-radius: 0 4px 4px 0; background: var(--brand); }
.dv-bar b { font-weight: 400; color: var(--ink); white-space: nowrap; }
.dv-table { width: 100%; border-collapse: collapse; margin-top: 12px; }
.dv-table th, .dv-table td { padding: 9px 14px 9px 0; border-top: 1px solid var(--line); font-weight: 400; text-align: left; vertical-align: middle; }
.dv-table thead th { padding-top: 0; border-top: 0; color: var(--muted); font-size: 14px; }
.dv-interest th[scope=row] { width: 30%; }
.dv-interest td:last-child, .dv-interest thead th:last-child { width: 1%; padding-right: 0; white-space: nowrap; }
.dv-who section { margin-top: 18px; }
.dv-who h3 { font-size: 16px; }
.dv-shares { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 6px; }
.dv-shares li { display: grid; grid-template-columns: 104px minmax(0, 1fr); align-items: center; gap: 10px; }
.dv-shares li > span:first-child { overflow-wrap: anywhere; line-height: 1.35; }
.dv-data td:last-child { padding-right: 0; text-align: right; }
.dv-data .dv-group th { padding: 20px 0 8px; border-top: 0; color: var(--muted); font-size: 15px; }
.dv-data .dv-group b { font-weight: 400; color: var(--brand); font-size: 17px; margin-right: 8px; }
.dv-meter { height: 12px; margin: 16px 0 12px; border-radius: 6px; background: linear-gradient(var(--brand), var(--brand)) 0 / calc(100% * var(--v)) 100% no-repeat var(--brand-soft); }
.dv-meter.high { background-image: linear-gradient(var(--warn), var(--warn)); }
.dv-meter.full { background-image: linear-gradient(var(--no), var(--no)); }
.dv-table code, .admin-simple-list code { font-size: 14px; color: var(--muted); overflow-wrap: anywhere; }
@media (max-width: 960px) {
  .dv-home { display: flex; flex-direction: column; }
  .dv-home > div { display: contents; }
  .dv-home .card { width: 100%; }
  .dv-interest, .dv-who { order: 1; }
}
@media (max-width: 640px) {
  .dv-figures { gap: 8px 26px; }
  .dv-figures strong { font-size: 24px; }
  .dv-figures .dv-hero { flex: 1 0 100%; }
  .dv-figures .dv-hero strong { font-size: 48px; }
  .dv-days { height: 160px; }
  .dv-todos .admin-simple-list li { align-items: center; }
  /* 표를 줄마다 쌓는다: 이름과 상태(또는 머문 시간)가 한 줄, 막대와 설명은 그 아래 */
  .dv-interest thead, .dv-data thead { display: none; }
  .dv-interest tr, .dv-data tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; padding: 10px 0; border-top: 1px solid var(--line); }
  .dv-interest th[scope=row], .dv-interest td, .dv-interest td:last-child, .dv-data th, .dv-data td { width: auto; padding: 0; border: 0; }
  .dv-interest td:nth-child(2) { grid-row: 2; grid-column: 1 / 3; }
  .dv-interest td:last-child { color: var(--muted); font-size: 15px; }
  .dv-interest td:last-child::before { content: "평균 "; }
  .dv-data td:nth-child(2) { text-align: right; }
  .dv-data td:nth-child(3) { color: var(--muted); font-size: 15px; align-self: center; }
  .dv-data td:empty { display: none; }
  .dv-data .dv-group { display: block; border-top: 0; padding: 14px 0 0; }
  .dv-data .dv-group b { display: block; }
}
@media (forced-colors: active) { .dv-days i, .dv-bar i, .dv-meter { forced-color-adjust: none; } }

/* 온통청년 청년정책·지원금 섹션 */
.yp-section { display: flex; flex-direction: column; gap: 12px; }
.yp-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.yp-head h2 { margin: 0 0 4px; font-size: 20px; }
.yp-hint { margin: 0; padding: 8px 12px; border-radius: 12px; background: var(--brand-soft); color: var(--brand); font-size: 14px; }
.yp-controls { display: flex; flex-direction: column; gap: 10px; }
.yp-pills, .yp-subfilters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.yp-search { flex: 1 1 200px; min-height: 44px; padding: 8px 12px; border: 2px solid var(--line); border-radius: 12px; background: #fff; color: var(--ink); font-size: 15px; }
.yp-grid { list-style: none; margin: 4px 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.yp-card { display: flex; flex-direction: column; gap: 6px; padding: 16px; border: 2px solid var(--line); border-radius: 16px; background: var(--card2); }
.yp-card h3 { margin: 2px 0 0; font-size: 17px; line-height: 1.35; color: var(--ink); }
.yp-desc { margin: 2px 0 0; font-size: 14px; line-height: 1.5; color: var(--ink); }
:is(.yp-card, .yp-detail) .tags { display: flex; flex-wrap: wrap; gap: 6px; }
.yp-detail { display: flex; flex-direction: column; gap: 10px; }
.yp-detail-block { padding: 12px 14px; border-radius: 12px; background: var(--card2); border: 2px solid var(--line); }
.yp-detail-block h3 { margin: 0 0 4px; font-size: 15px; color: var(--brand); }
.yp-detail-block p { margin: 0; font-size: 14px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .yp-desc { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
  .yp-grid { grid-template-columns: minmax(0, 1fr); }
  .yp-search { flex: 1 1 100%; }
}

/* 원-인풋 프로필 연동 안내 바 */
.info-uses { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; padding: 10px 14px; margin-bottom: 14px; border-radius: 14px; background: var(--brand-soft); color: var(--brand); font-size: 14px; }
.info-uses strong { font-weight: 400; color: var(--ink); }
.info-uses .u-chip { padding: 2px 9px; border-radius: 999px; background: #fff; border: 1px solid var(--line-strong); color: var(--brand); font-size: 13px; }
.info-career-box { margin-top: 18px; padding-top: 16px; border-top: 2px dashed var(--line-strong); }
.info-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }

/* 움직임: 바뀐 내용만 짧게 */
@media (prefers-reduced-motion: no-preference) {
  .enter { animation: enter .42s cubic-bezier(.22, .8, .22, 1) both; }
  .enter-late { animation: enter .42s .08s cubic-bezier(.22, .8, .22, 1) both; }
  @keyframes enter { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
}
`;
