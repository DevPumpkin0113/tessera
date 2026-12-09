# tessera 지침

공통 지침은 전역 설정으로 자동 적용된다. 여기에는 이 프로젝트에만 해당하는 내용만 적는다.

## 프로젝트

- 목적: 오래 쓸 개인용 픽셀아트 에디터. Aseprite를 개인용으로 고쳐 쓰기엔 개발 환경(C++, Skia, CMake)이 무거워서, `cargo` 하나로 빌드되는 환경에서 새로 만든다. 배포 계획은 없다. 개발은 주로 AI 에이전트가 한다.
- 상태: 2단계(Aseprite식 조작, 획 단위 실행 취소, PNG 열기·저장, 새 스프라이트 창, 전경·배경색과 색 선택기)를 Tauri로 옮겨 구현. 3단계 범위는 사용자 승인 대기. GPUI로 만든 같은 단계는 커밋 `b1bed23`에 있다.

## 기술 환경

- 화면: React 19 + TypeScript 6 + Vite 8 (`src/`), 테스트 Vitest, 린트 ESLint, 포맷 Prettier
- 앱: Tauri 2 (`src-tauri/`), Rust 1.100.1 (`rust-toolchain.toml`로 고정), 플러그인 `tauri-plugin-dialog`
- 따를 가이드: `<agent-kit>/guides/desktop-app.md` (화면 확인, 개발 빌드 구분, 빌드 용량)

## 명령어

- 개발 실행: `npm run dev:desktop` (인자: `npm run tauri dev -- -- --canvas 256 --zoom 3`)
- 성능 측정: `npx tauri build --no-bundle` 뒤 `src-tauri/target/release/tessera.exe --canvas 256 --zoom 3 --noise --bench` (창이 앞에 있어야 fps가 맞다. 결과는 터미널에 출력되고 앱이 끝난다)
- 테스트: `npm test`, `npm run test:rust`
- 전체 검사: `npm run check` (타입, 린트, 테스트, 포맷, clippy, Rust 테스트)
- 포맷: `npm run format`, `npm run format:rust`
- 빌드: `npm run build:desktop`

## 먼저 읽을 문서

- `docs/rendering.md` — 캔버스 렌더링 방식과 측정 결과
- `docs/aseprite-behavior.md` — Aseprite 실제 동작·단축키 관찰 기록과 tessera 기능 차이. 기능·단축키를 정할 때 먼저 본다

## 폴더별 규칙

- `src/core/` — 문서 모델과 편집 로직. React·Tauri에 의존하지 않는다. 편집 동작은 여기서 단위 테스트한다.
- `src/editor/` — 편집기 상태, 입력 해석, 확대·이동 계산, Canvas 2D 렌더러(`renderer.ts`). Tauri 호출은 `platform.ts`만 한다.
- `src/ui/` — React 화면. 상태는 `useEditor()`로 읽고 조작은 `Editor` 메서드로 넘긴다.
- `src-tauri/` — 파일 읽기·쓰기와 실행 인자만 맡는다. 픽셀 데이터는 JSON이 아니라 바이트로 주고받는다(`lib.rs`의 `load_image`, `save_png`).

## 작업 주의

- 화면을 바꾸면 실제 창을 띄워 확인한다. 확대 상태의 선명도는 화면 캡처를 확대해서 본다.
- computer-use로 개발 빌드 창에 접근하려면 `request_access`에 exe 전체 경로(`src-tauri/target/debug/tessera.exe`)를 준다. 이름(`tessera`)으로는 찾지 못한다.
- 단축키는 `KeyboardEvent.code`(물리 키)로 판단한다. Shift로 바뀐 글자(`'` → `"`)나 자판 배치와 상관없게 하기 위해서다.
- npm `@tauri-apps/api`·`@tauri-apps/cli`는 Rust `tauri` 크레이트와 마이너 버전까지 맞춘다. 다르면 `tauri dev`가 경고한다.
- PowerShell 5.1의 `Get-Content`/`Set-Content`로 소스를 고치지 않는다. UTF-8 한글이 깨지고 BOM이 붙는다.
- `rustc`가 동시에 여러 개 뜨는 것은 cargo의 병렬 빌드다. 의존성을 새로 빌드할 때 CPU를 많이 쓰므로 `.cargo/config.toml`에서 `jobs = 8`(코어 16개의 절반)로 제한했다.

## 확정된 결정

