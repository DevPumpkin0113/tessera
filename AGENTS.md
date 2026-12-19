# tessera 지침

공통 지침은 전역 설정으로 자동 적용된다. 여기에는 이 프로젝트에만 해당하는 내용만 적는다.

## 프로젝트

- 목적: 오래 쓸 개인용 픽셀아트 에디터. Aseprite를 개인용으로 고쳐 쓰기엔 개발 환경(C++, Skia, CMake)이 무거워서, `cargo` 하나로 빌드되는 환경에서 새로 만든다. 개발은 주로 AI 에이전트가 한다.
- 공개: 소스는 GitHub 공개 저장소에 MIT 라이선스로 둔다(2026-12-11 사용자 결정). Windows 설치 파일은 GitHub Releases로 낸다(2026-12-19 결정, 아래 업데이트). 저장소에 이 PC의 실제 경로를 적지 않는다(경로는 `<agent-kit>/tools.md`). README는 영어(`README.md`)와 한국어(`README.ko.md`) 두 개를 함께 고친다.
- 상태: 3단계 구현. 명령·키맵, HSV 색 선택기와 팔레트 편집, 도구 13종(이동·사각형 선택·올가미·자동 선택·연필·지우개·채우기·스포이트·직선·사각형·타원·텍스트·손)과 선택 영역 변형(뒤집기·회전·크기 조절), 레이어, 프레임(썸네일·재생·어니언 스킨), 칸 격자(사각형·아이소), .aseprite 열기·저장과 PNG 열기·내보내기, 폴더 프로젝트(파일 패널·탭·바깥 변경 반영), 에이전트용 헤드리스 CLI와 실행 중인 앱 연결(`@live`). 기능 차이와 남은 일은 `docs/aseprite-behavior.md`. GPUI로 만든 2단계는 커밋 `b1bed23`에 있다.

## 기술 환경

- 화면: React 19 + TypeScript 6 + Vite 8 (`src/`), 테스트 Vitest, 린트 ESLint, 포맷 Prettier
- 앱: Tauri 2 (`src-tauri/`), Rust 1.100.1 (`rust-toolchain.toml`로 고정), 플러그인 `tauri-plugin-dialog`, `tauri-plugin-clipboard-manager`(경로 복사. 웹 클립보드는 창에 초점이 없으면 실패한다)
- 따를 가이드: `<agent-kit>/guides/desktop-app.md` (화면 확인, 개발 빌드 구분, 빌드 용량)

## 명령어

- 개발 실행: `npm run dev:desktop` (인자: `npm run tauri dev -- -- --canvas 256 --zoom 3`. 파일이나 폴더 경로를 주면 그것을 연다)
- 성능 측정: `npx tauri build --no-bundle` 뒤 `src-tauri/target/release/tessera.exe --canvas 256 --zoom 3 --noise --bench` (창이 앞에 있어야 fps가 맞다. 결과는 터미널에 출력되고 앱이 끝난다)
- 테스트: `npm test`, `npm run test:rust`
- .aseprite 호환 확인: `TESSERA_ASE_DIR=<읽을 폴더> TESSERA_ASE_OUT=<쓸 폴더> cargo test reads_files -- --ignored --nocapture`(`src-tauri`에서). 다시 쓴 파일을 `aseprite.exe -b <파일> --save-as <폴더>/{frame}.png`로 뽑아 원본과 비교한다. Aseprite 저장소의 `tests/sprites/`가 시험 파일로 쓸 만하다
- 에이전트용 CLI: `npm run -s tessera -- help`(사용법), `npm run -s tessera -- ops`(편집 명령). 다른 폴더에서는 전역 명령 `tessera`를 쓴다(저장소에서 `npm link`로 등록, `bin/tessera.js`. `npm run`은 저장소 폴더에서 실행되어 상대 경로가 저장소 기준이 된다). 그림을 만들거나 고칠 때 화면 대신 이것을 쓴다. 결과 확인은 `apply ... --preview <png>`나 `render`로 만든 그림, 또는 `dump` 글자 격자로 한다. 파일 대신 `@live`를 주면 실행 중인 앱에 열린 문서를 사람과 함께 고친다(`apply @live`는 앱에서 실행 취소 한 단계)
- 전체 검사: `npm run check` (타입, 린트, 테스트, 포맷, clippy, Rust 테스트)
- 포맷: `npm run format`, `npm run format:rust`
- 빌드: `npm run build:desktop`
- 로컬 설치: `npm run install-app` (이 폴더 소스를 빌드해 설치된 앱 위에 다시 설치. 직접 고친 것을 써 볼 때)
- 릴리즈: `package.json`·`src-tauri/tauri.conf.json`·`src-tauri/Cargo.toml`의 버전을 같이 올려 커밋하고 `v<버전>` 태그를 push하면 `.github/workflows/release.yml`이 검사·빌드해 Release에 올린다. 서명 비밀 키는 저장소 밖에 두고 GitHub Secrets(`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`)에만 넣는다. 키를 잃으면 설치된 앱이 업데이트를 못 받는다

