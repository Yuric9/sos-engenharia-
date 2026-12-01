mod audit_log;
mod backup_verify;
mod database;
mod portable;
mod registry;
mod session;

#[tauri::command]
fn app_mode() -> String {
    if portable::is_portable() {
        "portable".into()
    } else {
        "installed".into()
    }
}
#[tauri::command]
fn database_location() -> String {
    database::database_location()
}
/// Cadastros, obras e usuários. A lista de usuários vem sem hash e salt de senha.
#[tauri::command]
fn load_snapshot(key: String) -> Result<Option<String>, String> {
    database::load_snapshot_public(&key)
}
#[tauri::command]
fn save_snapshot(key: String, value_json: String) -> Result<(), String> {
    database::save_snapshot_checked(&key, &value_json)
}
/// Só depois do login, e só as O.S. que o perfil pode ver.
#[tauri::command]
fn load_orders() -> Result<Vec<String>, String> {
    database::load_orders(&session::require_login()?)
}
#[tauri::command]
fn save_order(order_json: String) -> Result<(), String> {
    database::save_order(&order_json, &session::require_login()?)
}
#[tauri::command]
fn delete_order(id: i64) -> Result<(), String> {
    let s = session::require_admin()?;
    database::delete_order(id, Some(s.user_id)).map_err(|e| e.to_string())
}
#[tauri::command]
fn replace_orders(order_jsons: Vec<String>) -> Result<(), String> {
    let s = session::require_admin()?;
    database::replace_orders(&order_jsons, Some(s.user_id))
}
#[tauri::command]
fn save_attachment(
    os_id: i64,
    attachment_id: String,
    file_name: String,
    mime_type: String,
    data_base64: String,
) -> Result<String, String> {
    let s = session::require_login()?;
    database::save_attachment_checked(&s, os_id, &attachment_id, &file_name, &mime_type, &data_base64)
}
#[tauri::command]
fn read_attachment(stored_path: String, mime_type: String) -> Result<String, String> {
    database::read_attachment_checked(&session::require_login()?, &stored_path, &mime_type)
}
#[tauri::command]
fn delete_attachment(stored_path: String) -> Result<(), String> {
    database::delete_attachment_checked(&session::require_login()?, &stored_path)
}
#[tauri::command]
fn open_attachment(stored_path: String) -> Result<(), String> {
    database::open_attachment_checked(&session::require_login()?, &stored_path)
}
#[tauri::command]
fn backup_now() -> Result<String, String> {
    session::require_admin()?;
    database::backup_now().map_err(|e| e.to_string())
}
#[tauri::command]
fn backup_self_test() -> Result<String, String> {
    session::require_admin()?;
    backup_verify::run()
}
#[tauri::command]
fn auth_login(login: String, password: String) -> Result<session::LoginResult, String> {
    session::login(&login, &password)
}
#[tauri::command]
fn auth_logout() {
    session::logout()
}
#[tauri::command]
fn list_audit(
    entity: Option<String>,
    search: Option<String>,
    limit: i64,
    offset: i64,
) -> Result<Vec<audit_log::AuditEntry>, String> {
    session::require_admin()?;
    database::list_audit(entity.as_deref(), search.as_deref(), limit, offset)
}
#[tauri::command]
fn auth_session() -> Option<i64> {
    session::current().map(|s| s.user_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    database::initialize().expect("não foi possível inicializar o banco S.O.S");
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            app_mode,
            database_location,
            load_snapshot,
            save_snapshot,
            load_orders,
            save_order,
            delete_order,
            replace_orders,
            save_attachment,
            read_attachment,
            delete_attachment,
            open_attachment,
            backup_now,
            backup_self_test,
            auth_login,
            auth_logout,
            auth_session,
            list_audit
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar S.O.S");
}
