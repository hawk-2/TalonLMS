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
fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(Store::open(&dir.join("demo.db")).map_err(std::io::Error::other)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![planned, save])
        .run(tauri::generate_context!())
        .expect("failed to start Talon");
}
