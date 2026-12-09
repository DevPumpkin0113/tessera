# Aseprite 동작 관찰과 tessera 기능 차이

근거는 두 가지다. 소스 코드(`src/`)와 바이너리는 보지 않았다(`AGENTS.md`의 Aseprite 참고 방침).

- 실제 실행 관찰: 아래 "메뉴 구성"부터 "확인한 동작"까지.
- 기능 정의 파일: Aseprite 저장소 `data/gui.xml`, `data/pref.xml`, `data/strings/en.ini`(커밋 `83d394b`, 2026-12-04, `C:/github-reference/aseprite`). "기능 정의 파일에서 확인한 내용" 절.

- 관찰: 2026-12-09, Aseprite v1.3.14.2-dev(`C:/dev-tools/aseprite`), Windows 11
- 설치된 확장(PixelLab) 메뉴와 패널은 Aseprite 기본 기능이 아니라서 뺐다.
- "이 PC 설정"이라고 적은 값은 사용자가 바꾼 설정일 수 있어 공장 기본값으로 단정하지 않는다.

## 메뉴 구성

| 메뉴 | 항목 |
|---|---|
| File | New(Ctrl+N), Open(Ctrl+O), Open Recent, Save(Ctrl+S), Save As(Ctrl+Shift+S), Close(Ctrl+W), Close All, Export(Export As Ctrl+Alt+Shift+S, Sprite Sheet Ctrl+E, Tileset, Repeat Last Export Ctrl+Shift+X), Import(Sprite Sheet Ctrl+I), Scripts, Exit(Ctrl+Q) |
| Edit | Undo(Ctrl+Z), Redo(Ctrl+Y, Ctrl+Shift+Z), Undo History, Cut/Copy/Copy Merged/Paste/Paste Special, Delete, Fill(F), Stroke(S), Rotate, Flip H(Shift+H)/V(Shift+V), Transform(Ctrl+T), Shift, New Brush(Ctrl+B), Replace Color(Shift+R), Invert, Adjustments, FX, Insert Text, Keyboard Shortcuts(Ctrl+Alt+Shift+K), Preferences(Ctrl+K) |
| Sprite | Properties(Ctrl+P), Color Mode, Duplicate, Sprite Size(Ctrl+Alt+I), Canvas Size(C), Rotate Canvas, Crop, Trim |
| Layer | Properties(F2), Visible(Shift+X), Lock Layers, Open Group(Shift+E), New, Delete, Convert To, Duplicate, Merge Down, Flatten, Flatten Visible |
| Frame | Frame/Cel Properties, New Frame(Alt+N), New Empty Frame(Alt+B), Duplicate Cel(s)(Alt+D), Duplicate Linked Cel(s)(Alt+M), Delete Frame(Alt+C), Playback, Tags, Jump to, Constant Frame Rate, Reverse Frames |
| Select | All(Ctrl+A), Deselect(Ctrl+D), Reselect(Ctrl+Shift+D), Inverse(Ctrl+Shift+I), Color Range, Modify, Load/Save MSK |
| View | Duplicate View, Extras, Show(Layer Edges, Selection Edges, Grid Ctrl+', Auto Guides, Slices, Pixel Grid Ctrl+Shift+', Tile Numbers, Brush Preview), Grid(Grid Settings, Selection as Grid, Snap to Grid Shift+S), Tiled Mode, Symmetry Options, Loop Section, Onion Skin(F3), Timeline(Tab), Preview, Advanced Mode(Ctrl+F), Full Screen(F11), Full Screen Preview(F8) |

## 도구 단축키

| 도구 | 키 | 도구 | 키 |
|---|---|---|---|
| 연필 | B | 지우개 | E |
| 스포이트 | I, 누르는 동안 Alt | 손(화면 이동) | H, 누르는 동안 Space |
| 채우기(Paint Bucket) | G | 그라디언트 | Shift+G |
| 직선 | L | 곡선 | Shift+L |
| 사각형 / 채운 사각형 | U / U 반복 | 타원 / 채운 타원 | Shift+U |
| 사각 선택 | M | 타원 선택 | Shift+M |
| 올가미 / 다각형 올가미 | Q / Shift+Q | 마술봉 | W |
| 이동 | V, 누르는 동안 Ctrl | 슬라이스 | Shift+C |
| 스프레이 | Shift+B | 다각형 | Shift+D |
| 윤곽(Contour) | D | 흐림 / 섞기(Jumble) | R |
| 텍스트 | T | 확대 도구 | Z |