## 먼저 읽을 문서

- `docs/rendering.md` — 캔버스 렌더링 방식과 측정 결과
- `docs/aseprite-behavior.md` — Aseprite 실제 동작 관찰 기록과 tessera 기능 차이. 기능을 정할 때 먼저 본다
- `docs/keymap.md` — 명령·단축키 구조와 사용자 단축키 파일

## 폴더별 규칙

- `src/core/` — 문서 모델과 편집 로직. React·Tauri에 의존하지 않는다. 편집 동작은 여기서 단위 테스트한다.
- `src/core/ops.ts` — 편집 명령 집합(JSON). CLI가 쓰고, 이후 MCP나 화면 스크립트도 이것을 쓴다. 새 편집 기능을 에이전트에게 열 때는 여기에 명령을 더하고 CLI `ops` 도움말을 함께 고친다.
- `src/cli/` — 에이전트용 CLI(Node, `tsx`로 실행, 타입 설정 `tsconfig.cli.json`). 파일 읽기·쓰기는 Rust 도우미 `tessera-io`(`src-tauri/src/io_tool.rs`)를 부르고, 없으면 처음 실행 때 빌드한다.
- `src/editor/` — 편집기 상태, 입력 해석, 확대·이동 계산, Canvas 2D 렌더러(`renderer.ts`). Tauri 호출은 `platform.ts`만 한다.
- `src/i18n/` — 화면 문구 사전(`en.ts` 기준, `ko.ts`). 화면에 보이는 글자는 코드에 직접 쓰지 않고 키를 더해 `t()`로 읽는다. 안내문은 두지 않고 툴팁도 이름 정도로 짧게 둔다.
- `src/ui/` — React 화면. 상태는 `useEditor()`로 읽고 조작은 `Editor` 메서드로 넘긴다. 우클릭은 브라우저 메뉴를 띄우지 않고 tessera 패널(`useContextMenu`)만 쓴다(`docs/keymap.md` 우클릭 패널). 숫자 입력·드롭다운·체크박스·슬라이더·대화상자는 `src/ui/controls/`의 공용 컴포넌트를 쓰고 브라우저 기본 컨트롤(`<select>` 등)을 직접 두지 않는다. 기본 `<select>`는 펼친 목록이 운영체제 모양으로 뜨고, 컨트롤마다 초점·단축키 처리가 달라져서다. 글자 버튼은 `controls/Button`, 글자 입력은 `controls/TextField`를 쓴다. 크기는 `styles.css`의 기준값(`--header-h` 패널 머리, `--row-h` 목록 한 줄, `--button-h` 글자 버튼)을 따르고, 아이콘은 도구 옵션 줄 16px·패널과 메뉴 14px로 두며 선 굵기는 CSS 전역(`.tabler-icon`)에서만 정한다. 지금 고른 것은 목록(파일·레이어·메뉴)은 파란 채움, 썸네일은 파란 테두리, 탭은 위쪽 파란 선으로 보인다.
- `src-tauri/` — 파일 읽기·쓰기, 시스템 클립보드 그림(`clipboard.rs`), 실행 인자, 에이전트 연결 서버(`live.rs`), 프로젝트 폴더 목록·변경 감시와 파일 패널의 이름 바꾸기·새 폴더·휴지통·탐색기 보기(`project.rs`)만 맡는다. 서버는 요청을 화면 쪽(`src/editor/live.ts`)에 넘길 뿐 문서를 직접 만지지 않는다. 픽셀 데이터는 JSON이 아니라 바이트로 주고받는다(`lib.rs`의 `load_image`, `save_png`, `load_sprite`, `save_sprite`). 스프라이트는 JSON 머리말 뒤에 셀 바이트를 붙인 묶음으로 주고받는다(`src-tauri/src/sprite.rs`).
- `src-tauri/icons/` — 앱 아이콘. 원본은 `source/`의 64·32·16px .aseprite(작은 크기는 줄이지 않고 따로 그렸다)다. 큰 PNG는 64px를 정수 배로 키우고, `icon.ico`에는 16·32는 원본을, 48 이상은 정수 배로 키운 그림을 넣는다. 타이틀바용 `src/assets/app-icon.png`는 32px 원본이다. 아이콘만 바꾸면 `tauri dev`가 exe를 다시 빌드하지 않아 작업 표시줄에 예전 아이콘이 남는다.

