import assert from "node:assert/strict";
import { afterEach, before, test } from "node:test";

import { GA_REPORT_BATCHES, visitResponseSchema } from "@kgu/shared";

import worker, { resetCachesForTests, resetRateLimitsForTests, type Env } from "./index.ts";
import { fetchVisitStats } from "./visits.ts";

/** 한국 시간 2026-12-23 10:00 */
const NOW = Date.parse("2026-12-23T01:00:00Z");
const EMAIL = "dev-stats@test-project.iam.gserviceaccount.com";
const ALGORITHM = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const realFetch = globalThis.fetch;

let env: Env;
let publicKey: CryptoKey;

before(async () => {
  const pair = (await crypto.subtle.generateKey(
    { ...ALGORITHM, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  publicKey = pair.publicKey;
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
  const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;
  env = {
    GA4_PROPERTY_ID: "571332410",
    GA4_SERVICE_ACCOUNT_KEY: JSON.stringify({ type: "service_account", client_email: EMAIL, private_key: pem }),
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  resetCachesForTests();
  resetRateLimitsForTests();
});

const row = (name: string | null, ...values: number[]) => ({
  ...(name === null ? {} : { dimensionValues: [{ value: name }] }),
  metricValues: values.map((value) => ({ value: String(value) })),
});

/** 구글이 실제로 주는 모양: 보고서마다 rows, 방문이 없으면 rows가 없다 */
const REPORTS: readonly object[][] = [
  [
    { rows: [row("month", 120, 90, 900), row("today", 8, 3, 40)] },
    { rows: [row("20261222", 15), row("20261223", 8)] },
    { rows: [row("/recommend", 60, 300, 5400), row("/jobs", 40, 90, 1010)] },
    { rows: [row("(direct)", 70), row("instagram.com", 30), row("(not set)", 2)] },
    { rows: [row("mobile", 100), row("desktop", 20)] },
  ],
  [{ rows: [row("Gyeonggi-do", 80), row("Seoul", 30), row("(not set)", 4)] }, { rows: [row("unknown", 120)] }, {}],
];

type Step = { readonly url: string; readonly body: string; readonly auth: string | null };

function google(
  overrides: { readonly token?: () => Response; readonly report?: (method: string) => Response | null } = {},
  steps: Step[] = [],
): typeof fetch {
  let batch = 0;
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    steps.push({ url, body: String(init?.body), auth: new Headers(init?.headers).get("authorization") });
    if (url === "https://oauth2.googleapis.com/token") {
      return overrides.token?.() ?? Response.json({ access_token: "ya29.token", expires_in: 3599 });
    }
    const method = url.split(":").pop() ?? "";
    const custom = overrides.report?.(method);
    if (custom) return custom;
    if (method === "runRealtimeReport") return Response.json({ rows: [row(null, 3)] });
    return Response.json({ reports: REPORTS[batch++] });
  }) as typeof fetch;
}

test("서비스 계정 키로 서명해 읽기 권한만 받고, 그 토큰으로 우리 속성의 보고서를 부른다", async () => {
  const steps: Step[] = [];
  assert.equal((await fetchVisitStats(env, google({}, steps), NOW)).status, "ok");

  const [token, ...reports] = steps;
  const form = new URLSearchParams(token!.body);
  assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [header, claims, signature] = form.get("assertion")!.split(".");
  const read = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString()) as Record<string, unknown>;
  assert.deepEqual(read(header!), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(read(claims!), {
    iss: EMAIL,
    scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: NOW / 1000,
    exp: NOW / 1000 + 3600,
  });
  const signed = await crypto.subtle.verify(
    ALGORITHM.name,
    publicKey,
    Buffer.from(signature!, "base64url"),
    new TextEncoder().encode(`${header}.${claims}`),
  );
  assert.equal(signed, true, "구글이 공개 키로 확인할 수 있는 서명이어야 한다");

  const base = "https://analyticsdata.googleapis.com/v1beta/properties/571332410";
  assert.deepEqual(reports.map((step) => step.url).sort(), [
    `${base}:batchRunReports`,
    `${base}:batchRunReports`,
    `${base}:runRealtimeReport`,
  ]);
  assert.ok(reports.every((step) => step.auth === "Bearer ya29.token"));
  assert.ok(GA_REPORT_BATCHES.every((requests) => requests.length <= 5), "구글은 한 번에 보고서 5개까지만 받는다");
});

test("구글 응답을 합계로 정리하고, 구글이 알아내지 못한 몫은 뺀다", async () => {
  const outcome = await fetchVisitStats(env, google(), NOW);
  assert.ok(outcome.status === "ok");
  const { days, ...rest } = outcome.stats;
  assert.deepEqual(rest, {
    now: 3,
    today: { people: 8, newPeople: 3, views: 40 },
    week: { people: 0, newPeople: 0, views: 0 },
    month: { people: 120, newPeople: 90, views: 900 },
    pages: [
      { path: "/recommend", people: 60, views: 300, seconds: 90 },
      { path: "/jobs", people: 40, views: 90, seconds: 25 },
    ],
    sources: [
      { name: "(direct)", people: 70 },
      { name: "instagram.com", people: 30 },
    ],
    devices: [
      { name: "mobile", people: 100 },
      { name: "desktop", people: 20 },
    ],
    regions: [
      { name: "Gyeonggi-do", people: 80 },
      { name: "Seoul", people: 30 },
    ],
    genders: [],
    ages: [],
  });
  assert.equal(days.length, 14);
  assert.deepEqual([days[0], days[12], days[13]], [
    { date: "2026-12-10", people: 0 },
    { date: "2026-12-22", people: 15 },
    { date: "2026-12-23", people: 8 },
  ]);
});

test("같은 1분 안에는 구글을 다시 부르지 않고, 실패는 기억하지 않는다", async () => {
  const steps: Step[] = [];
  assert.equal((await fetchVisitStats(env, google({ token: () => new Response("", { status: 500 }) }), NOW)).status, "failed");
  await fetchVisitStats(env, google({}, steps), NOW);
  await fetchVisitStats(env, google({}, steps), NOW + 59_000);
  assert.equal(steps.length, 4);
  await fetchVisitStats(env, google({}, steps), NOW + 61_000);
  assert.equal(steps.length, 8);
});

test("키가 없으면 부르지 않고, 키 오류·권한 없음·그 밖의 실패를 구분한다", async () => {
  const never = (async () => assert.fail("부르면 안 된다")) as unknown as typeof fetch;
  assert.equal((await fetchVisitStats({ GA4_PROPERTY_ID: "571332410" }, never, NOW)).status, "off");
  assert.equal((await fetchVisitStats({ ...env, GA4_PROPERTY_ID: "abc/../1" }, never, NOW)).status, "off");
  assert.equal((await fetchVisitStats({ ...env, GA4_SERVICE_ACCOUNT_KEY: "{잘린 키" }, never, NOW)).status, "bad_key");

  const status = async (fake: typeof fetch) => (await fetchVisitStats(env, fake, NOW)).status;
  assert.equal(await status(google({ token: () => new Response("{}", { status: 400 }) })), "bad_key");
  assert.equal(await status(google({ report: () => new Response("{}", { status: 403 }) })), "denied");
  assert.equal(await status(google({ report: (method) => (method === "batchRunReports" ? new Response("{}", { status: 429 }) : null) })), "failed");
  assert.equal(await status(google({ report: (method) => (method === "batchRunReports" ? Response.json({ reports: [{}] }) : null) })), "failed");
  assert.equal(await status((async () => { throw new TypeError("network"); }) as unknown as typeof fetch), "failed");
});

test("GET /api/owner/visits는 개발자만 부를 수 있고, 키 값은 응답에 나오지 않는다", async () => {
  const call = async (use: Env, fake: typeof fetch, token = "owner-token") => {
    globalThis.fetch = fake;
    const response = await worker.fetch(
      new Request("https://api.test/api/owner/visits", { headers: { authorization: `Bearer ${token}` } }),
      { ADMIN_API_TOKEN: "owner-token", ...use },
      { waitUntil: () => undefined } as unknown as ExecutionContext,
    );
    const text = await response.text();
    assert.doesNotMatch(text, /PRIVATE KEY|ya29|gserviceaccount/);
    return { status: response.status, body: JSON.parse(text) as { error?: string; message?: string } };
  };
  assert.equal((await call(env, google(), "someone-else")).status, 401);
  assert.deepEqual(await call({}, google()), { status: 200, body: { stats: null } });

  const good = await call(env, google());
  assert.equal(visitResponseSchema.parse(good.body).stats?.now, 3);

  resetCachesForTests();
  const denied = await call(env, google({ report: () => new Response("{}", { status: 403 }) }));
  assert.deepEqual([denied.status, denied.body.error], [502, "visits_denied"]);
  assert.match(denied.body.message ?? "", /뷰어/);
});
