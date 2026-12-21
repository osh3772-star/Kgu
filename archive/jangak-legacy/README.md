# 장학닷컴(레거시) 보관 폴더

2026-12-21 `대학생zip` 단일 브랜드·디자인 톤 통합 과정에서 기존 독립 서비스였던 **장학닷컴** 전용 첫 화면과 연두·진초록 디자인 토큰을 삭제하지 않고 이곳에 보관했습니다.

## 보관 파일
- `home-view.tsx`: 기존 `/scholarship` 첫 화면 컴포넌트 (`apps/app/src/components/site/home-view.tsx` 원본)
- `scholarship.tsx`: 기존 `/scholarship` 라우트 파일 (`apps/app/src/app/scholarship.tsx` 원본)
- `tokens-green.ts`: 기존 연두(`#D6F0A0`)·진초록(`#14532D`) 테마 토큰 (`apps/app/src/theme/tokens.ts` 원본)
- `brand/`: 기존 `jangak-logo.png`, `jangak-icon-180.png` 로고·아이콘 자산

## 현재 동작
- 기존 `/scholarship` 경로로 들어오는 링크는 `apps/app/public/_redirects`를 통해 `/recommend`(장학·지원금)로 301 리다이렉트됩니다.
- 다시 복원하려면 위 파일을 원래 경로로 되돌리고 `_redirects`의 `/scholarship` 규칙을 제거하면 됩니다.
