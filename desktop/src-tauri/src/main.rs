#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use talon_store::Store;
use tauri::{Manager, State};

#[tauri::command]
fn planned(store: State<'_, Store>) -> Result<bool, String> {
    store.planned()
}
#[tauri::command]
fn save(store: State<'_, Store>, planned: bool) -> Result<(), String> {
    store.save(planned)
}
#[tauri::command]
async fn read_lmspec(
    source: String,
    path: String,
    bytes: Vec<u8>,
    authorization: String,
) -> Result<Vec<u8>, i32> {
    talon_grpc::read(&source, &path, bytes, &authorization).await
}
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Store::open(&dir.join("demo.db")).map_err(std::io::Error::other)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![planned, save, read_lmspec])
        .run(tauri::generate_context!())
        .expect("failed to start Talon");
}
