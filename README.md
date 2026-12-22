# AI 여행 캔버스 프런트엔드

JavaScript, Vue 3, Vue Router, Pinia, Vite를 사용합니다. 여행 일행이 이용하는 제주 여행 보드의 웹 화면을 담당합니다.

## 기여 방법

브랜치, 커밋, 이슈 및 PR 작성 방법은 [기여 가이드](CONTRIBUTING.md)를 따릅니다.

## 소스 구조

```text
src/
├── main.js           Vue 앱 초기화와 Pinia·Router 등록
├── App.vue          라우트에 해당하는 화면을 표시하는 루트 컴포넌트
├── router.js        라우트, 화면 제목, 로그인 상태에 따른 진입 처리
├── api.js           백엔드 요청, CSRF 토큰, 공통 오류 처리
├── stores/
│   └── session.js   로그인한 계정 상태와 인증 요청
├── api/             기능별 API 요청
├── views/           로그인, 닉네임 확인, 회원가입, 내 보드, 보드 생성·상세, 내 정보 화면
├── components/      인증 화면 레이아웃, 날짜 범위 선택, 숙소 검색 등 화면 구성 요소
└── style.css        공통 CSS 변수, 기본 스타일과 기존 화면 스타일
```

Vue Router가 경로에 맞는 화면을 엽니다. 로그인 상태는 Pinia 저장소에서 공유하고, 서버 요청은 공통 API 모듈을 사용합니다. 새 코드는 [프런트엔드 코딩 컨벤션](CONVENTIONS.md)의 파일 책임과 작성 규칙을 따릅니다.

## 로컬 실행

Node.js 22.12 이상 또는 Node.js 20.19 이상의 20.x와 npm이 필요합니다. 인증 흐름을 확인하려면 같은 작업 폴더의 [백엔드 실행 안내](../backend/README.md)에 따라 `GET /api/v1/me`를 제공하는 백엔드를 먼저 실행합니다.

`frontend/`에서 아래 명령을 실행한 뒤 터미널에 표시된 로컬 주소를 엽니다.

```powershell
npm ci
npm run dev
```

Vite는 브라우저의 `/api` 요청, `/ws` 연결과 카카오 인증 시작·콜백을 기본적으로 `http://127.0.0.1:8080`으로 전달합니다. 백엔드를 Swagger와 함께 8081에서 실행했다면 `frontend/.env.local`에 아래 값을 설정한 뒤 개발 서버를 시작합니다.

```dotenv
API_PROXY_TARGET=http://127.0.0.1:8081
```

## 화면과 API

| 경로 | 동작 |
| --- | --- |
| `/login` | 일반 계정과 카카오 계정으로 로그인합니다. 인증을 마치면 같은 탭의 초대 화면 또는 내 보드로 이동합니다. |
| `/onboarding` | 처음 카카오로 로그인한 사용자가 보드에 표시할 닉네임을 확인합니다. |
| `/signup` | 아이디, 비밀번호, 닉네임을 검증해 가입을 요청합니다. 가입 성공 후 로그인 화면으로 돌아옵니다. |
| `/boards` | 로그인한 계정의 닉네임과 보드 목록을 표시합니다. 미인증 사용자는 로그인으로 이동합니다. |
| `/benchmarks` | 서버가 `/me`에서 `developer: true`를 반환한 회원만 내 보드에서 평가를 열 수 있습니다. 일반 회원은 내 보드로 돌아갑니다. |
| `/boards/new` | 새 여행 보드를 저장한 뒤 상세 화면을 엽니다. 보드 멤버는 상세 화면의 `초대`에서 링크를 복사할 수 있습니다. |
| `/invites/:inviteToken` | 보드 이름·여행 기간·만든 사람을 확인하고 보드에 입장합니다. 같은 탭에서 일반 가입·로그인이나 카카오 첫 닉네임 확인을 마치면 초대로 돌아옵니다. |
| `/boards/:boardId` | 보드 멤버가 카드에 이미지와 정보를 추가하고, 카드 본문을 더블클릭하거나 `수정`을 눌러 편집합니다. 캔버스에서 카드를 끌어다 놓으면 위치를 저장합니다. |
| `/profile` | 로그인 방식과 가입일, 일반 계정의 아이디를 표시합니다. 닉네임을 저장하거나 확인 후 탈퇴할 수 있습니다. |