## 보기·편집 단축키

- 확대 단계: `1`=100%, `2`=200%, `3`=400%, `4`=800%, `5`=1600%, `6`=3200%, `` ` ``=50%. 단축키 없는 단계로 300·500·600·2400%가 있다.
- 확대·축소: Ctrl++ / Ctrl+-, 화면에 맞추기 Ctrl+0. 마우스 휠은 기본이 확대·축소이고, 한 칸에 위 단계를 하나씩 오간다(1200→1600, 1600→1200→800→600을 실제로 확인).
- 붓 크기: `+`·`=` 키우기, `-` 줄이기. 전경색 인덱스: `9`·`[` 이전, `0`·`]` 다음.
- 화면 이동: Space+방향키(1 확대 픽셀).

## 확인한 동작

- 실행 취소는 **획 하나 단위**다. 두 획을 그리고 Ctrl+Z를 한 번 누르면 마지막 획만 사라진다.
- 연필에 Shift+클릭하면 직전 점에서 직선을 긋는다.
- 오른쪽 클릭은 배경색으로 칠한다.
- 연필 옵션에 Pixel-perfect가 있다(이 PC 설정에서 꺼짐). 끈 상태로 대각선을 그리면 꺾이는 곳에 L자로 겹친 픽셀이 생긴다. 켰을 때의 효과는 자동 드래그로는 판단하기 어려워 확인하지 못했다.
- 픽셀 격자는 이 PC 설정에서 꺼져 있다. 켜면 밝은 반투명 선으로 픽셀 경계를 그린다. 격자(Grid, 칸 크기 설정 가능)와 픽셀 격자(Pixel Grid)는 별개 기능이다.
- 투명 배경 체크무늬는 32×32 캔버스에서 2×2칸, 즉 칸 하나가 스프라이트 16픽셀이고 확대에 따라 같이 커진다.
- 새 스프라이트 창: 너비·높이, 색 모드(RGBA, Grayscale, Indexed), 배경(투명, 흰색, 검정), 고급 옵션으로 픽셀 비율.
- 화면 구성: 왼쪽에 팔레트와 색 선택기(전경·배경색, HSV 영역, 색상 막대, 16진 값), 오른쪽에 도구 막대, 위에 도구 옵션 막대(붓 모양, 크기, 잉크, Pixel-perfect), 아래에 타임라인(레이어 × 프레임).

## 기능 정의 파일에서 확인한 내용

설정값은 `pref.xml`의 기본값이다. 사용자가 바꿀 수 있다.

### 마우스 버튼과 보조 키

- 도구마다 왼쪽·오른쪽 버튼 동작이 따로 있다. 연필 등은 오른쪽 = 배경색으로 칠하기. **지우개 오른쪽 = 전경색 픽셀을 배경색으로 바꾸기**(잉크 이름 `replace_fg_with_bg` 기준, 실제 동작은 확인 전). 스포이트 왼쪽 = 전경색, 오른쪽 = 배경색으로 집기.
- 오른쪽 클릭 동작은 설정으로 바꿀 수 있다: 배경색 칠하기(기본), 전경색 집기, 지우기, 화면 이동, 사각 선택, 올가미, 레이어 선택 후 이동.
- 누르는 동안만 바뀌는 도구(quick tool): Alt = 스포이트, Ctrl = 이동, Space = 손.
- 자유 그리기(연필 등) 중 Shift = 직전 점에서 직선, Ctrl(Shift와 함께) = 직선 각도 스냅. Shift를 누르는 순간 직선 미리보기를 보여 준다(설정 기본 켜짐).
- 두 점 도구(직선, 사각형, 타원): Shift = 정비율, Ctrl = 가운데서 그리기, Space = 시작점 옮기기, Alt = 회전.
- Ctrl+Alt+드래그 = 붓 크기 조절.

### 키 (gui.xml 기본 단축키 중 위에 없던 것)

- `X` 전경·배경색 바꾸기. `Esc` 취소. `Ctrl+R`도 다시 실행.
- `Shift+Z` 화면 가운데로, `Space+방향키` 1 확대 픽셀씩 이동, `Shift+Space+방향키` 타일 단위 이동.
- `` ` ``·`~` 50%. 단축키 없는 단계 300·500·600·2400%.
- `A` 팔레트 편집기, `F4` 팔레트 편집 전환.
- `Space+H/X`, `Space+V/Y` 붓 좌우·상하 뒤집기, `Space+R` 붓 90도 회전, `Alt+1~9` 저장한 붓.
- 단축키 없는 명령: Pixel-perfect 전환, 연속 채우기(contiguous) 전환, 잉크 종류(simple, alpha-compositing, copy-color, lock-alpha, shading), 색 선택기 종류(tint-shade-tone, spectrum, RGB/RYB 휠, normal map), 대칭 모드, 팔레트 불러오기·저장.