## 작업 주의

- 화면을 바꾸면 실제 창을 띄워 확인한다. 사용자 화면을 조작하지 않도록 `npm run -s devapp -- start [파일|폴더]`로 띄우고 `shot`·`key`·`click`·`drag`·`wheel`·`eval`로 확인한 뒤 `stop`으로 끈다(`scripts/devapp.mjs`, WebView2 디버그 포트). 창이 최소화돼 있어도 된다. 설정 파일과 `live.json`은 `start`가 백업하고 `stop`이 되돌린다. 확대 상태의 선명도는 캡처를 확대해서 본다.
- 운영체제 대화상자(파일 선택, 확인 창)처럼 웹 화면 밖은 devapp으로 보이지 않는다. 그때만 사용자에게 알리고 computer-use를 쓴다. 개발 빌드 창에 접근하려면 `request_access`에 exe 전체 경로(`src-tauri/target/debug/tessera.exe`)를 준다. 이름(`tessera`)으로는 찾지 못한다.
- 단축키는 `KeyboardEvent.code`(물리 키)로 판단한다. Shift로 바뀐 글자(`'` → `"`)나 자판 배치와 상관없게 하기 위해서다.
- npm `@tauri-apps/api`·`@tauri-apps/cli`는 Rust `tauri` 크레이트와 마이너 버전까지 맞춘다. 다르면 `tauri dev`가 경고한다.
- PowerShell 5.1의 `Get-Content`/`Set-Content`로 소스를 고치지 않는다. UTF-8 한글이 깨지고 BOM이 붙는다.
- `rustc`가 동시에 여러 개 뜨는 것은 cargo의 병렬 빌드다. 의존성을 새로 빌드할 때 CPU를 많이 쓰므로 `.cargo/config.toml`에서 `jobs = 8`(코어 16개의 절반)로 제한했다.

## 확정된 결정

- UI는 Tauri(웹 화면 + Rust) — 개발이 쉬운 환경이 목적이라서. 화면 수정이 Vite로 바로 반영되고, HTML/CSS/TS는 에이전트가 다룰 자료가 가장 많고, Tauri 2는 안정판이다. 검토한 대안: GPUI(정식 버전 전 스냅샷이라 유지 위험이 크고 자료가 적다. Windows 렌더러가 linear 샘플링 고정이라 캔버스를 우회해 그려야 했다. `hot-reload` 기능은 시험하지 않았다), egui(한 언어로 단순하지만 다듬은 데스크톱 UI를 만들기 어렵다).
  - 2026-12-09 변경: 1·2단계는 GPUI(`gpui-pre` 0.3.16 + `gpui-kit` 0.13.0)로 만들어 동작까지 확인했다. 처음 선택 이유에 "Rust UI(GPUI) 학습"이 있었으나 사용자가 학습은 목적이 아니라고 정정했고, 목적(개발이 쉬운 환경)에 맞춰 Tauri로 바꿨다.
