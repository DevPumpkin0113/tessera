// 에이전트가 개발 빌드 창을 사람의 마우스·키보드 없이 확인하는 도구.
// WebView2 디버그 포트(CDP)로 창에 붙어 화면을 캡처하고 입력을 보낸다. 창이 최소화돼 있어도 된다.
// 운영체제 대화상자(파일 선택, 확인 창)는 웹 화면 밖이라 보이지도 눌리지도 않는다.
//
//   npm run -s devapp -- start [파일|폴더]   빌드 → 개발 서버(없으면) → 앱 실행. 설정 파일을 백업한다
//   npm run -s devapp -- stop               앱(과 띄운 개발 서버)을 끄고 설정 파일을 되돌린다
//   npm run -s devapp -- shot <png>         화면 캡처(CSS 픽셀 = 이미지 픽셀, 화면 배율 1 기준)
//   npm run -s devapp -- key <code> [ctrl,shift,alt]   KeyboardEvent.code 이름(KeyZ, Digit1, Backquote, …)
//   npm run -s devapp -- click <x> <y>
//   npm run -s devapp -- drag <x1> <y1> <x2> <y2>
//   npm run -s devapp -- wheel <x> <y> <deltaY> [ctrl,shift,alt]
//   npm run -s devapp -- eval <JS 식>       페이지에서 실행한 결과(JSON)
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXE = join(ROOT, "src-tauri", "target", "debug", "tessera.exe");
const DEV_URL = "http://localhost:1430/";
const DEBUG_PORT = 9333;
const WORK_DIR = join(tmpdir(), "tessera-devapp");
const STATE_FILE = join(WORK_DIR, "state.json");
const SETTINGS_BACKUP = join(WORK_DIR, "settings.backup.json");
const CONFIG_DIR = join(process.env.APPDATA ?? "", "com.tessera.editor");
const SETTINGS_FILE = join(CONFIG_DIR, "settings.json");
const LIVE_FILE = join(CONFIG_DIR, "live.json");
const LIVE_BACKUP = join(WORK_DIR, "live.backup.json");
const STARTUP_TIMEOUT_MS = 30000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function readState() {
  return existsSync(STATE_FILE)
    ? JSON.parse(readFileSync(STATE_FILE, "utf8"))
    : null;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function reachable(url) {
  try {
    return (await fetch(url)).ok;
  } catch {
    return false;
  }
}

async function waitFor(check, what) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(300);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function start(target) {
  const state = readState();
  if (state && alive(state.appPid)) {
    throw new Error("already running; run `devapp stop` first");
  }
  mkdirSync(WORK_DIR, { recursive: true });
  const build = spawnSync("cargo", ["build"], {
    cwd: join(ROOT, "src-tauri"),
    stdio: "inherit",
  });
  if (build.status !== 0) {
    // 사용자가 띄운 개발 창이 exe를 잡고 있으면 다시 쓸 수 없다. 화면 코드는 Vite가 바로 반영하므로
    // 기존 exe로 이어 간다(Rust 변경은 그 창을 닫아야 반영된다).
    if (!existsSync(EXE)) throw new Error("cargo build failed");
    console.warn("devapp: cargo build failed; using the existing exe");
  }

  let vitePid = null;
  if (!(await reachable(DEV_URL))) {
    const vite = spawn(
      process.execPath,
      [join(ROOT, "node_modules", "vite", "bin", "vite.js")],
      { cwd: ROOT, detached: true, stdio: "ignore" },
    );
    vite.unref();
    vitePid = vite.pid;
    await waitFor(() => reachable(DEV_URL), "the dev server");
  }

  const hadSettings = existsSync(SETTINGS_FILE);
  if (hadSettings) copyFileSync(SETTINGS_FILE, SETTINGS_BACKUP);
  // 개발 앱이 `live.json`을 덮어쓰므로, 실행 중인 다른 tessera(설치판)의 연결 정보를 남겨 둔다.
  rmSync(LIVE_BACKUP, { force: true });
  if (existsSync(LIVE_FILE)) copyFileSync(LIVE_FILE, LIVE_BACKUP);

  const args = target
    ? [resolve(process.env.INIT_CWD ?? process.cwd(), target)]
    : [];
  const app = spawn(EXE, args, {
    cwd: ROOT,
    detached: true,
    stdio: "ignore",
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${DEBUG_PORT}`,
      // 설치판 tessera와 같은 WebView2 데이터 폴더를 다른 실행 인자로 열면 창을 만들지 못한다(0x8007139F).
      WEBVIEW2_USER_DATA_FOLDER: join(WORK_DIR, "webview2"),
    },
  });
  app.unref();
  writeFileSync(
    STATE_FILE,
    JSON.stringify({ appPid: app.pid, vitePid, hadSettings }),
  );
  await waitFor(pageTarget, "the app window");
  await waitFor(
    () =>
      evaluate(
        "document.readyState === 'complete' && !!document.querySelector('.zoom-label')",
      ).catch(() => false),
    "the editor to load",
  );
  console.log(
    `started (pid ${app.pid}${vitePid ? `, dev server ${vitePid}` : ""})`,
  );
}

function stop() {
  const state = readState();
  if (!state) {
    console.log("not running");
    return;
  }
  for (const pid of [state.appPid, state.vitePid]) {
    if (pid && alive(pid)) process.kill(pid);
  }
  if (state.hadSettings && existsSync(SETTINGS_BACKUP)) {
    copyFileSync(SETTINGS_BACKUP, SETTINGS_FILE);
  } else if (!state.hadSettings) {
    rmSync(SETTINGS_FILE, { force: true });
  }
  restoreLiveFile(state.appPid);
  rmSync(STATE_FILE);
  console.log("stopped; settings restored");
}

/** 개발 앱이 쓴 `live.json`을 지우고, 앞서 있던 다른 tessera의 것이 아직 살아 있으면 되돌린다. */
function restoreLiveFile(appPid) {
  const readPid = (file) => {
    try {
      return JSON.parse(readFileSync(file, "utf8")).pid;
    } catch {
      return null;
    }
  };
  const current = existsSync(LIVE_FILE) ? readPid(LIVE_FILE) : null;
  if (current !== null && current !== appPid && alive(current)) return;
  const previous = existsSync(LIVE_BACKUP) ? readPid(LIVE_BACKUP) : null;
  if (previous !== null && previous !== appPid && alive(previous)) {
    copyFileSync(LIVE_BACKUP, LIVE_FILE);
  } else {
    rmSync(LIVE_FILE, { force: true });
  }
  rmSync(LIVE_BACKUP, { force: true });
}

async function pageTarget() {
  try {
    const targets = await (
      await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)
    ).json();
    // 미리보기 창(`?view=preview`)은 DEVAPP_VIEW=preview일 때만 고른다. 기본은 메인 창이다.
    const wantPreview = process.env.DEVAPP_VIEW === "preview";
    return (
      targets.find(
        (t) =>
          t.type === "page" && t.url.includes("view=preview") === wantPreview,
      ) ?? null
    );
  } catch {
    return null;
  }
}

/** 한 번 붙어 CDP 명령들을 보내고 끊는다. */
async function withPage(run) {
  const page = await pageTarget();
  if (!page) throw new Error("app is not running; run `devapp start` first");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((opened, failed) => {
    socket.onopen = opened;
    socket.onerror = failed;
  });
  let nextId = 1;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const handler = pending.get(message.id);
    if (!handler) return;
    pending.delete(message.id);
    if (message.error) handler.failed(new Error(JSON.stringify(message.error)));
    else handler.done(message.result);
  };
  const send = (method, params = {}) =>
    new Promise((done, failed) => {
      const id = nextId++;
      pending.set(id, { done, failed });
      socket.send(JSON.stringify({ id, method, params }));
    });
  try {
    return await run(send);
  } finally {
    socket.close();
  }
}

async function evaluate(expression) {
  return withPage(async (send) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  });
}

const MODIFIER_BITS = { alt: 1, ctrl: 2, meta: 4, shift: 8 };
const modifierMask = (list) =>
  (list ?? "")
    .split(",")
    .filter(Boolean)
    .reduce((mask, name) => {
      if (!(name in MODIFIER_BITS)) throw new Error(`unknown modifier ${name}`);
      return mask | MODIFIER_BITS[name];
    }, 0);

const NAMED_KEYS = {
  Backquote: ["`", 192],
  Minus: ["-", 189],
  Equal: ["=", 187],
  BracketLeft: ["[", 219],
  BracketRight: ["]", 221],
  Escape: ["Escape", 27],
  Enter: ["Enter", 13],
  Tab: ["Tab", 9],
  Space: [" ", 32],
  Delete: ["Delete", 46],
  Backspace: ["Backspace", 8],
  PageUp: ["PageUp", 33],
  PageDown: ["PageDown", 34],
  ArrowLeft: ["ArrowLeft", 37],
  ArrowUp: ["ArrowUp", 38],
  ArrowRight: ["ArrowRight", 39],
  ArrowDown: ["ArrowDown", 40],
};

function keyInfo(code) {
  if (/^Key[A-Z]$/.test(code)) {
    return { key: code.slice(3).toLowerCase(), vk: code.charCodeAt(3) };
  }
  if (/^Digit\d$/.test(code))
    return { key: code.slice(5), vk: code.charCodeAt(5) };
  if (/^F\d{1,2}$/.test(code))
    return { key: code, vk: 111 + Number(code.slice(1)) };
  const named = NAMED_KEYS[code];
  if (!named) throw new Error(`unknown key code ${code}`);
  return { key: named[0], vk: named[1] };
}

function numbers(args, count) {
  const values = args.slice(0, count).map(Number);
  if (values.length < count || values.some(Number.isNaN)) {
    throw new Error(`expected ${count} numbers`);
  }
  return values;
}

const COMMANDS = {
  start: ([target]) => start(target),
  stop: () => stop(),
  shot: ([out]) =>
    withPage(async (send) => {
      if (!out) throw new Error("usage: shot <png>");
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      writeFileSync(out, Buffer.from(data, "base64"));
      console.log(resolve(out));
    }),
  key: ([code, modifiers]) =>
    withPage(async (send) => {
      const { key, vk } = keyInfo(code);
      const base = {
        code,
        key,
        windowsVirtualKeyCode: vk,
        modifiers: modifierMask(modifiers),
      };
      await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...base });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...base });
    }),
  click: (args) =>
    withPage(async (send) => {
      const [x, y] = numbers(args, 2);
      const mouse = (type, extra) =>
        send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "left",
          clickCount: 1,
          ...extra,
        });
      await mouse("mouseMoved", { button: "none" });
      await mouse("mousePressed", { buttons: 1 });
      await mouse("mouseReleased", { buttons: 0 });
    }),
  drag: (args) =>
    withPage(async (send) => {
      const [x1, y1, x2, y2] = numbers(args, 4);
      const steps = 12;
      const mouse = (type, x, y, extra) =>
        send("Input.dispatchMouseEvent", {
          type,
          x,
          y,
          button: "left",
          clickCount: 1,
          ...extra,
        });
      await mouse("mouseMoved", x1, y1, { button: "none" });
      await mouse("mousePressed", x1, y1, { buttons: 1 });
      for (let i = 1; i <= steps; i++) {
        const x = x1 + ((x2 - x1) * i) / steps;
        const y = y1 + ((y2 - y1) * i) / steps;
        await mouse("mouseMoved", x, y, { buttons: 1 });
        await sleep(16);
      }
      await mouse("mouseReleased", x2, y2, { buttons: 0 });
    }),
  wheel: (args) =>
    withPage(async (send) => {
      const [x, y, deltaY] = numbers(args, 3);
      await send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        x,
        y,
        deltaX: 0,
        deltaY,
        modifiers: modifierMask(args[3]),
      });
    }),
  eval: async (args) =>
    console.log(JSON.stringify(await evaluate(args.join(" ")))),
};

const [name, ...rest] = process.argv.slice(2);
const command = COMMANDS[name];
if (!command) {
  console.error(
    "usage: devapp start [path] | stop | shot <png> | key <code> [mods] | click x y | drag x1 y1 x2 y2 | wheel x y dy [mods] | eval <js>  (DEVAPP_VIEW=preview targets the preview window)",
  );
  process.exit(2);
}
try {
  await command(rest);
} catch (error) {
  console.error(`devapp ${name}: ${error.message}`);
  process.exit(1);
}