### 도구 옵션 (`pref.xml` tool 항목)

- 공통: 불투명도, 허용 오차(tolerance), 연속 채우기, 채움, 잉크, 자유 그리기 방식(Pixel-perfect 포함), 모서리 둥글기.
- 붓: 모양(원·사각·선), 크기, 각도. 지우개 기본 크기 8, 흐림·섞기 16.
- 채우기: 격자에서 멈추기, 참조 대상(현재 레이어 등), 4방향·8방향 연결.
- 동역학(필압·속도): 크기·각도·그라디언트, 손떨림 보정(stabilizer).

### 편집기 기본값

- 전경색 흰색, 배경색 검정.
- 마우스 휠 = 확대·축소. 휠과 키 확대는 기본이 가운데가 아니라 마우스 위치 기준이다(`zoom_from_center_with_wheel`·`_with_keys` 기본 꺼짐).
- 픽셀 격자 기본 꺼짐, 색 (200,200,200), 불투명도 160. 칸 격자 색 파랑.
- 투명 배경 체크무늬: 16×16 칸, 색 128·192 회색, 확대에 따라 커짐.
- 커서: 스프라이트 위에서 십자선, 붓 모양 미리보기 표시.
- 실행 취소: 메모리 한도로 자른다(기본 0 = 제한 없음으로 보임). 실행 취소하면 바뀐 프레임·레이어로 이동한다.
- 스포이트: 색과 알파를 함께 집고(투명 픽셀도 집는다), 기본은 모든 레이어를 합친 색.
- 새 파일: 32×32, RGB, 배경 투명. 기본 저장 형식 `.aseprite`, 내보내기는 PNG·GIF.
- 자동 복구: 2분마다 복구 데이터 저장. 닫은 파일을 15분 동안 메모리에 남겨 `Ctrl+Shift+T`로 다시 연다.

## tessera와의 차이

### 단축키

tessera 단축키는 Aseprite에 맞추지 않는다. 사용자가 직접 정하는 개인 키맵이다(`docs/keymap.md`). 위의 Aseprite 단축키 기록은 기능 목록을 파악하는 참고로만 쓴다.

마우스 동작:

- 왼쪽 = 전경색. 오른쪽은 설정으로 고른다(기본 지우기, 배경색으로 칠하기, 화면 이동. `docs/keymap.md` 캔버스 우클릭). 스포이트 오른쪽은 늘 배경색으로 집기.
- 연필·지우개·채우기·도형에서 Alt를 누르고 있으면 스포이트. 스포이트는 보이는 레이어를 합친 색을 집는다.
- 연필·지우개의 Shift+클릭은 직전 획 끝점에서 직선. 직선 도구의 Shift는 45도 단위, 사각형·타원의 Shift는 정사각형.
- 선택 도구: Shift = 더하기, Alt = 빼기, 선택 영역 안을 끌면 픽셀을 옮긴다. 누르기만 하면 선택을 푼다. 선택·이동 도구에서 선택 둘레의 핸들을 끌면 크기를 바꾸고, 모서리 핸들 바깥을 끌면 돌린다.
- Ctrl을 누르는 동안 이동 도구.
- Space+왼쪽 드래그, 가운데 버튼 드래그, 손 도구는 화면 이동. 휠은 확대·축소.
- 팔레트 칸: 왼쪽 클릭 = 전경색, 오른쪽 클릭 = 배경색. Aseprite 팔레트의 오른쪽 클릭 동작은 확인하지 않았다.

### 기능 정의 파일로 드러난 동작 차이

지금 tessera에 있는 기능인데 Aseprite와 다르게 동작하는 것. 고칠지는 정하지 않았다.

