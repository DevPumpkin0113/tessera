# tessera 지침

공통 지침은 전역 설정으로 자동 적용된다. 여기에는 이 프로젝트에만 해당하는 내용만 적는다.

## 프로젝트

- 목적: 오래 쓸 개인용 픽셀아트 에디터. Aseprite를 개인용으로 고쳐 쓰기엔 개발 환경(C++, Skia, CMake)이 무거워서, `cargo` 하나로 빌드되는 환경에서 새로 만든다. 배포 계획은 없다. 개발은 주로 AI 에이전트가 한다.
- 상태: 2단계(Aseprite식 조작, 획 단위 실행 취소, PNG 열기·저장, 새 스프라이트 창, 전경·배경색과 색 선택기) 구현. 3단계 범위는 사용자 승인 대기.

## 기술 환경

- 언어: Rust 1.100.1 (`rust-toolchain.toml`로 고정. GPUI가 최신 안정판을 요구한다)
- UI: GPUI = crates.io `gpui-pre` =0.3.16 (Zed 저장소 스냅샷), 위젯은 `gpui-kit` =0.13.0 (gpui-component 포함, 같은 `gpui-pre`를 고정)
- 따를 가이드: `<agent-kit>/guides/desktop-app.md` (화면 확인, 개발 빌드 구분, 빌드 용량)

## 명령어

- 개발 실행: `cargo run -p tessera` (인자: `--canvas <크기>`, `--zoom <배율>`)
- 성능 측정: `cargo run -p tessera --release -- --canvas 256 --zoom 3 --noise --bench` (창이 앞에 있어야 fps가 맞다)
- 테스트: `cargo test --workspace`
- 린트·포맷: `cargo clippy --workspace --all-targets`, `cargo fmt --all`
- 빌드: `cargo build --release`

## 먼저 읽을 문서

- `docs/rendering.md` — 캔버스 렌더링 방식, GPUI 이미지 샘플링 제약, 측정 결과
- `docs/aseprite-behavior.md` — Aseprite 실제 동작·단축키 관찰 기록과 tessera 기능 차이. 기능·단축키를 정할 때 먼저 본다

## 폴더별 규칙

- `crates/tessera-core/` — 문서 모델과 편집 로직. GPUI 등 UI 크레이트에 의존하지 않는다. 편집 동작은 여기서 단위 테스트한다.
- `crates/tessera-app/` — GPUI 앱. 화면과 입력만 다루고 편집 규칙은 core를 호출한다.
- `crates/tessera-app/src/canvas/compare.rs` — 렌더링 비교·측정용. 기본 경로에 쓰지 않는다.

## 작업 주의

- 화면을 바꾸면 실제 창을 띄워 확인한다. 확대 상태의 선명도는 화면 캡처를 확대해서 본다.
- computer-use로 확인할 때 `open_application`은 떠 있는 tessera를 앞으로 가져오지 않고 새 프로세스를 띄운다. 창이 겹쳐 두 개가 되므로, 띄운 뒤에는 창을 클릭해 앞으로 가져온다.
- Windows에서 GPUI는 Shift로 바뀐 문장부호를 바뀐 글자로 주고 shift를 끈다(Ctrl+Shift+' → key `"`, shift=false). 영문자는 shift가 켜진 채 온다. 단축키 비교 때 주의한다.
- GPUI 버전을 올릴 때는 gpui-component(현재 gpui-kit) 최신판이 고정한 `gpui-pre` 버전에 맞추고, `docs/rendering.md`의 "다시 검토할 조건"을 확인한다.
- PowerShell 5.1의 `Get-Content`/`Set-Content`로 소스를 고치지 않는다. UTF-8 한글이 깨지고 BOM이 붙는다.
- `rustc`가 동시에 여러 개 뜨는 것은 cargo의 병렬 빌드다. 의존성을 새로 빌드할 때(첫 빌드, 의존성·profile 변경) CPU를 많이 쓰므로 `.cargo/config.toml`에서 `jobs = 8`(코어 16개의 절반)로 제한했다.

## 확정된 결정

- UI는 Tauri(웹 화면 + Rust) — 개발이 쉬운 환경이 목적이라서. 화면 수정이 Vite로 바로 반영되고, HTML/CSS/TS는 에이전트가 다룰 자료가 가장 많고, Tauri 2는 안정판이다. 검토한 대안: GPUI(정식 버전 전 스냅샷이라 유지 위험이 크고 자료가 적다. Windows 렌더러가 linear 샘플링 고정이라 캔버스를 우회해 그려야 했다. `hot-reload` 기능은 시험하지 않았다), egui(한 언어로 단순하지만 다듬은 데스크톱 UI를 만들기 어렵다).
  - 2026-12-09 변경: 1·2단계는 GPUI(`gpui-pre` 0.3.16 + `gpui-kit` 0.13.0)로 만들어 동작까지 확인했다. 처음 선택 이유에 "Rust UI(GPUI) 학습"이 있었으나 사용자가 학습은 목적이 아니라고 정정했고, 목적(개발이 쉬운 환경)에 맞춰 Tauri로 바꿨다.
- 캔버스는 장치 픽셀 크기로 키운 타일 이미지로 그린다 — GPUI Windows 렌더러가 linear 샘플링 고정이라서. 근거와 측정은 `docs/rendering.md`.
- 확대 배율은 캔버스 픽셀당 장치 픽셀 수(정수)로 정한다 — 화면 배율과 상관없이 픽셀이 같은 크기로 보이게.
- 문서 모델은 Aseprite 구조(Sprite/Layer/Frame/Cel/Image)를 따라 넓힌다. 지금의 `Image`가 Cel이 가리킬 픽셀 버퍼다.
- Aseprite 참고 방침:
  - 문서 구조, 기능 구성, 단축키, UX는 Aseprite를 참고한다.
  - Aseprite 코드는 복사하거나 번역하지 않는다. EULA는 Aseprite 자체를 개인용으로 고치는 것만 허용하고(`EULA.txt:30`), 코드를 다른 프로그램으로 옮기는 것까지 허용하는지는 불명확하다. tessera를 온전히 소유하기 위해서이기도 하다(배포 계획이 없어도 유지한다).
  - 참고 자료는 공개 파일 명세(Aseprite 저장소 `docs/ase-file-specs.md`), Lua API 문서, 실제 프로그램 동작, 저장소 `data/`의 기능 정의 파일(`gui.xml` 메뉴·명령·단축키, `pref.xml` 설정 항목, `strings/en.ini` 화면 문구)이다. 기능 목록을 파악하는 데만 쓰고 내용을 옮기지 않는다.
  - 저장소 `src/` 코드는 읽지 않는다. 구현을 보면 tessera 코드가 닮아 가 위 금지를 지키기 어렵다. 클론 위치: `C:/github-reference/aseprite`(얕은 클론).
  - 2026-12-09 사용자 결정으로 `data/` 파일을 추가했다. 이전에는 명세·Lua 문서·실제 동작만 허용했다.
  - .aseprite 읽기·쓰기는 이후 단계 목표다. 기존 크레이트 후보: `asefile` 0.3.8(2024-03), `aseprite-loader` 0.4.2(2026-02). 쓰기 지원과 라이선스는 아직 확인하지 않았다.
- 개발 빌드는 창 제목을 `tessera (dev)`로 구분한다. 커스텀 타이틀바와 아이콘 회색 처리(`desktop-app.md`)는 아직 하지 않았다.
- 브랜치: 기본 `main`, 개발 `develop`. 첫 커밋 전이라 `main`은 아직 없다.
