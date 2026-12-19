# tessera

[English](README.md)

Windows용 개인 픽셀아트 에디터다. Tauri 2로 만들었고 화면은 React + TypeScript, 파일 읽기·쓰기는 Rust가 맡는다. 개발은 주로 AI 코딩 에이전트가 하고, 에이전트도 그림을 그리고 고칠 수 있게 화면 없이 쓰는 CLI가 함께 있다.

tessera는 독립 프로젝트이며 Aseprite나 Igara Studio와 관련이 없고 그들의 승인을 받지 않았다. `.aseprite` 파일은 공개된 파일 형식 명세를 보고 읽고 쓰며, 기본 단축키는 손에 익은 대로 쓰도록 Aseprite를 따른다. Aseprite의 소스 코드와 에셋은 쓰지 않는다.

## 기능

- 도구: 이동, 사각형 선택, 올가미, 자동 선택, 연필, 지우개, 채우기, 스포이트, 직선, 사각형, 타원, 텍스트, 손
- 선택 영역 변형(뒤집기, 회전, 크기 조절), 레이어(잠금, 순서 바꾸기, 합치기), 프레임(썸네일, 재생, 어니언 스킨)
- HSV 색 선택기와 팔레트 편집, 픽셀 격자와 칸 격자(사각형, 아이소)
- `.aseprite` 열기·저장, PNG 열기·내보내기
- 다른 프로그램과 그림 복사·붙여넣기, 새 그림으로 붙여넣기, 그림 파일을 캔버스에 끌어다 놓기
- 폴더 프로젝트(파일 패널, 탭, 바깥에서 바뀐 파일 다시 읽기)
- 따로 움직이는 미리보기 창, 펜·터치 입력(두 손가락 이동·확대)
- 에이전트용 `tessera` CLI: JSON 편집 명령, 미리보기, 스프라이트 시트 내보내기, 글자 격자, 실행 중인 앱에 열린 문서 함께 고치기(`@live`)

남은 일과 Aseprite와의 기능 차이는 [docs/aseprite-behavior.md](docs/aseprite-behavior.md)에 있다.

## 설치

[Releases](https://github.com/DevPumpkin0113/tessera/releases)에서 Windows 설치 파일(`tessera_<버전>_x64-setup.exe`)을 받는다. 앱은 파일 → 설정에서 새 버전을 확인하고 스스로 업데이트한다.

## 빌드

필요한 것: Node.js 20.6+, Rust(툴체인은 `rust-toolchain.toml`이 고정), Windows용 Tauri 2 준비물(C++ 워크로드를 넣은 Visual Studio Build Tools, WebView2).

```sh
npm install
npm run dev:desktop      # 개발 모드로 실행
npm run build:desktop    # 앱 빌드
npm run check            # 타입, 린트, 테스트, 포맷, clippy, Rust 테스트
```

CLI 사용법: `npm run -s tessera -- help`

## 라이선스

[MIT](LICENSE)