| 요청 | 프런트엔드에서 사용하는 값 |
| --- | --- |
| `GET /api/v1/auth/csrf` | `headerName`과 `token`을 받아 변경 요청의 헤더에 넣습니다. |
| `POST /api/v1/auth/register` | 아이디·비밀번호·닉네임을 JSON으로 전송합니다. |
| `POST /api/v1/auth/login` | 아이디·비밀번호를 폼 인코딩으로 전송합니다. 로그인 성공 후 세션 정보를 조회합니다. |
| `GET /api/v1/me` | 로그인 상태, 닉네임과 온보딩 여부를 확인합니다. |
| `POST /api/v1/me/onboarding` | 첫 카카오 로그인에서 확인한 닉네임을 저장하고, 갱신된 세션 정보를 반영합니다. |
| `PATCH /api/v1/me` | 닉네임을 저장하고 응답에 담긴 계정 정보를 반영합니다. |
| `DELETE /api/v1/me` | 일반 계정은 현재 비밀번호를 보냅니다. 카카오 계정은 본문 없이 요청합니다. 성공하면 로그인 화면으로 이동합니다. |
| `GET /api/v1/me/boards` | 응답의 `items`로 보드 목록을 표시합니다. `404` 응답에는 준비 중 안내를 표시합니다. |
| `GET /api/v1/places?keyword=&contentTypeId=32` | 이름이나 주소로 등록된 숙소를 검색합니다. 응답의 `placeId`를 선택값으로 사용합니다. |
| `POST /api/v1/boards` | 선택한 숙소 ID를 `lodgingPlaceId`로 보내고 응답의 `boardId`로 상세 화면을 엽니다. |
| `GET /api/v1/boards/{boardId}` | 보드 정보와 멤버, 활성 카드를 조회합니다. 비멤버는 내 보드로 돌아갑니다. |
| `GET /api/v1/boards/{boardId}/invite` | 초대를 열 때 보드 멤버가 공유할 수 있는 초대 토큰을 조회합니다. |
| `GET /api/v1/invites/{inviteToken}` | 공개 초대 정보를 조회합니다. 이미 참여한 계정은 보드를 바로 엽니다. |
| `POST /api/v1/invites/{inviteToken}/members` | 현재 계정으로 보드에 입장합니다. |
| `POST /api/v1/boards/{boardId}/images` | 카드 저장 시 PNG·JPEG·WebP 이미지 한 장을 최대 5MB까지 `file` 필드로 보내고 `imageId`를 받습니다. |
| `POST /api/v1/boards/{boardId}/cards` | `category`와 빈 자리에 놓을 좌표를 보냅니다. 메모·이미지·장소는 입력한 경우 함께 보냅니다. |
| `PATCH /api/v1/cards/{cardId}` | 현재 `version`과 수정한 필드를 보냅니다. 카드 이동 시에는 최종 좌표만 보냅니다. `409 ERR_CARD_VERSION`이면 최신 카드 정보를 확인한 뒤 다시 수정하거나 이동합니다. |
| `/ws` · `/topic/boards/{boardId}` | 로그인 세션의 CSRF 값으로 STOMP에 연결하고 열린 보드의 카드와 새 멤버 입장 이벤트를 구독합니다. 재연결 후 보드 상세를 다시 조회합니다. |
| `POST /api/v1/logout` | 세션을 종료하고 로그인 화면으로 이동합니다. |

카카오 로그인을 사용하려면 [백엔드의 카카오 설정](../backend/README.md#카카오-설정)에 따라 `local,kakao` 프로필과 카카오 앱 키를 사용합니다. 카카오 앱에는 브라우저에서 여는 프런트 주소에 `/login/oauth2/code/kakao`를 붙인 URI를 등록합니다. 화면 설계는 [와이어프레임 v2](../plan/docs/deliverables/wireframes/wireframe-v2.html), 상세 요청·응답은 [프로젝트 명세](../plan/README.md)를 참고합니다.

## 빌드와 배포

벤치마크는 `/api/v1/benchmarks/catalog`와 `/api/v1/benchmarks/runs`를 조회합니다.
고정 응답이 기본이며 실모델은 예상 비용을 확인하고 실행한 경우에만 접수합니다.
접수 여부가 불분명하면 같은 요청 ID로 다시 확인하세요. 실행 내역은 서버에서 복원하며
목록·상세·CSV 조회로 새 평가를 시작하지 않습니다. 평가 API와 CSV의 최종 권한 검사는 서버가 수행합니다.

```powershell
npm run build
npm run preview
```

`npm run build`는 `dist/`에 프로덕션 파일을 생성합니다. `npm run preview`는 빌드 결과를 로컬에서 확인하고 개발 서버와 같은 `/api` 프록시 설정을 사용합니다.

배포 서버는 같은 출처의 `/api`, `/oauth2/authorization/kakao`, `/login/oauth2/code/kakao`를 백엔드로 전달합니다.
`/ws`는 브라우저가 보낸 `Host`와 `Origin`을 유지한 채 WebSocket 업그레이드를 전달합니다.
개발자 화면 `/benchmarks`도 새로고침 시 앱의 `index.html`을 제공합니다.
카카오 인증에서는 브라우저가 사용하는 공개 출처로 콜백 URI를 만들 수 있어야 합니다. `/login`, `/onboarding`, `/signup`, `/boards`, `/boards/new`, `/boards/:boardId`, `/invites/:inviteToken`, `/profile`에는 앱의 `index.html`을 제공합니다.