- 화면은 React + TypeScript + Vite — 사용자의 다른 Tauri 프로젝트와 같은 구성이라 설정과 관례를 그대로 쓴다. 대안: Svelte.
- 편집 로직(문서, 실행 취소, 도구)은 TypeScript로 화면 쪽에 둔다 — 수정이 바로 반영되고 획마다 IPC를 거치지 않는다. Rust는 파일 읽기·쓰기(PNG 인코딩·디코딩, 이후 .aseprite)만 맡는다. 대안: Rust core를 WASM으로(빌드 단계 추가), Rust 백엔드 + IPC(드래그마다 통신).
- 캔버스는 Canvas 2D로 그린다 — `imageSmoothingEnabled = false`로 확대해도 흐리지 않고 코드가 단순하다. 렌더러를 모듈 하나로 분리해 두고, 큰 캔버스나 레이어가 많아 느려지면 그 모듈만 WebGL로 바꾼다. 대안: WebGL(셰이더·텍스처 관리 코드가 처음부터 많다).
- PNG 디코딩·인코딩은 Rust(`image` 크레이트)에서 한다 — Canvas는 내부를 premultiplied alpha로 저장해 반투명 픽셀 값이 바뀔 수 있어서. 화면 쪽은 RGBA 바이트만 주고받는다.
- 확대 배율은 캔버스 픽셀당 장치 픽셀 수(정수)로 정한다 — 화면 배율과 상관없이 픽셀이 같은 크기로 보이게. 1배 아래 축소(50·25·12.5%)는 큰 그림을 한눈에 보려고 2026-12-10 사용자 요청으로 더했다.
- 문서 모델은 Aseprite 구조를 따른다: `Document`(`src/core/document.ts`)가 레이어(아래 → 위) × 프레임을 갖고, 칸마다 셀 그림(`PixelImage`, 캔버스 크기, 비면 `null`)을 둔다. 화면에서는 셀을 드러내지 않고 레이어 목록과 프레임 줄로 나눠 보여 준다. .aseprite의 셀 위치·크기는 Rust 쪽(`src-tauri/src/aseprite.rs`)이 맞춘다: 쓸 때 투명한 테두리를 잘라 내고, 읽을 때 캔버스 크기로 펼친다. tessera에 없는 기능(그룹, 태그, 혼합 모드, 타일맵 등)은 읽을 때 바꾸거나 버리고 경고 창으로 알린다.
- 실행 취소는 편집 객체(`undo`/`redo`) 목록이다. 픽셀 편집 묶음, 레이어·프레임 조작이 각각 한 단계다. 선택 영역 변경과 레이어 보이기는 기록하지 않는다.
- 기본 단축키는 Aseprite 기본 키(`data/gui.xml`)를 따른다. tessera에 있는 명령만 맞추고, tessera에만 있는 명령은 Aseprite에 비슷한 키가 없으면 따로 정한다. 명령 ID 목록과 키맵 표를 나누고, 사용자 파일 `keymap.json`이 덮어쓴다(`docs/keymap.md`).
  - 변경 기록: 처음에는 Aseprite 키를 따랐고, 2026-12-09 사용자 결정으로 개인 키맵으로 바꿨다가, 같은 날 다시 Aseprite 기본 키로 되돌렸다(사용자 결정). 다르게 쓰고 싶은 키는 기본값을 바꾸지 않고 `keymap.json`으로 덮는다.
- Aseprite 참고 방침:
  - 문서 구조, 기능 구성, UX, 기본 단축키는 Aseprite를 참고한다(위 단축키 결정).
  - Aseprite 코드는 복사하거나 번역하지 않는다. EULA는 Aseprite 자체를 개인용으로 고치는 것만 허용하고(`EULA.txt:30`), 코드를 다른 프로그램으로 옮기는 것까지 허용하는지는 불명확하다. tessera를 온전히 소유하고 MIT로 공개하기 위해서이기도 하다. Aseprite의 그림·아이콘·시험 파일도 저장소에 넣지 않는다.
  - 참고 자료는 공개 파일 명세(Aseprite 저장소 `docs/ase-file-specs.md`), Lua API 문서, 실제 프로그램 동작, 저장소 `data/`의 기능 정의 파일(`gui.xml` 메뉴·명령·단축키, `pref.xml` 설정 항목, `strings/en.ini` 화면 문구)이다. 기능 목록을 파악하는 데만 쓰고 내용을 옮기지 않는다.
  - 저장소 `src/` 코드는 읽지 않는다. 구현을 보면 tessera 코드가 닮아 가 위 금지를 지키기 어렵다. 얕은 클론의 위치는 `<agent-kit>/tools.md`.
  - 2026-12-09 사용자 결정으로 `data/` 파일을 추가했다. 이전에는 명세·Lua 문서·실제 동작만 허용했다.
  - .aseprite 읽기·쓰기는 Rust 쪽에서 처리한다. 2026-12-09 확인: `asefile` 0.3.8(MIT), `aseprite-loader` 0.4.2(MIT OR Apache-2.0), `ase` 0.1.3, `aseprite` 0.1.3 모두 읽기 전용이라 쓰기는 명세를 보고 직접 구현한다.
