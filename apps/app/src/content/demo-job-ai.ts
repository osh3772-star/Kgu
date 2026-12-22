// 이 파일은 scripts/demo-job-ai.mts가 만든다. 손으로 고치지 말고 스크립트를 다시 돌린다.
import type { DemoJobAi } from "../lib/demo-job-ai.ts";

/** solar-mini-4-5가 쓰고 jev-1.16.0가 검사한 결과(2026-12-22). 가상 학생과 예시 공고만 보냈다 */
export const DEMO_JOB_AI: DemoJobAi = {
  "model": "solar-mini-4-5",
  "generatedAt": "2026-12-22",
  "inputHash": "9c5262c02026b70c",
  "recommendation": {
    "overallSummary": "React와 TypeScript, Python을 다루고 정보처리기사와 토익 820을 갖춘 3학년이라 프론트엔드 체험형 인턴에 가장 잘 맞아요. 데이터 분석·AI 인턴도 자격은 충족하지만 SQL과 Pandas, 데이터 분석 경험이 보강되면 더 좋아요. 지금은 프론트엔드 공고를 우선 지원하고, 데이터 쪽은 부족한 도구와 분석 실습을 함께 준비해요.",
    "recommendations": [
      {
        "jobId": "demo-frontend-intern",
        "matchGrade": "강력 추천",
        "matchScore": 95,
        "headlineReason": "React·TypeScript UI 개선과 컴포넌트 정리를 직접 해 볼 수 있어 보유 기술과 잘 맞아요.",
        "strengths": [
          "React와 TypeScript로 웹 프론트엔드를 다뤄 본 경험이 있어요.",
          "웹 프론트엔드 동아리 프로젝트와 교내 해커톤 참여 경험이 있어요.",
          "정보처리기사와 토익 820을 갖춰 기본 스펙도 안정적이에요."
        ],
        "gaps": [
          "Git 사용법이 부족 기술로 표시돼 있어요."
        ],
        "prepTips": [
          "포트폴리오에 React·TypeScript로 개선한 화면과 컴포넌트 정리 과정을 구체적으로 적어 보세요.",
          "Git 기본 명령과 브랜치 흐름을 미리 연습해 두면 인턴 과제에서 편해요.",
          "동아리 프로젝트에서 맡은 역할과 개선 결과를 한 장으로 정리해 면접에 대비해요."
        ]
      },
      {
        "jobId": "demo-data-ai-intern",
        "matchGrade": "추천",
        "matchScore": 87,
        "headlineReason": "서비스 로그 분석과 리포트 자동화, LLM 평가셋 정리에 Python을 쓸 수 있어 데이터·AI로 넓히기 좋아요.",
        "strengths": [
          "Python으로 데이터·AI 서비스 인턴의 분석 과제를 다룰 기본기가 있어요.",
          "포트폴리오와 전공·학년 조건이 충족돼 지원 기본 요건은 갖췄어요."
        ],
        "gaps": [
          "SQL과 Pandas 같은 데이터 처리 도구가 부족 기술로 표시돼 있어요.",
          "데이터 분석 실습 경험이 더 필요해요."
        ],
        "prepTips": [
          "SQL과 Pandas 기본 문법을 짧은 실습으로 익히고 결과를 표로 정리해 보세요.",
          "로그나 리포트 자동화 예시를 파이썬으로 직접 만들어 포트폴리오에 추가해 보세요.",
          "LLM 평가셋 정리는 데이터 품질과 기준을 설명하는 방식으로 연습해 보면 좋아요."
        ]
      }
    ],
    "skillRoadmap": [
      {
        "item": "Git",
        "kind": "skill",
        "why": "프론트엔드 인턴에서 Git이 부족 기술로 표시돼 협업 전 기본기를 채우면 좋아요.",
        "action": "간단한 저장소와 브랜치, 커밋 흐름을 직접 만들어 보세요."
      },
      {
        "item": "SQL",
        "kind": "skill",
        "why": "데이터 분석·AI 인턴에서 SQL이 부족 기술로 표시돼 조회 기본기를 익히면 좋아요.",
        "action": "간단한 테이블 조회 문제를 조금씩 풀어 보세요."
      },
      {
        "item": "Pandas",
        "kind": "skill",
        "why": "같은 공고에서 Pandas가 부족 기술로 표시돼 데이터 처리 실습에 도움이 돼요.",
        "action": "작은 표를 불러와 요약하고 정렬하는 과제를 해 보세요."
      }
    ],
    "caution": "최종 자격 요건과 마감 시각은 원문 공고에서 꼭 확인해요."
  }
};
