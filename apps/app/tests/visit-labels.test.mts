import assert from "node:assert/strict";
import { test } from "node:test";

import { SCREEN_ORDER, SCREENS } from "../src/content/screens.ts";
import {
  ageName,
  deviceName,
  duration,
  genderName,
  monthDay,
  namedShares,
  pageName,
  people,
  regionName,
  sourceName,
} from "../src/lib/visit-labels.ts";

test("사이트의 모든 화면은 메뉴와 같은 이름으로 보이고, 없는 주소는 그대로 보여 준다", () => {
  for (const key of SCREEN_ORDER) assert.equal(pageName(SCREENS[key].path), SCREENS[key].navLabel);
  assert.deepEqual(["/", "/jobs", "/timetable"].map(pageName), ["첫 화면", "인턴·취업", "시간표"]);
  assert.equal(pageName("/wp-login.php"), "/wp-login.php");
});

test("구글이 준 지역·기기·들어온 곳·성별·나이를 한국어로 바꾸고, 모르는 이름은 그대로 둔다", () => {
  assert.deepEqual(["Gyeonggi-do", "Seoul", "Tokyo"].map(regionName), ["경기", "서울", "Tokyo"]);
  assert.deepEqual(["mobile", "desktop", "smart tv"].map(deviceName), ["휴대폰", "컴퓨터", "smart tv"]);
  assert.deepEqual(
    ["(direct)", "l.instagram.com", "m.search.naver.com", "google", "everytime.kr", "notgoogle.example.com"].map(sourceName),
    ["주소로 바로", "인스타그램", "네이버", "구글", "에브리타임", "notgoogle.example.com"],
  );
  assert.deepEqual(["female", "male"].map(genderName), ["여성", "남성"]);
  assert.deepEqual(["18-24", "65+"].map(ageName), ["18~24세", "65세 이상"]);
});

test("이름이 같아진 줄은 합치고 많은 순서로 둔다", () => {
  const shares = [
    { name: "instagram.com", people: 30 },
    { name: "(direct)", people: 40 },
    { name: "l.instagram.com", people: 25 },
  ];
  assert.deepEqual(namedShares(shares, sourceName), [
    { name: "인스타그램", people: 55 },
    { name: "주소로 바로", people: 40 },
  ]);
});

test("사람 수·머문 시간·날짜를 읽기 쉽게 쓴다", () => {
  assert.equal(people(1234), "1,234명");
  assert.deepEqual([0, 59, 60, 95].map(duration), ["0초", "59초", "1분", "1분 35초"]);
  assert.equal(monthDay("2026-12-09"), "12월 9일");
});
