/** 앱에는 위에 제목과 뒤로 단추, 아래에 탭이 있다. 웹의 머리말·꼬리말과 겹치는 것을 감춘다 */
export const APP_CSS = `
.in-app :is(.site-header, .site-footer, .skip, .bgdeco, .page-head h1, .z-skip, .z-jhead, .z-own > div, .z-mouse-only) { display: none !important; }
.in-app .main { padding-top: 14px; padding-bottom: 28px; }
.in-app .page-head { margin-bottom: 12px; }
.in-app .zip.z-jobspage, .in-app .zip.z-mypage { min-height: 0; }
.in-app .zip .z-jmain { padding-top: 14px; }
.in-app .zip .z-own { padding-top: 14px; padding-bottom: 28px; font-size: 15px; }
.in-app .zip .z-pane { min-height: 0; border-radius: 24px; }
.in-app .app-my { padding: 14px 14px 28px; display: grid; gap: 14px; }
.in-app .app-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 5px; border-radius: 16px; background: #fff; }
.in-app .app-seg button { min-height: 46px; border: 0; border-radius: 12px; background: none; color: inherit; font: inherit; font-weight: 750; }
.in-app .app-seg button[aria-pressed="true"] { background: var(--navy, #163B63); color: #fff; }
.in-app .app-more { display: grid; gap: 18px; }
.in-app .app-failed { min-height: 60vh; display: grid; place-content: center; justify-items: center; gap: 14px; padding: 24px; text-align: center; }
.in-app { word-break: keep-all; overflow-wrap: anywhere; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; }
`;
