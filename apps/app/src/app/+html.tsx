import { ScrollViewStyleReset, useServerDocumentContext } from "expo-router/html";
import type { ReactNode } from "react";

/**
 * 웹 정적 렌더링용 HTML 껍데기.
 * Expo Router의 headNodes·bodyNodes(CSS·하이드레이션 스크립트)를 그대로 넘겨야
 * 미리 그린 HTML과 앱이 정상적으로 이어진다.
 */

const APP_TITLE = "KGU 캘린더";
const APP_DESCRIPTION =
  "경기대학교 학생을 위한 장학금·비교과·세금 일정 캘린더. 지금은 화면 뼈대 단계입니다.";

const GLOBAL_CSS = `
:root {
  color-scheme: light;
}
html,
body {
  background-color: #F5F1E8;
}
body {
  margin: 0;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  word-break: keep-all;
  overflow-wrap: break-word;
}
::selection {
  background-color: #F2B33D;
  color: #101828;
}
a,
button,
[role="button"],
[role="link"] {
  cursor: pointer;
}
button:focus-visible,
a:focus-visible,
[role="button"]:focus-visible,
[role="link"]:focus-visible,
[tabindex]:focus-visible {
  outline: 3px solid #1B4DE4;
  outline-offset: 3px;
}
@media (forced-colors: active) {
  button:focus-visible,
  a:focus-visible,
  [role="button"]:focus-visible,
  [role="link"]:focus-visible,
  [tabindex]:focus-visible {
    outline: 3px solid Highlight;
  }
}
h1,
h2,
h3,
[role="heading"] {
  text-wrap: balance;
}
[role="heading"][tabindex="-1"]:focus-visible {
  outline: none;
}
@media (prefers-reduced-motion: no-preference) {
  a,
  button,
  [role="button"],
  [role="link"] {
    transition:
      background-color 160ms ease,
      border-color 160ms ease,
      color 160ms ease;
  }
}
`;

export default function Root({ children }: { children: ReactNode }) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } =
    useServerDocumentContext();

  return (
    <html {...htmlAttributes} lang="ko">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <title>{APP_TITLE}</title>
        <meta name="description" content={APP_DESCRIPTION} />
        <meta name="color-scheme" content="light" />
        <meta name="theme-color" content="#F5F1E8" />
        <meta name="referrer" content="no-referrer" />
        <meta property="og:title" content={APP_TITLE} />
        <meta property="og:description" content={APP_DESCRIPTION} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={APP_TITLE} />
        <meta property="og:locale" content="ko_KR" />
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />

        <ScrollViewStyleReset />
        {headNodes}
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS }} />
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
