import {
  findKguDepartment,
  inferLangGroupForDepartment,
} from "@kgu/scholarship-data/departments";

import { DEFAULT_PROFILE, type ManagerProfile } from "../lib/manager-engine.ts";
import { SAMPLE_TIMETABLE } from "./timetable-sample.ts";

/**
 * 1클릭 데모 학생 프리셋(체험 전용).
 *
 * 보안·개인정보 원칙:
 * - 실제 개인식별정보(이름·학번·연락처)는 비워 둔다.
 * - 외부 AI 전송 동의(aiExplainConsent, career.aiConsent, timetableAiConsent)는 절대 자동 켜지 않는다.
 */

export const DEMO_STUDENT_SUMMARY = "경기대 컴퓨터공학 3학년 예시 학생";
export const DEMO_PREPARED_IDS = ["nat1", "natwork"] as const;

export function createDemoStudentProfile(): ManagerProfile {
  const admissionYear = "2024";
  const dept = findKguDepartment("컴퓨터공학전공");
  const langGroup = dept ? inferLangGroupForDepartment(dept, admissionYear) : null;

  return {
    ...DEFAULT_PROFILE,
    school: "경기대학교",
    college: dept?.college ?? "소프트웨어경영대학",
    major: dept?.name ?? "컴퓨터공학전공",
    field: dept?.field ?? "이공·자연",
    campus: dept?.campus ?? "수원",
    langGroup: langGroup ?? "3",
    year: "3",
    semesters: "5",
    status: "재학",
    firstSem: false,
    gpa: "3.85",
    gpaMax: "4.5",
    credits: "18",
    volunteer: "",
    hasCert: true,
    hasLang: true,
    admissionYear,
    birthYear: "2004",
    certs: ["정보처리기사"],
    langScores: [{ test: "toeic", score: "820" }],
    kguPoints: "240",
    type2Received: "",
    // 개인식별·외부 AI 동의는 반드시 빈 값/false 유지
    realName: "",
    studentId: "",
    phone: "",
    aiExplainConsent: "",
    partTime: "yes",
    bracket: "5",
    region: "경기",
    children: "",
    plan: {
      answered: true,
      earned: 89,
      guessed: false,
      load: 18,
      specs: ["cert", "lang", "folio"],
      required: ["운영체제", "캡스톤디자인"],
      takenCourses: ["AI컴퓨터공학부전공및진로탐색", "사고와 표현", "대학영어", "외국어영역", "진성애인성", "지역문제의창의적해결", "소셜미디어와디지털시민성", "데이터와통계"],
      gradChecksDone: ["cert:kguPlus"],
      done: [],
      career: {
        targetRoles: ["it_dev", "data_ai"],
        employmentTypes: ["intern_exp", "intern_hire"],
        preferredRegions: ["metro_any"],
        skills: ["React", "TypeScript", "Python"],
        availability: "vacation",
        bio: "웹 프론트엔드 동아리 프로젝트와 교내 해커톤 참여 경험이 있어요.",
        aiConsent: false,
        aiConsentUpdatedAt: null,
      },
      savedJobs: [],
      timetables: [SAMPLE_TIMETABLE],
      heardSkipped: [],
      timetableAiConsent: false,
    },
  };
}

/**
 * 아직 데모 학생인지. 할 일을 체크하거나 자격증을 더해 봐도 데모 학생이고, 학과·학년·입학년도를 바꾸면 학생 본인의 정보로 본다.
 * 로그인할 때 가상 정보를 계정으로 옮기지 않으려고 쓴다.
 */
export function isDemoStudent(profile: ManagerProfile): boolean {
  const demo = createDemoStudentProfile();
  return profile.major === demo.major && profile.year === demo.year && profile.admissionYear === demo.admissionYear;
}