- 기본 저장 형식은 .aseprite, PNG는 내보내기로 둔다(2026-12-09 사용자 결정). 문서 모델이 Aseprite 구조라 변환이 적고, Aseprite와 같은 파일을 오갈 수 있고, 저장 형식을 하나만 유지하면 된다. Aseprite에 없는 tessera 정보는 명세의 user data에 담는다. 검토한 대안: 자체 형식(JSON + PNG 묶음)에 .aseprite 가져오기·내보내기(형식 두 개를 유지해야 한다), PNG만(레이어·프레임이 저장되지 않는다).
- 개발 빌드는 창 제목 `tessera (dev)`, 회색 작업 표시줄 아이콘, 타이틀바의 회색 아이콘과 `dev` 표시로 구분한다.
- 화면 배치(2026-12-09 시안 비교로 결정): 커스텀 타이틀바(메뉴 포함, 시스템 장식 끔) → 도구 옵션 줄 → 왼쪽 도구 아이콘 줄 · 캔버스 · 오른쪽 패널(위 전경·배경색과 큰 팔레트, 아래 레이어. 색 선택기와 팔레트는 제목 하나인 "Color" 영역으로 합쳤다 — 따로 두면 팔레트 버튼이 어느 영역 것인지 헷갈려서, 2026-12-09 사용자 결정) → 상태 막대. 팔레트는 늘 보이게 둔다(Aseprite의 장점). 레이어와 프레임은 문서 구조는 Aseprite대로(레이어 × 프레임, 셀) 두되 화면에서는 레이어 목록과 아래 프레임 썸네일 줄로 나누고 셀은 드러내지 않는다. 프레임이 하나면 프레임 줄을 접는다. 검토한 대안: Aseprite식(팔레트 왼쪽·도구 오른쪽·타임라인 격자), 팔레트 왼쪽·레이어 오른쪽(D안), 떠 있는 도구 막대만 둔 최소 화면.
  - 2026-12-09 변경(사용자 결정, 프로젝트 열기와 함께): 왼쪽에 접을 수 있는 파일 패널을 두고, 도구 아이콘 줄은 캔버스 아래쪽 가운데에 떠 있는 막대로 옮겼다. 막대는 주요 도구(이동·사각형 선택·연필·지우개·채우기·스포이트, `PRIMARY_TOOLS`)와 지금 도구만 보이게 접어 두고 펼치면 모든 도구가 보인다. 그리는 동안은 흐려지고, 화면 맞춤은 막대 자리를 비운다. 캔버스 위에는 열린 문서 탭 줄을 둔다. 검토한 대안: 도구 줄을 왼쪽에 그대로 두기(A안, 추천했으나 사용자가 떠 있는 막대를 골랐다), 도구를 아래 고정 가로 줄로(캔버스 높이가 줄어든다).
- 앱 전체 설정(언어, 우클릭 동작)과 단축키 목록은 설정 화면(File → Settings…)에 두고, 메뉴에는 화면 버튼만으로 부족한 명령만 둔다(2026-12-09 사용자 결정: 메뉴와 화면이 겹쳐 복잡해 보여서). 도구 메뉴, 확대 단계 목록은 메뉴에서 뺐다(도구 줄과 숫자 키로 쓰고, 키는 설정 화면 목록에서 본다). 부하 시험은 개발 빌드 메뉴에만 둔다. 도구 옵션은 자주 바꾸므로 설정 화면이 아니라 도구 옵션 줄에 둔다.
- 에이전트용 입구는 헤드리스 CLI로 먼저 만든다(2026-12-09 사용자 결정: "에이전트 기준으로 편한 방식, 사람용은 GUI로 따로"). 앱을 띄울 필요가 없고, 셸만 있으면 어떤 에이전트든 쓰고, 결과가 파일로 남고, 미리보기 PNG와 글자 격자로 결과를 바로 확인할 수 있어서다. 편집 명령은 `src/core/ops.ts` 하나에 두고 CLI는 그 위의 입구다. 검토한 대안: 실행 중인 앱에 MCP 서버(사용자가 보며 함께 고치기 좋지만 앱이 떠 있어야 한다. 필요하면 같은 명령 집합 위에 나중에 붙인다), 앱 안 스크립트(Aseprite Lua 방식. API 설계·결과 전달 경로가 따로 필요하다). 파일 형식 코드를 둘로 만들지 않으려고 CLI도 Rust 파일 코드를 도우미 바이너리로 부른다.
  - 2026-12-09 추가(사용자 결정: 사람과 에이전트가 동시에 작업): 앱이 `127.0.0.1` 빈 포트에 로컬 서버를 열고 포트·토큰을 설정 폴더 `live.json`에 적는다. CLI는 파일 대신 `@live`를 받아 같은 명령 집합을 앱에 보낸다. 문서의 주인은 화면 하나라 충돌이 없고, 에이전트 편집 묶음이 실행 취소 한 단계로 사람 편집과 같은 기록에 쌓인다. 사람이 획을 긋는 중이면 끝날 때까지 기다린다. 검토한 대안: 파일 감시 후 다시 읽기(저장 전 그림을 서로 못 보고 실행 취소 기록이 끊긴다), MCP 서버(같은 서버 위에 필요할 때 붙인다).