- UI는 Tauri(웹 화면 + Rust) — 개발이 쉬운 환경이 목적이라서. 화면 수정이 Vite로 바로 반영되고, HTML/CSS/TS는 에이전트가 다룰 자료가 가장 많고, Tauri 2는 안정판이다. 검토한 대안: GPUI(정식 버전 전 스냅샷이라 유지 위험이 크고 자료가 적다. Windows 렌더러가 linear 샘플링 고정이라 캔버스를 우회해 그려야 했다. `hot-reload` 기능은 시험하지 않았다), egui(한 언어로 단순하지만 다듬은 데스크톱 UI를 만들기 어렵다).
  - 2026-12-09 변경: 1·2단계는 GPUI(`gpui-pre` 0.3.16 + `gpui-kit` 0.13.0)로 만들어 동작까지 확인했다. 처음 선택 이유에 "Rust UI(GPUI) 학습"이 있었으나 사용자가 학습은 목적이 아니라고 정정했고, 목적(개발이 쉬운 환경)에 맞춰 Tauri로 바꿨다.
- 화면은 React + TypeScript + Vite — 기존 Tauri 프로젝트(oxidoc 등)와 같은 구성이라 설정과 관례를 그대로 쓴다. 대안: Svelte.
- 편집 로직(문서, 실행 취소, 도구)은 TypeScript로 화면 쪽에 둔다 — 수정이 바로 반영되고 획마다 IPC를 거치지 않는다. Rust는 파일 읽기·쓰기(PNG 인코딩·디코딩, 이후 .aseprite)만 맡는다. 대안: Rust core를 WASM으로(빌드 단계 추가), Rust 백엔드 + IPC(드래그마다 통신).
- 캔버스는 Canvas 2D로 그린다 — `imageSmoothingEnabled = false`로 확대해도 흐리지 않고 코드가 단순하다. 렌더러를 모듈 하나로 분리해 두고, 큰 캔버스나 레이어가 많아 느려지면 그 모듈만 WebGL로 바꾼다. 대안: WebGL(셰이더·텍스처 관리 코드가 처음부터 많다).
- PNG 디코딩·인코딩은 Rust(`image` 크레이트)에서 한다 — Canvas는 내부를 premultiplied alpha로 저장해 반투명 픽셀 값이 바뀔 수 있어서. 화면 쪽은 RGBA 바이트만 주고받는다.
- 확대 배율은 캔버스 픽셀당 장치 픽셀 수(정수)로 정한다 — 화면 배율과 상관없이 픽셀이 같은 크기로 보이게.
- 문서 모델은 Aseprite 구조(Sprite/Layer/Frame/Cel/Image)를 따라 넓힌다. 지금의 `PixelImage`(`src/core/image.ts`)가 Cel이 가리킬 픽셀 버퍼다.
- Aseprite 참고 방침:
  - 문서 구조, 기능 구성, 단축키, UX는 Aseprite를 참고한다.
  - Aseprite 코드는 복사하거나 번역하지 않는다. EULA는 Aseprite 자체를 개인용으로 고치는 것만 허용하고(`EULA.txt:30`), 코드를 다른 프로그램으로 옮기는 것까지 허용하는지는 불명확하다. tessera를 온전히 소유하기 위해서이기도 하다(배포 계획이 없어도 유지한다).
  - 참고 자료는 공개 파일 명세(Aseprite 저장소 `docs/ase-file-specs.md`), Lua API 문서, 실제 프로그램 동작, 저장소 `data/`의 기능 정의 파일(`gui.xml` 메뉴·명령·단축키, `pref.xml` 설정 항목, `strings/en.ini` 화면 문구)이다. 기능 목록을 파악하는 데만 쓰고 내용을 옮기지 않는다.
  - 저장소 `src/` 코드는 읽지 않는다. 구현을 보면 tessera 코드가 닮아 가 위 금지를 지키기 어렵다. 클론 위치: `C:/github-reference/aseprite`(얕은 클론).
  - 2026-12-09 사용자 결정으로 `data/` 파일을 추가했다. 이전에는 명세·Lua 문서·실제 동작만 허용했다.
  - .aseprite 읽기·쓰기는 이후 단계 목표다. Rust 쪽에서 처리한다. 기존 크레이트 후보: `asefile` 0.3.8(2024-03), `aseprite-loader` 0.4.2(2026-02). 쓰기 지원과 라이선스는 아직 확인하지 않았다.
- 개발 빌드는 창 제목 `tessera (dev)`와 회색 작업 표시줄 아이콘으로 구분한다. 커스텀 타이틀바(`desktop-app.md`)는 아직 하지 않았다.
- 개발 서버 포트는 1430이다. oxidoc(1420)과 동시에 띄울 수 있게 따로 잡았다.
- 브랜치: 기본 `main`, 개발 `develop`. `main`은 아직 없다.
