import { useServerDocumentContext } from "expo-router/html";
import type { ReactNode } from "react";

import { HOME_META, SITE_NAME } from "@/content/screens";
import { DEMO_TAP_SCRIPT } from "@/lib/demo-tap";
import { SITE_CSS } from "@/theme/site-css";
import { colors, fonts } from "@/theme/tokens";
import { SITE_ORIGIN } from "@/content/zip";

/**
 * 웹 정적 렌더링용 HTML 껍데기.
 * Expo Router의 headNodes·bodyNodes(CSS·하이드레이션 스크립트)를 그대로 넘겨야
 * 미리 그린 HTML과 앱이 정상적으로 이어진다.
 * 웹 전용이라 RN ScrollView 리셋(본문 스크롤 막기)을 쓰지 않고 브라우저 기본 스크롤을 쓴다.
 */

const GLOBAL_CSS = `
:root {
  color-scheme: light;
}
html,
body {
  margin: 0;
  background-color: ${colors.paper};
}
body {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  word-break: keep-all;
  overflow-wrap: break-word;
}
::selection {
  background-color: ${colors.accent};
  color: ${colors.ink};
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
  outline: 3px solid ${colors.primary};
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
h1[tabindex="-1"]:focus,
[role="heading"][tabindex="-1"]:focus-visible {
  outline: none;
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
        <title>{HOME_META.title}</title>
        <meta name="description" content={HOME_META.description} />
        <meta
          name="google-site-verification"
          content="gQCr4YsD0z1tdSV2sA00CUxY20cKg0sgjgxn8AAZtPM"
        />
        <meta name="color-scheme" content="light" />
        <meta name="theme-color" content={colors.paper} />
        <meta name="referrer" content="no-referrer" />
        <meta property="og:title" content={HOME_META.title} />
        <meta property="og:description" content={HOME_META.description} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={SITE_NAME} />
        <meta property="og:locale" content="ko_KR" />
        <meta property="og:image" content={`${SITE_ORIGIN}/og.png?v=2`} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="canonical" href={`${SITE_ORIGIN}/`} />
        <link rel="icon" type="image/png" href="/favicon.png?v=2" />
        <link rel="apple-touch-icon" href="/brand/zip-icon-180.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="preload" href={fonts.file} as="font" type="font/otf" crossOrigin="anonymous" />

        <script dangerouslySetInnerHTML={{ __html: DEMO_TAP_SCRIPT }} />
        {headNodes}
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_CSS + SITE_CSS }} />
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