- 업데이트는 Tauri updater(`tauri-plugin-updater`)와 GitHub Releases로 한다(2026-12-19 사용자 결정). 설정 화면이 `latest.json`으로 새 버전을 확인하고, 받은 설치 파일의 서명을 확인한 뒤 저장 확인을 거쳐 설치하면 설치 프로그램이 앱을 다시 켠다. 업데이트 파일(`.sig`, `latest.json`)은 CI에서만 만든다(`src-tauri/tauri.release.conf.json`). 로컬 빌드가 서명 키 없이 돌게 하려고서다. 릴리즈는 `v*` 태그 push 때만 나간다. 검토한 대안: CodePet식 직접 구현(해시 목록만으로 검증해 서명보다 약하다), main push마다 릴리즈(버전을 안 올리면 아무것도 안 나가 헷갈린다), git pull 후 다시 빌드(앱 쓰는 PC에 소스와 Rust·Node가 있어야 한다).
  - 이전 결정: 소스 폴더에서 다시 빌드해 설치했다(`src-tauri/src/update.rs`, 앱이 빌드 커밋과 저장소 HEAD를 비교). 저장소를 공개하며 GitHub에서 받을 수 있게 바꿨다. `scripts/install.ps1`은 로컬 설치용으로 남겼다.
- 프로젝트는 폴더로 연다(2026-12-09 사용자 결정). 프로젝트 파일을 따로 두지 않고, 폴더 안 그림 파일을 왼쪽 패널에 보이며, 문서는 탭으로 여러 개 연다(실행 취소·팔레트·확대 상태는 탭마다). 파일 패널은 VS Code처럼 한 번 누르면 미리보기 탭(기울임, 다음 미리보기가 바꿔 씀), 두 번 누르거나 고치면 고정 탭이다(2026-12-10 사용자 요청: 누를 때마다 탭이 쌓여 불편해서). 마지막 폴더는 다음 실행 때 다시 연다. 에이전트가 CLI로 파일을 고치면 폴더 감시로 알아채, 앱에서 고치지 않은 탭은 바로 다시 읽고 고친 것이 있으면 묻는다. 앱 자신의 저장은 파일 표시(수정 시각·크기)로 가려 다시 읽지 않는다. `@live`는 지금 탭이 대상이다. 검토한 대안: 프로젝트 파일(`.tessera.json`)에 공용 팔레트·내보내기 설정을 묶기(형식이 하나 늘어 필요해질 때 더한다), 한 번에 한 파일만 열기.
- 미리보기 창(F7)은 같은 화면 코드를 `?view=preview`로 띄운 두 번째 Tauri 창이다(2026-12-10 사용자 요청: 따로 움직이는 창, 직접 그린 제목줄, 투명 배경). 문서는 메인 창만 갖고, 메인 창이 합친 RGBA를 `BroadcastChannel`로 보낸다(`src/editor/previewLink.ts`). 같은 출처 두 웹 화면이라 바이트를 그대로 넘길 수 있어서다. 검토한 대안: Rust 이벤트로 중계(바이트를 JSON으로 바꿔야 한다), 메인 창 안 떠 있는 패널(창 밖으로 옮길 수 없다).
- 개발 서버 포트는 1430이다. 다른 Tauri 프로젝트의 기본 포트 1420과 겹치지 않게 따로 잡았다.
- 브랜치: 기본 `main`, 개발 `develop`. `main`은 아직 없다.
