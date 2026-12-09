//! 실행 중인 앱에 에이전트 CLI가 편집 명령을 보내는 로컬 서버(`tessera ... @live`).
//!
//! 앱이 `127.0.0.1`의 빈 포트에 작은 HTTP 서버를 열고, 포트와 접속 토큰을 설정 폴더의 `live.json`에 적는다.
//! 요청은 화면 쪽(`src/editor/live.ts`)으로 넘겨 그쪽이 문서에 적용하고 `live_reply`로 답한다.
//! 문서의 주인은 화면 하나라서, 사람과 에이전트의 편집이 같은 실행 취소 기록에 차례로 쌓인다.

use std::collections::HashMap;
use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::io::Read;
use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Emitter, Manager};
use tiny_http::{Header, Method, Response, Server};

const LIVE_FILE: &str = "live.json";
const EVENT: &str = "live-request";
/// 사용자가 획을 긋는 동안은 명령을 미뤄 두므로 넉넉히 기다린다.
const REPLY_TIMEOUT: Duration = Duration::from_secs(60);
/// 명령 JSON의 최대 크기. 큰 `grid`도 들어가게 넉넉히 잡는다.
const MAX_BODY_BYTES: u64 = 16 << 20;

/// `live.json` 내용. CLI가 읽어 접속한다.
#[derive(serde::Serialize)]
struct LiveFile {
    port: u16,
    token: String,
    pid: u32,
    dev: bool,
}

/// 화면 쪽으로 넘기는 요청.
#[derive(serde::Serialize, Clone)]
struct LiveRequest {
    id: u64,
    kind: &'static str,
    body: String,
}

/// 화면 쪽의 답. `headers`는 HTTP 응답에 그대로 붙인다.
struct Reply {
    ok: bool,
    content_type: String,
    headers: Vec<(String, String)>,
    body: Vec<u8>,
}

#[derive(Default)]
pub struct LiveState {
    waiting: Mutex<HashMap<u64, Sender<Reply>>>,
    next_id: AtomicU64,
}

/// 서버를 열고 `live.json`을 쓴다. 실패해도 앱은 그대로 쓸 수 있게 오류만 돌려준다.
pub fn start(app: &AppHandle) -> Result<(), String> {
    app.manage(LiveState::default());
    let server = Server::http("127.0.0.1:0").map_err(|error| error.to_string())?;
    let port = server
        .server_addr()
        .to_ip()
        .ok_or("live server has no IP address")?
        .port();
    let token = new_token();
    let file = LiveFile {
        port,
        token: token.clone(),
        pid: std::process::id(),
        dev: cfg!(debug_assertions),
    };
    let path = live_path(app)?;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|error| error.to_string())?;
    }
    let json = serde_json::to_vec_pretty(&file).map_err(|error| error.to_string())?;
    crate::file::write_atomically(&path, &json).map_err(|error| error.to_string())?;

    let app = app.clone();
    std::thread::spawn(move || {
        // 한 번에 하나씩 처리한다. 명령이 앞뒤로 섞이지 않게 하려는 것이라 동시 처리는 하지 않는다.
        for request in server.incoming_requests() {
            handle(&app, request, &token);
        }
    });
    Ok(())
}

/// 앱이 끝날 때 `live.json`을 지운다. 다른 tessera가 그 뒤에 덮어썼으면 그대로 둔다.
pub fn stop(app: &AppHandle) {
    let Ok(path) = live_path(app) else { return };
    let ours = std::fs::read_to_string(&path)
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|value| value.get("pid")?.as_u64())
        == Some(u64::from(std::process::id()));
    if ours {
        let _ = std::fs::remove_file(path);
    }
}

fn live_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?
        .join(LIVE_FILE))
}

/// 128비트 무작위 토큰. `RandomState`는 운영체제 난수로 씨앗을 받는다(따로 난수 크레이트를 두지 않으려고).
fn new_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |time| time.as_nanos());
    (0..2)
        .map(|part| {
            let mut hasher = RandomState::new().build_hasher();
            hasher.write_u128(nanos);
            hasher.write_u32(std::process::id());
            hasher.write_u8(part);
            format!("{:016x}", hasher.finish())
        })
        .collect()
}

