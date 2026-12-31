import assert from "node:assert/strict";
import { test } from "node:test";

import { scheduleMarks } from "@kgu/shared/ics";

import {
  buildCalendarConnectUrl,
  finishCalendarConnect,
  isAppleDevice,
  isCalendarReturn,
  isEmbeddedBrowser,
  kakaoOutsideUrl,
  parseWantedEvent,
  readCalendarReturn,
} from "../src/lib/google-calendar-connect.ts";

const SITE = "https://kgu-calendar.pages.dev";

test("연결하고 돌아올 주소에는 표시가 붙고, 일반 로그인 주소와 섞이지 않는다", () => {
  assert.equal(buildCalendarConnectUrl(`${SITE}/`), `${SITE}/calendar?gcal=1`);
  assert.equal(isCalendarReturn(`${SITE}/calendar?code=abc&gcal=1`), true);
  // 카카오·구글 로그인에서 돌아온 주소는 로그인용 클라이언트가 읽어야 한다
  assert.equal(isCalendarReturn(`${SITE}/calendar?code=abc`), false);
  assert.equal(isCalendarReturn(`${SITE}/calendar?error=access_denied`), false);
  assert.equal(isCalendarReturn(`${SITE}/calendar?gcal=1`), false);
  assert.equal(isCalendarReturn("주소 아님"), false);
});

test("돌아온 주소에서 코드를 꺼내고 주소창에 남길 값만 돌려준다", () => {
  assert.deepEqual(readCalendarReturn(`${SITE}/calendar?code=abc&gcal=1&tab=2#list`), {
    kind: "code",
    code: "abc",
    cleanUrl: "/calendar?tab=2#list",
  });
});

test("구글 화면에서 취소하면 이유를 알려 주고, 주소에 적힌 오류 문장은 화면에 쓰지 않는다", () => {
  // 2026-12-22 로그인 서버가 실제로 돌려준 주소 모양
  const returned = readCalendarReturn(
    `${SITE}/calendar?error=access_denied&error_description=The+user+denied&gcal=1#error=access_denied&error_description=The+user+denied&sb=`,
  );
  assert.equal(returned.kind, "failed");
  assert.equal(returned.kind === "failed" ? returned.cleanUrl : "", "/calendar");
  assert.match(returned.kind === "failed" ? returned.message : "", /취소/);

  const other = readCalendarReturn(`${SITE}/calendar?gcal=1#error=server_error&error_description=여기로+송금하세요`);
  assert.equal(other.kind, "failed");
  assert.doesNotMatch(other.kind === "failed" ? other.message : "", /송금/);
});

test("연결하기 전에 누른 일정은 구글에 다녀와도 그대로 되살아난다", () => {
  const marks = scheduleMarks({
    id: "kosaf-1",
    title: "2027학년도 1학기 국가장학금 1차 신청",
    start: "2026-11-24",
    end: "2027-01-07",
    endTimeKst: "18:00",
    note: "국가장학금 · 검수한 일정",
    url: "https://www.kosaf.go.kr/",
  });
  assert.equal(marks.length, 2);
  // 시작하는 날(알림 지정)과 마감하는 날(마감 시각) 둘 다 빠지는 값이 없어야 같은 일정으로 저장된다
  for (const mark of marks) assert.deepEqual(parseWantedEvent(JSON.stringify(mark)), mark);
});

test("적어 둔 일정의 모양이 다르면 구글에 보내지 않고 버린다", () => {
  const good = { uid: "a@jangak", title: "마감", start: "2027-01-07", end: null, description: "", url: null };
  assert.deepEqual(parseWantedEvent(JSON.stringify(good)), good);
  const broken = [null, "", "{", "null", "[]", '"글자"', "{}", JSON.stringify({ ...good, start: 20270107 }), JSON.stringify({ ...good, uid: undefined })];
  for (const raw of broken) assert.equal(parseWantedEvent(raw), null, String(raw));
});

test("코드를 토큰으로 바꾸고 캘린더 권한까지 있어야 연결된 것으로 본다", async () => {
  const seen: string[] = [];
  const connected = await finishCalendarConnect(
    "abc",
    async (code) => {
      seen.push(code);
      return "tok";
    },
    async (token) => {
      seen.push(token);
      return "granted";
    },
  );
  assert.deepEqual(connected, { status: "connected", token: "tok" });
  assert.deepEqual(seen, ["abc", "tok"]);
});

test("연결하지 못하면 이유가 다른 안내를 준다", async () => {
  const run = (token: string | null, access: "denied" | "unreachable") =>
    finishCalendarConnect("abc", async () => token, async () => access);
  const messages = [await run("tok", "denied"), await run("tok", "unreachable"), await run(null, "denied")].map(
    (result) => (result.status === "failed" ? result.message : "연결됨"),
  );
  assert.match(messages[0] ?? "", /권한 칸을 체크/);
  assert.match(messages[1] ?? "", /잠시 뒤/);
  assert.match(messages[2] ?? "", /한 번 더/);

  const thrown = await finishCalendarConnect(
    "abc",
    async () => {
      throw new Error("네트워크");
    },
    async () => "granted",
  );
  assert.equal(thrown.status, "failed");
});

const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; SM-S931N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const SAFARI_IPAD =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
/** 아이폰 홈 화면에 추가해 연 사이트. 앱 안 브라우저처럼 "Safari/"가 없지만 막으면 안 된다 */
const HOME_SCREEN_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const KAKAO_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; SM-S931N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36;KAKAOTALK 2411050";
const KAKAO_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 11.5.0";

test("구글이 막는 앱 안 브라우저만 가려내고 일반 브라우저는 막지 않는다", () => {
  for (const agent of [KAKAO_ANDROID, KAKAO_IPHONE]) assert.equal(isEmbeddedBrowser(agent), true, agent);
  for (const agent of [CHROME_ANDROID, SAFARI_IPHONE, SAFARI_IPAD, HOME_SCREEN_IPHONE, CHROME_WINDOWS]) {
    assert.equal(isEmbeddedBrowser(agent), false, agent);
  }
});

test("카카오톡 안에서는 보던 주소를 그대로 들고 기본 브라우저로 나간다", () => {
  const here = "https://kgu-calendar.pages.dev/login?next=/recommend?open=nat1#x";
  for (const agent of [KAKAO_ANDROID, KAKAO_IPHONE]) {
    const url = kakaoOutsideUrl(agent, here) ?? "";
    assert.ok(url.startsWith("kakaotalk://web/openExternal?url="));
    assert.equal(new URL(url).searchParams.get("url"), here);
  }
  for (const agent of [CHROME_ANDROID, SAFARI_IPHONE, "Instagram 350.0; wv)"]) assert.equal(kakaoOutsideUrl(agent, here), null, agent);
});

test("애플 캘린더 구독은 애플 기기에서만 연다", () => {
  for (const agent of [SAFARI_IPHONE, SAFARI_IPAD]) assert.equal(isAppleDevice(agent), true, agent);
  for (const agent of [CHROME_ANDROID, CHROME_WINDOWS]) assert.equal(isAppleDevice(agent), false, agent);
});
