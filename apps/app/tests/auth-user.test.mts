import assert from "node:assert/strict";
import { test } from "node:test";

import { buildAuthRedirectUrl, toSessionUser } from "../src/lib/auth-user.ts";

test("카카오 사용자는 닉네임으로 이름을 만든다", () => {
  const user = toSessionUser({
    app_metadata: { provider: "kakao" },
    user_metadata: { name: " 홍길동 ", email: "secret@example.com" },
  });
  assert.deepEqual(user, {
    provider: "kakao",
    name: "홍길동",
    label: "카카오 계정(홍길동)",
  });
});

test("이름이 없으면 기본 이름을 쓰고 이메일은 담지 않는다", () => {
  const user = toSessionUser({
    app_metadata: { provider: "kakao" },
    user_metadata: { email: "secret@example.com" },
  });
  assert.equal(user?.name, "경기대 재학생");
  assert.equal(JSON.stringify(user).includes("secret@example.com"), false);
});

test("구글·카카오가 아닌 로그인은 받지 않는다", () => {
  assert.equal(toSessionUser({ app_metadata: { provider: "email" } }), null);
  assert.equal(toSessionUser({}), null);
});

test("로그인 후에는 항상 캘린더로 돌아온다", () => {
  assert.equal(
    buildAuthRedirectUrl("https://kgu.example.com/"),
    "https://kgu.example.com/calendar",
  );
  assert.equal(
    buildAuthRedirectUrl("http://localhost:8081"),
    "http://localhost:8081/calendar",
  );
});
