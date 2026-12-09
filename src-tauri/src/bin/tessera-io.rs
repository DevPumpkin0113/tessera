//! 화면 없는 CLI용 파일 도우미. 내용은 `tessera_lib::io_tool`.

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    std::process::exit(tessera_lib::io_tool::run(&args));
}