fn handle(app: &AppHandle, mut request: tiny_http::Request, token: &str) {
    let authorized = request.headers().iter().any(|header| {
        header.field.equiv("Authorization") && header.value.as_str() == format!("Bearer {token}")
    });
    if !authorized {
        respond_text(request, 401, "missing or wrong token");
        return;
    }
    let kind = match (request.method(), request.url()) {
        (Method::Post, "/apply") => "apply",
        (Method::Get, "/snapshot") => "snapshot",
        _ => {
            respond_text(request, 404, "unknown request");
            return;
        }
    };
    let mut body = String::new();
    if let Err(error) = request
        .as_reader()
        .take(MAX_BODY_BYTES)
        .read_to_string(&mut body)
    {
        respond_text(request, 400, &format!("could not read request: {error}"));
        return;
    }
    match forward(app, kind, body) {
        Some(reply) => {
            let mut response = Response::from_data(reply.body)
                .with_status_code(if reply.ok { 200 } else { 422 })
                .with_header(header("Content-Type", &reply.content_type));
            for (name, value) in &reply.headers {
                response.add_header(header(name, value));
            }
            let _ = request.respond(response);
        }
        None => respond_text(request, 504, "tessera did not answer"),
    }
}

/// 화면 쪽에 요청을 넘기고 답을 기다린다. 시간 안에 답이 없으면 `None`.
fn forward(app: &AppHandle, kind: &'static str, body: String) -> Option<Reply> {
    let state = app.state::<LiveState>();
    let id = state.next_id.fetch_add(1, Ordering::Relaxed);
    let (sender, receiver) = mpsc::channel();
    state.waiting.lock().ok()?.insert(id, sender);
    let sent = app.emit_to("main", EVENT, LiveRequest { id, kind, body });
    let reply = sent
        .ok()
        .and_then(|()| receiver.recv_timeout(REPLY_TIMEOUT).ok());
    if let Ok(mut waiting) = state.waiting.lock() {
        waiting.remove(&id);
    }
    reply
}

fn respond_text(request: tiny_http::Request, status: u16, text: &str) {
    let response = Response::from_string(text)
        .with_status_code(status)
        .with_header(header("Content-Type", "text/plain; charset=utf-8"));
    let _ = request.respond(response);
}

fn header(name: &str, value: &str) -> Header {
    Header::from_bytes(name.as_bytes(), value.as_bytes()).expect("valid header")
}

/// 화면 쪽의 답. 머리글 `x-live-id`, `x-live-ok`(`1`/`0`), `x-live-type`(내용 형식),
/// 그리고 응답에 그대로 붙일 `x-tessera-*` 머리글. 본문은 바이트 그대로다.
#[tauri::command]
pub fn live_reply(state: tauri::State<'_, LiveState>, request: Request<'_>) -> Result<(), String> {
    let headers = request.headers();
    let text = |name: &str| headers.get(name).and_then(|value| value.to_str().ok());
    let id: u64 = text("x-live-id")
        .and_then(|value| value.parse().ok())
        .ok_or("live_reply needs x-live-id")?;
    let InvokeBody::Raw(body) = request.body() else {
        return Err("live_reply expects raw bytes".into());
    };
    let reply = Reply {
        ok: text("x-live-ok") == Some("1"),
        content_type: text("x-live-type")
            .unwrap_or("application/octet-stream")
            .to_owned(),
        headers: headers
            .iter()
            .filter(|(name, _)| name.as_str().starts_with("x-tessera-"))
            .filter_map(|(name, value)| Some((name.to_string(), value.to_str().ok()?.to_owned())))
            .collect(),
        body: body.clone(),
    };
    let sender = state
        .waiting
        .lock()
        .map_err(|error| error.to_string())?
        .remove(&id);
    // 시간이 지나 기다리던 쪽이 떠났으면 버린다.
    if let Some(sender) = sender {
        let _ = sender.send(reply);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_long_and_differ() {
        let (a, b) = (new_token(), new_token());
        assert_eq!(a.len(), 32);
        assert_ne!(a, b);
    }
}
