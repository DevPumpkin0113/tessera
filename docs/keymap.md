# 단축키 설정

기본 키는 Aseprite 기본 키(`data/gui.xml`)를 따른다. tessera에 있는 명령만 맞추고, 다르게 쓰고 싶은 키는 아래 사용자 설정 파일로 덮는다.

## 구조

- 명령 목록: `src/editor/commands.ts`의 `COMMANDS`. 메뉴, 버튼, 단축키가 모두 같은 명령 ID(`edit.undo`, `tool.pencil` 등)를 부른다. 도구는 `tool.<도구 ID>`(`src/editor/tools.ts`), 확대 단계는 `view.zoom0.5`~`view.zoom32`(값은 배율, `0.5`는 50%). 50%보다 작은 축소(25%, 12.5%)는 Ctrl+-, 휠, 화면 맞춤으로 간다.
- 기본 키: `src/editor/keymap.ts`의 `DEFAULT_BINDINGS`. 비어 있는 명령은 메뉴·버튼으로만 쓴다.
- 한 키를 여러 명령에 붙일 수 있다. 적은 순서대로 후보가 되고, 지금 실행할 수 있는 첫 명령이 실행된다(Aseprite의 상황별 키). 화살표는 선택이 있으면 선택 이동, 없으면 ←→ 프레임·↑↓ 레이어 이동이고, Enter는 변형 중이면 적용, 아니면 재생이다.
- 메뉴, 툴팁, 설정 화면(File → Settings…, Ctrl+K)의 단축키 목록은 키맵에서 키를 읽어 보여 주므로 따로 고칠 곳이 없다. 메뉴에 없는 명령(도구 고르기, 확대 단계, 붓 크기 등)의 키는 설정 화면 단축키 쪽에서 이름이나 키 글자로 찾아본다. 그 쪽의 "keymap.json 보기"는 단축키 파일(없으면 그 폴더)을 탐색기로 연다.
- 붓 크기는 `brush.smaller`·`brush.bigger`(기본 `-`·`=`, 숫자판 `-`·`+`). 지금 도구의 붓을 한 칸씩 바꾸고, 지우개는 자기 붓을 바꾼다. 캔버스 위 Ctrl+휠도 붓 크기다(위로 굴리면 커짐. Aseprite는 아래로 굴리면 커지지만 확대와 같은 방향으로 맞췄다). 휠 조작은 키맵 파일로 바꿀 수 없다.
- 선택 영역 변형: `edit.flipHorizontal`·`edit.flipVertical`(기본 `Shift+H`·`Shift+V`), `edit.rotateClockwise`·`edit.rotateCounterclockwise`(기본 `Shift+R`·`Alt+Shift+R`), `edit.rotate180`(키 없음). `edit.cancel`(기본 `Escape`)은 끄던 것을 멈추고, 떠 있는 픽셀을 취소하고, 선택 도구(사각형 선택·올가미·자동 선택)에서는 선택을 푼다. 새 그림으로 붙여넣기 `edit.pasteAsNewSprite`는 키가 없다(Aseprite Paste Special도 키가 없고, 비슷한 `Ctrl+Alt+N`은 Aseprite에서 New Sprite From Selection이다). 화살표 키는 선택한 픽셀을 1픽셀(`edit.nudgeLeft` 등), Shift+화살표는 8픽셀(`edit.nudgeLeftFar` 등) 옮긴다(Aseprite는 칸 격자 한 칸). 이동 도구는 `tool.move`(기본 `V`).
- 탭과 프로젝트: `file.close`(Ctrl+W), `file.nextTab`·`file.previousTab`(Ctrl+Tab·Ctrl+Shift+Tab, Ctrl+PageDown·Ctrl+PageUp)는 Aseprite 키다. Aseprite에 없는 `file.openFolder`(Ctrl+Shift+O)와 `view.filePanel`(Ctrl+Shift+E)은 Aseprite 기본 키와 겹치지 않는 키로 정했다. 탭은 가운데 버튼으로 눌러도 닫힌다.
- 키는 물리 키(`KeyboardEvent.code`)로 비교한다. 자판 배치나 Shift로 바뀐 글자와 상관없다.

## 사용자 설정 파일

위치: `%APPDATA%\com.tessera.editor\keymap.json`. 앱을 켤 때 한 번 읽는다. 파일이 없으면 기본값만 쓴다.

```json
{
  "tool.pencil": "P",
  "tool.fill": ["G", "Shift+G"],
  "edit.redo": "Ctrl+Shift+Z",
  "color.swap": []
}
```

- 값은 키 하나 또는 키 목록이다. 적은 명령은 기본 키를 버리고 적은 키만 쓴다. 빈 목록이면 키를 뗀다.
- 다른 명령이 쓰던 키를 적으면 그 명령에서는 키가 빠진다.
- 키 이름: 글자 `A`~`Z`, 숫자 `0`~`9`, 기호 `' = - , . / ; [ ] \ ``\` `, 그 밖에는 `KeyboardEvent.code` 이름(`F5`, `Delete`, `Escape`, `ArrowLeft`, `Numpad1` 등). 보조 키는 `Ctrl`, `Alt`, `Shift`를 `+`로 잇는다. `Ctrl++`는 `Ctrl+=`와 같다.
- 읽지 못한 항목은 건너뛰고 나머지는 적용한다. 건너뛴 항목은 시작할 때 오류 창으로 알린다.

## 키맵 밖의 조작

명령이 아니라 누르고 있는 동안만 바뀌는 조작이라 키맵에 넣지 않았다. 바꾸려면 `src/editor/editor.ts`를 고친다.