| 항목 | Aseprite | tessera 지금 |
|---|---|---|
| 지우개 오른쪽 클릭 | 전경색 픽셀을 배경색으로 바꾼다 | 왼쪽과 같이 지운다 |
| 오른쪽 버튼 기본 | 배경색으로 칠하기(`right_click_mode`) | 지우기. 설정 화면에서 배경색·화면 이동으로 바꿀 수 있다 |
| 스포이트로 투명 픽셀 | 투명(알파 0)도 집는다 | 기본은 건너뛴다. 도구 옵션 "Pick transparent"로 집을 수 있다 |
| 전경·배경 기본색 | 흰색·검정 | 검정·흰색 |
| 키·휠 확대 기준점 | 마우스 위치 | 휠은 마우스, 키는 가운데 |
| 확대 단계 | 50%(`` ` ``)부터, 300·500·600·2400% 포함 | 장치 픽셀 1배부터(50% 없음) |
| 픽셀 격자 | 기본 꺼짐, 밝은 회색 반투명 | 기본 켜짐, 어두운 반투명 |
| 체크무늬 | 16 스프라이트 픽셀 칸, 128·192 회색 | 4 스프라이트 픽셀 칸 |
| Shift 직선(연필) | Shift를 누르는 순간 미리보기, Ctrl로 각도 스냅 | 같음(연필·지우개). 미리보기는 붓 모양을 찍은 외곽선, Ctrl은 가로·2:1·45도·1:2·세로 중 가까운 방향으로 맞춘다(Shift와 함께일 때는 이동 도구가 되지 않는다). 직선 도구는 드래그 중 미리보기, Shift로 같은 방향 맞춤. 2:1·3:1처럼 정수 비율 직선은 시작점부터 같은 길이 토막으로 찍는다(브레젠험은 양 끝이 1픽셀 토막이 되어 아이소 타일 변이 맞물리지 않는다) |
| Ctrl 누르는 동안 | 이동 도구 | 이동 도구(같음) |
| 커서 | 십자선 + 붓 미리보기 | 십자선 |
| 실행 취소 한도 | 메모리 기준(기본 제한 없음) | 512단계 |

### 기능 차이

| 영역 | Aseprite | tessera 지금 | 남은 단계 |
|---|---|---|---|
| 실행 취소 | 획 단위, Ctrl+Z / Ctrl+Y, 기록 패널, 선택 영역 변경도 기록 | 획·도형·이동·레이어·프레임 조작 단위, 최근 512단계. 선택 영역 변경과 레이어 보이기는 기록하지 않음. 기록 패널 없음 | 기록 패널은 이후 |
| 파일 | .aseprite 열기·저장, PNG 등 내보내기, 스프라이트 시트 | .aseprite 열기·저장(기본 형식), PNG 등 이미지 열기, PNG 내보내기(지금 프레임을 합쳐서), 저장 안 한 변경 확인. .aseprite의 그룹·태그·슬라이스·타일맵·혼합 모드·사용자 데이터는 열 때 버리거나 바꾸고 경고한다. 레이어 불투명도는 그대로 읽고 쓰고, 셀 불투명도는 픽셀 알파에 합친다 | 스프라이트 시트, GIF 내보내기는 이후 |
| 새 캔버스 | 크기·색 모드·배경 입력 창 | 너비·높이 입력 창(1~4096) | 배경·색 모드는 이후 |
| 색 | 전경·배경 두 색, HSV 선택기, 16진 입력, 오른쪽 클릭=배경색 | 전경·배경 두 색, 패널의 HSV 선택기(채도·명도 영역, 색상·알파 막대, 16진 입력) | 다른 선택기 종류는 이후 |
| 팔레트 | 편집·불러오기·저장, 인덱스 이동 키 | 색 추가·바꾸기·지우기(최대 256). .aseprite에 함께 저장 | 팔레트 파일 불러오기·저장, 순서 바꾸기는 이후 |
| 연필 | 붓 크기·모양, Pixel-perfect, Shift+클릭 직선 | 붓 크기(1~64)·모양(원·사각), Shift+클릭 직선. 연필·직선·도형은 붓 하나를 함께 쓰고 지우개는 따로 갖는다. `[`·`]`로 크기 조절, 마우스 아래 붓 외곽선. Pixel-perfect(연필·지우개, 1픽셀 붓) | |
| 채우기·자동 선택 | 허용 오차, 연속, 4/8 이어짐, 참조(현재 레이어·모든 레이어·참조 레이어), 격자에서 멈춤 | 허용 오차(채널마다 0~255), 연속, 대각선 이어짐, 현재 레이어·모든 레이어. 도구마다 따로 저장 | 참조 레이어, 격자에서 멈춤은 이후 |
| 스포이트 | 채널(색·알파 등), 참조(모든 레이어·현재 레이어·참조 레이어) | 모든 레이어·현재 레이어, 투명 픽셀 집기 | 채널 고르기, 참조 레이어는 이후 |
| 잉크·불투명도 | 잉크 여러 종(Simple, Alpha compositing, Lock alpha, Shading 등), 불투명도 | Simple(바꾸기)·Blend(알파 합성)·Lock alpha, 불투명도 0~255. 연필·직선·도형·채우기에 함께 적용, 한 획 안에서는 겹쳐 진해지지 않음 | Shading 등 나머지 잉크는 이후 |
| 화면 이동 | Space 드래그, H 도구, 가운데 버튼 | Space 드래그, 손 도구, 가운데 버튼 | |
| 격자 | 픽셀 격자와 칸 격자 따로. 칸 격자는 사각형, 칸 크기·시작 위치를 문서마다 저장 | 픽셀 격자와 칸 격자 따로. 칸 격자는 사각형과 아이소(쿼터뷰 마름모, 칸 크기는 마름모를 감싸는 상자) 두 모양, 크기·시작 위치는 보기 → 격자 설정(도구 옵션 줄 격자 단추 우클릭으로도 연다). 설정은 앱 설정에 하나만 저장 | 격자에 맞추기, 문서마다 격자 저장(.aseprite 머리말의 격자 값)은 이후 |
| 도구 | 채우기, 직선·도형, 선택, 이동, 그라디언트 등 20여 개 | 이동, 사각형 선택, 올가미, 자동 선택, 연필, 지우개, 채우기, 스포이트, 직선, 사각형, 타원, 텍스트, 손. 이동 도구는 선택이 있으면 선택한 픽셀을, 없으면 셀 전체를 옮긴다(셀이 캔버스 크기라 밖으로 나간 픽셀은 잘린다) | 그라디언트, 스프레이는 이후 |
| 레이어·프레임 | 레이어·그룹, 프레임·셀·태그, 어니언 스킨, 재생 | 레이어(추가·복제·지우기·순서·보이기·이름·불투명도 0~255. 불투명도는 레이어 패널 위 슬라이더로 바꾸고, 끄는 동안 미리 보여 주며 놓을 때 실행 취소 한 단계), 프레임(추가·복제·지우기·길이·썸네일), 앞뒤 1프레임 어니언 스킨, 재생. 셀은 화면에 드러내지 않음 | 그룹, 태그, 링크된 셀, 혼합 모드는 이후 |
| 색 모드 | RGBA, Grayscale, Indexed | RGBA | 이후 |
| 선택 영역 변형 | 뒤집기, 90·180도 회전, 화살표 키 이동(Shift는 칸 격자 단위), 변형 핸들로 크기 조절·임의 각도 회전(RotSprite 등), 기준점 | 뒤집기, 90·180도 회전(가운데 축), 화살표 키 이동(Shift는 8픽셀), 모서리·변 핸들로 크기 조절(최근접 픽셀, Shift로 비율 유지), 모서리 핸들 바깥을 끌어 임의 각도 회전(Shift로 15도 단위, 도구 옵션 줄에 각도 입력). 회전 방식은 RotSprite(기본: Scale2x를 세 번 걸어 8배로 키운 그림에서 결과 칸 가운데를 골라 선이 끊기지 않고 새 색이 없다)와 Fast(최근접 픽셀). 끄는 동안에도 고른 방식으로 보여 준다(RotSprite는 8배로 키운 그림을 저장해 두어 회전 중에는 다시 키우지 않는다. 크기 조절 중에는 크기가 바뀔 때마다 다시 키운다). 돌린 뒤에도 핸들이 함께 돌아 크기를 바꿀 수 있다. 선택이 없으면 뒤집기·회전은 셀 전체에 건다. 변형은 늘 처음 떼어 낸 그림에서 다시 계산해 여러 번 해도 뭉개지지 않는다 | 비슷한 색을 같은 색으로 보는 RotSprite 변형, 크기 조절에 같은 확대 적용, 기준점 옮기기, 핸들 넘겨 끌어 뒤집기는 이후 |
