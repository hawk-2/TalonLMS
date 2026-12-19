#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use talon_store::Store;
use tauri::{
    webview::{NewWindowResponse, WebviewWindowBuilder},
    Manager, State, Url,
};

/// Open a link in the student's own browser. Only web links leave the app.
fn open_in_browser(url: &Url) {
    if url.scheme() != "https" {
        return;
    }
    #[cfg(target_os = "macos")]
    let (program, args) = ("open", [url.as_str()]);
    #[cfg(target_os = "windows")]
    let (program, args) = ("rundll32", ["url.dll,FileProtocolHandler", url.as_str()]);
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let (program, args) = ("xdg-open", [url.as_str()]);
    if let Err(error) = std::process::Command::new(program).args(args).spawn() {
        eprintln!("Could not open the browser: {error}");
    }
}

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
            WebviewWindowBuilder::from_config(app.handle(), &app.config().app.windows[0])?
                .on_new_window(|url, _| {
                    open_in_browser(&url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![planned, save, read_lmspec])
        .run(tauri::generate_context!())
        .expect("failed to start Talon");
}
