# AI 여행 캔버스 프런트엔드

JavaScript로 작성하며 Vue 3, Vue Router, Pinia, Vite를 씁니다. 로그인과 가입 화면은 [와이어프레임 v2](../plan/docs/deliverables/wireframes/wireframe-v2.html)를 기준으로 구현했습니다.

## 기여 방법

브랜치, 커밋, 이슈 및 PR 작성 방법은 [기여 가이드](CONTRIBUTING.md)를 따릅니다.

## 로컬 실행

[백엔드](../Backend/README.md)를 먼저 실행합니다. 프런트는 `GET /api/v1/me`를 제공하는 백엔드 버전이 필요합니다. `Frontend/`에서 다음을 실행합니다.

```powershell
npm ci
npm run dev
```

Vite는 `/api`를 `http://127.0.0.1:8080`으로 프록시합니다. 백엔드가 다른 포트에서 실행 중이면 `npm run dev` 전에 `API_PROXY_TARGET`을 설정합니다. 예를 들어 `Frontend/.env.local`에 아래 설정을 넣으면 8081로 연결됩니다.

```dotenv
API_PROXY_TARGET=http://127.0.0.1:8081
```

`npm run build`는 Vite로 프로덕션 빌드를 실행합니다. 배포 서버는 `/api`를 백엔드로 전달하고 `/login`, `/signup`, `/boards`에서 SPA의 `index.html`을 제공해야 합니다.