- Space: 누르고 있는 동안 왼쪽 드래그가 화면 이동.
- Ctrl: 누르고 있는 동안 이동 도구. 연필·지우개에서 Shift와 함께 누르면 이동 도구 대신 직선을 가로·세로·45도로 맞춘다.
- Alt: 그리는 도구에서 누르고 있는 동안 스포이트. 선택 도구에서는 빼기.
- Shift: 직선·도형 제한, 연필 직선 잇기(누르고 있는 동안 마지막 점에서 이을 직선을 미리 보여 준다), 선택 더하기.
- 손가락(터치 화면): 두 손가락으로 끌면 화면 이동, 벌리거나 좁히면 확대·축소(거리 1.25배마다 한 단계). 한 손가락은 아무것도 하지 않고, 펜·마우스로 그리는 중에 닿은 손가락은 무시한다(손바닥이 닿아도 그림이 바뀌지 않게).
- 도구 키(B, E 등): 눌렀다 바로 떼면 그 도구로 바뀐다. 누른 채 캔버스를 쓰거나 0.5초 넘게 누르고 있다 떼면 원래 도구로 돌아간다(그리는 도중에 떼면 획이 끝난 뒤). 태블릿 펜 버튼을 도구 키로 매핑해 "누르는 동안만 지우개"로 쓰기 위해서다. 펜 버튼을 우클릭으로 매핑하면 Windows Ink 펜 입력에는 버튼 정보가 오지 않아(2026-12-10 확인) 쓸 수 없다.

## 캔버스 우클릭

그리는 도구에서 오른쪽 버튼이 하는 일을 설정 화면에서 고른다(2026-12-09 사용자 결정, 기본은 지우기). Aseprite의 같은 설정(`pref.xml` `right_click_mode`)을 참고했다.

- Erase(기본): 어느 그리는 도구든 오른쪽 드래그가 지우개 획이다. Shift로 마지막 점에서 직선 지우기.
- Background color: 그 도구로 배경색을 칠한다(이전 동작).
- Scroll: 오른쪽 드래그로 화면을 옮긴다. 선택 도구에서도 같다.
- 모드와 상관없이 스포이트와 Alt+우클릭은 배경색 집기, 선택 도구의 우클릭은 아무것도 하지 않는다(Scroll 제외).
- 고른 값은 `%APPDATA%\com.tessera.editor\settings.json`의 `"rightClick"`(`erase`·`background`·`pan`)에 저장된다. 이 파일은 앱이 쓴다. 단축키 파일과 달리 직접 고치지 않아도 된다. 도구 옵션 줄의 값(`"tools"`)도 같은 파일에 저장된다. 설정 화면에서 고른 화면 언어(`"language"`: `system`·`en`·`ko`)도 여기에 저장된다. 칸 격자 설정(`"grid"`: `mode`는 `rect`·`iso`, `width`·`height`, 시작 위치 `x`·`y`)도 여기에 저장된다. 마지막 프로젝트 폴더(`"project"`), 파일 패널 보이기(`"filePanel"`)와 스프라이트만 보기(`"spritesOnly"`), 도구 막대 펼침(`"toolsExpanded"`)도 여기에 저장된다. 읽을 수 없는 항목은 기본값으로 두고 시작할 때 오류 창으로 알린다(`src/editor/settings.ts`).

## 우클릭 패널

어디서 우클릭하든 tessera 패널이 뜨거나 아무것도 뜨지 않는다. 웹 화면의 기본 메뉴(뒤로·새로고침·검사 등)는 띄우지 않는다.

- 기본 메뉴는 `src/main.tsx`에서 창 전체의 `contextmenu`를 앞쪽 단계(capture)에서 막는다. 요소마다 막을 필요가 없다.
- 패널은 요소의 `onContextMenu`에서 `useContextMenu()`(`src/ui/useContextMenu.ts`)로 연다. 항목은 명령 ID로 적고(`src/ui/menus.ts`), 이름·단축키·흐림은 위 메뉴와 같이 명령 목록과 키맵에서 가져온다.
- 패널이 있는 자리: 레이어 줄(이름 바꾸기, 레이어 명령), 프레임 썸네일(프레임 명령), 파일 패널(아래). 우클릭한 레이어·프레임을 먼저 골라서 명령이 그것에 쓰인다.
- 파일 패널(`src/ui/FilePanel.tsx`): 파일 줄은 열기(고정 탭)·탐색기에서 보기·경로 복사·상대 경로 복사·이름 바꾸기·삭제, 폴더 줄은 새 그림(대화상자에서 이름을 받아 그 폴더에 .aseprite로 바로 저장)·새 폴더와 나머지 같은 항목, 목록 빈 곳은 프로젝트 폴더에 대한 새 그림·새 폴더·탐색기에서 보기·경로 복사. 이름 바꾸기와 새 폴더는 줄 안 입력란으로 받고(Enter·초점 잃음은 확정, Esc는 취소), 삭제는 확인 뒤 휴지통으로 옮기며 그 파일을 연 탭을 닫는다. 이름을 바꾸면 그 안 파일을 연 탭이 새 경로를 따라간다.
- 패널을 두지 않는 자리: 캔버스(위 "캔버스 우클릭"), 팔레트 칸(오른쪽 버튼이 배경색 고르기), 입력란, 그 밖의 빈 곳.
- 바깥 누르기, Esc, 휠, 창 크기 변경, 창 초점 잃음에 닫힌다.
