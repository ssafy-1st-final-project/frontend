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
| `/onboarding` | 일반·카카오 첫 로그인 후 보드에 표시할 닉네임과 배정된 프로필 색을 확인합니다. |
| `/signup` | 아이디와 비밀번호를 검증해 가입을 요청합니다. 가입 성공 후 로그인 화면으로 돌아옵니다. |
| `/boards` | 로그인한 계정의 닉네임과 보드 목록을 표시합니다. 미인증 사용자는 로그인으로 이동합니다. |
| `/benchmarks` | 서버가 `/me`에서 `developer: true`를 반환한 회원만 내 보드에서 평가를 열 수 있습니다. 일반 회원은 내 보드로 돌아갑니다. |
| `/boards/new` | 새 여행 보드를 저장한 뒤 상세 화면을 엽니다. 보드 멤버는 상세 화면의 `초대`에서 링크를 복사할 수 있습니다. |
| `/invites/:inviteToken` | 보드 이름·여행 기간·만든 사람을 확인하고 보드에 입장합니다. 같은 탭에서 일반·카카오 로그인과 첫 닉네임 확인을 마치면 초대로 돌아옵니다. |
| `/boards/:boardId` | 하단의 `카드 추가`에서 이미지 유무와 관계없이 카드를 만듭니다. 카드 본문을 더블클릭하면 오른쪽 편집 패널이 해당 카드로 전환되고 패널 밖을 클릭하면 닫힙니다. 캔버스에서 카드를 끌어다 놓으면 위치를 저장합니다. |
| `/profile` | 로그인 방식과 가입일, 일반 계정의 아이디를 표시합니다. 닉네임을 저장하거나 확인 후 탈퇴할 수 있습니다. |

| 요청 | 프런트엔드에서 사용하는 값 |
| --- | --- |
| `GET /api/v1/auth/csrf` | `headerName`과 `token`을 받아 변경 요청의 헤더에 넣습니다. |
| `POST /api/v1/auth/register` | 아이디·비밀번호를 JSON으로 전송합니다. |
| `POST /api/v1/auth/login` | 아이디·비밀번호를 폼 인코딩으로 전송합니다. 로그인 성공 후 세션 정보를 조회합니다. |
| `GET /api/v1/me` | 로그인 상태, 닉네임, 프로필 색 번호와 온보딩 여부를 확인합니다. |
| `POST /api/v1/me/onboarding` | 첫 로그인에서 확인한 닉네임을 저장하고, 갱신된 세션 정보를 반영합니다. |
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
| `/ws` · `/topic/boards/{boardId}` | 로그인 세션의 CSRF 값으로 STOMP에 연결하고 열린 보드의 카드·멤버 입장·커서 이벤트를 구독합니다. 재연결 후 보드 상세를 다시 조회합니다. |
| `POST /api/v1/logout` | 세션을 종료하고 로그인 화면으로 이동합니다. |

