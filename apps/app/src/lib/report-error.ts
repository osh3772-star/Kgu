import type { ClientError } from "@kgu/shared";

import { errorReport } from "./error-report.ts";

const MAX_PER_VISIT = 5;
const sent = new Set<string>();

/** 화면이 멈춘 오류를 운영자에게 알린다. 같은 오류는 한 번만, 한 번 방문에 몇 개까지만 보낸다 */
export function reportError(error: unknown, where: ClientError["where"]): void {
  const base = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (!base || typeof window === "undefined" || window.location.hostname === "localhost") return;
  const report = errorReport(error, window.location.pathname, where);
  if (!report) return;
  const key = `${report.path} ${report.message}`;
  if (sent.has(key) || sent.size >= MAX_PER_VISIT) return;
  sent.add(key);
  // 화면이 닫히는 중에도 보내고, 신고가 실패해도 조용히 넘어간다
  void fetch(`${base}/api/client-error`, { method: "POST", body: JSON.stringify(report), keepalive: true }).catch(() => undefined);
}

export function installErrorReport(): void {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") return;
  window.addEventListener("error", (event) => reportError(event.error, "window"));
  window.addEventListener("unhandledrejection", (event) => reportError(event.reason, "window"));
}
