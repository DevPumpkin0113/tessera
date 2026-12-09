// release에서 콘솔 창이 따로 뜨지 않게 한다.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tessera_lib::run()
}
