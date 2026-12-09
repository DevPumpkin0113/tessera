# 단축키 설정

tessera 단축키는 Aseprite에 맞추지 않고 사용자가 정한다. 코드에는 임시 기본값만 둔다.

## 구조

- 명령 목록: `src/editor/commands.ts`의 `COMMANDS`. 메뉴, 버튼, 단축키가 모두 같은 명령 ID(`edit.undo`, `tool.pencil` 등)를 부른다. 도구는 `tool.<도구 ID>`(`src/editor/tools.ts`), 확대 단계는 `view.zoom1`~`view.zoom32`.
- 기본 키: `src/editor/keymap.ts`의 `DEFAULT_BINDINGS`. 비어 있는 명령은 메뉴·버튼으로만 쓴다.
- 메뉴와 툴팁은 키맵에서 키를 읽어 보여 주므로 따로 고칠 곳이 없다.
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
- Alt: 그리는 도구에서 누르고 있는 동안 스포이트. 선택 도구에서는 빼기.
- Shift: 직선·도형 제한, 연필 직선 잇기, 선택 더하기.