카카오 로그인을 사용하려면 [백엔드의 카카오 설정](../backend/README.md#카카오-설정)에 따라 `local,kakao` 프로필과 카카오 앱 키를 사용합니다. 카카오 앱에는 브라우저에서 여는 프런트 주소에 `/login/oauth2/code/kakao`를 붙인 URI를 등록합니다. 화면 설계는 [와이어프레임 v2](../plan/docs/deliverables/wireframes/wireframe-v2.html), 상세 요청·응답은 [프로젝트 명세](../plan/README.md)를 참고합니다.

## 개발자 벤치마크

**내 보드 → 벤치마크**에서 개발용 합성 예시를 선택합니다. 처음에는 고정 응답으로 무료 점검을 실행하세요.
실행 내역·상세·CSV 조회와 두 실행 비교는 모델을 호출하지 않습니다. 권한 검사는 서버에서도 수행합니다.
버전별 요청 형식이 바뀌었으므로 백엔드를 먼저 적용한 뒤 프런트엔드를 갱신합니다. 교체 사이에는 새 평가를 시작하지 마세요.

### 서버에 설정할 값

- 키는 백엔드에만 둡니다. `LANGFUSE_BASE_URL`을 프로젝트 리전에 맞추고 `LANGFUSE_PUBLIC_KEY`와 `LANGFUSE_SECRET_KEY`를 설정합니다. 둘 중 하나라도 없으면 버전 조회 및 추적 전송이 꺼집니다.
- `LANGFUSE_PROMPT_NAME` 기본값은 용도를 나타내는 `itinerary-conditions`입니다. Langfuse에서 같은 이름의 **Text** 프롬프트를 만들고 `Backend/src/main/resources/prompts/interpret-v1.txt`를 그대로 등록합니다. `{{TIME_WINDOWS}}`만 변수로 사용하고 응답 스키마는 서버에 둡니다. 예시 ID·정답·채점 메모나 회원 데이터를 넣지 마세요.
- 일반 서비스에 적용할 버전에 `production` 라벨을 붙입니다. 검토할 버전은 `candidate`로 표시할 수 있습니다. 개발자 평가는 두 라벨을 옮기지 않고도 같은 이름의 과거 버전까지 선택할 수 있습니다. 운영본 조회 부담을 줄이면서 변경 확인을 오래 기다리지 않도록 `LANGFUSE_PROMPT_CACHE_SECONDS` 기본값은 60초입니다. `LANGFUSE_PROMPT_TIMEOUT_MS` 기본값은 2000ms입니다.
- 실모델은 `AI_PAID_CALLS_ENABLED=true`인 환경에서만 사용합니다. `AI_PROVIDER=GMS`에는 `GMS_API_KEY`·`GMS_BUDGET_CREDITS`, `AI_PROVIDER=OPENAI`에는 `OPENAI_API_KEY`·`AI_BUDGET_USD`가 필요합니다. 무료 점검이나 로컬 회귀 테스트에 실키를 넣지 않습니다.

### 두 실행 비교와 운영 라벨 변경

저장된 결과가 있으면 **기준**과 **후보**에서 버전·모델·실행 ID를 보고 두 기록을 고릅니다. 같은 프롬프트 버전으로 모델을 바꾸거나 같은 모델을 다시 실행한 기록도 비교할 수 있습니다. 결과 조회에는 추가 모델 호출이 없습니다.

1. **실모델**에서 기준으로 삼을 버전을 선택합니다. 전체 번호가 최신순으로 보이고 `production`과 `candidate`가 붙은 번호에는 각각 운영·후보가 표시됩니다. 두 사람이 정답을 검토한 개발용 예시와 반복 횟수(1~10회)를 고르고, 제공자·남은 예산·예상 비용을 확인한 뒤 동의하고 실행합니다. 실행 중에는 새 요청을 막습니다. 응답이 끊기면 같은 탭에서 **실행 내역 조회**로 접수한 ID부터 확인합니다.
2. 같은 예시·반복 횟수로 별도 실행합니다. `GET /api/v1/benchmarks/catalog`에서 전체 번호 `promptVersions`와 라벨별 번호 `productionVersion`, `candidateVersion`을 읽습니다. 전체 목록을 제공하지 않는 이전 서버에서는 확인된 라벨의 번호만 보입니다. `POST /api/v1/benchmarks/runs`에 매번 다른 `requestId`, `scenarioIds`, `repeats`, `mode`, `provider`, `estimatedCost`와 실모델용 `promptVersion` 하나를 보냅니다.
3. 같은 예시 ID·반복 번호에서 양쪽이 완료된 쌍만 집계합니다. 같은 프롬프트 버전·해시로 모델이 달라졌다면 호출 설정·검증기·채점 및 평가 코드 중 함께 달라진 항목을 표시합니다. 이런 차이는 모델만 바꾼 효과나 운영 프롬프트 개선의 근거로 쓰지 않습니다. 서로 다른 프롬프트 버전의 개선 여부를 판단할 때는 모델과 설정·코드가 모두 같아야 합니다.
4. **예시별 결과 → 상세**에서 두 실행의 원문·누락·잘못 추가한 조건·방문 일정을 나란히 확인합니다. 여러 회차를 펼쳐 두거나 **모두 접기**를 누를 수 있습니다. 집계가 불가능한 조합은 실행별 목록에서 각각 상세를 엽니다. **실행 ID와 설정 해시**, **호출 ID와 해시**를 펼쳐 각 CSV의 실행 ID·추적 ID·비용·프롬프트 해시와 대조하세요. 서버가 링크를 제공하면 **Langfuse 기록**에서 해당 호출을 엽니다.
5. 두 사람이 여러 예시의 개선과 새 오류, 필수 제약 위반 및 실패·비용을 검토합니다. 채택이 확정되면 담당자가 Langfuse에서 직접 `production`을 옮기고 캐시 만료 후 새 분석의 버전·해시를 확인합니다. 복구할 때는 직전 버전에 `production`을 다시 붙여 같은 절차로 확인합니다. 화면은 라벨을 자동 변경하지 않습니다.

### 일정 반영률과 제외 사유

식사 시간은 후보 패널의 **방문 시간대**에서 수정하거나 끕니다. 같은 식당의 저녁과 17:00~21:00은 한 조건입니다. **예시별 결과 → 상세**에서 방문 일정 아래의 **장소별 제외 사유**를 열람합니다. 한쪽만 방문했다면 같은 행에 그 시각이 표시됩니다.

**정답 기준 일정 반영률**은 모든 정답을 셉니다. **실현 가능한 조건 기준 반영률**은 한 일정에서 함께 지킬 수 있는 최대 정답 수를 분모로 씁니다. 예를 들어 `dev09`의 관덕정을 둘째 날 오후에 방문하면 각각 2/6과 2/2입니다. 두 실행을 비교할 때는 양쪽 모두 측정 가능한 같은 회차만 이 지표에 포함합니다. 이전 기록을 다시 채점했다면 **호출 결과**에 당시 F1도 표시합니다. 내려받은 CSV와 Langfuse에는 실행 당시의 점수가 남습니다.

## 테스트·빌드와 배포

```powershell
node --test
npm run build
npm run preview
```

`npm run build`는 `dist/`에 프로덕션 파일을 생성합니다. `npm run preview`는 빌드 결과를 로컬에서 확인하고 개발 서버와 같은 `/api` 프록시 설정을 사용합니다.

배포 서버는 같은 출처의 `/api`, `/oauth2/authorization/kakao`, `/login/oauth2/code/kakao`를 백엔드로 전달합니다.
`/ws`는 브라우저가 보낸 `Host`와 `Origin`을 유지한 채 WebSocket 업그레이드를 전달합니다.
개발자 화면 `/benchmarks`도 새로고침 시 앱의 `index.html`을 제공합니다.
카카오 인증에서는 브라우저가 사용하는 공개 출처로 콜백 URI를 만들 수 있어야 합니다. `/login`, `/onboarding`, `/signup`, `/boards`, `/boards/new`, `/boards/:boardId`, `/invites/:inviteToken`, `/profile`에는 앱의 `index.html`을 제공합니다.
