use crate::portable;
use crate::registry;
use crate::session::{self, Session};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use rusqlite::{params, Connection, OptionalExtension, Result, Transaction};
use serde_json::Value;
use std::{
    fs,
    path::{Component, Path, PathBuf},
};

const MAX_ATTACHMENT_BYTES: usize = 10 * 1024 * 1024;
pub const SNAPSHOT_USERS: &str = "users";
pub const SNAPSHOT_CATALOGS: &str = "catalogs";
const SNAPSHOT_KEYS: &[&str] = &[SNAPSHOT_USERS, SNAPSHOT_CATALOGS, "works"];

fn db_path() -> PathBuf {
    portable::data_root().join("data").join("sos.db")
}
fn attachments_root() -> PathBuf {
    portable::data_root().join("anexos")
}
fn open() -> Result<Connection> {
    let conn = Connection::open(db_path())?;
    conn.execute_batch("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;")?;
    Ok(conn)
}

fn validate_order(raw: &str) -> std::result::Result<(i64, i64), String> {
    let v: Value = serde_json::from_str(raw).map_err(|_| "JSON de O.S. inválido".to_string())?;
    let id = v.get("id").and_then(Value::as_i64).ok_or("O.S. sem id válido")?;
    let number = v
        .get("number")
        .and_then(Value::as_i64)
        .ok_or("O.S. sem número válido")?;
    if id <= 0 || number <= 0 {
        return Err("Id e número da O.S. devem ser positivos".into());
    }
    let progress = v.get("progress").and_then(Value::as_i64).unwrap_or(-1);
    if !(0..=100).contains(&progress) {
        return Err("Progresso da O.S. fora do intervalo 0-100".into());
    }
    let status = v.get("status").and_then(Value::as_str).unwrap_or("");
    const VALID: &[&str] = &[
        "ABERTA",
        "EM_ANDAMENTO",
        "PARALISADA",
        "AGUARDANDO_MATERIAL",
        "ATENDIDA",
        "CONCLUIDA",
        "CANCELADA",
    ];
    if !VALID.contains(&status) {
        return Err("Status de O.S. inválido".into());
    }
    Ok((id, number))
}

fn compact_audit_json(raw: Option<&str>) -> Option<String> {
    raw.map(|text| {
        let Ok(mut value) = serde_json::from_str::<Value>(text) else {
            return text.to_string();
        };
        if let Some(obj) = value.as_object_mut() {
            obj.remove("history");
        }
        value.to_string()
    })
}

fn audit(
    tx: &Transaction<'_>,
    user_id: Option<i64>,
    action: &str,
    entity_id: Option<i64>,
    before: Option<&str>,
    after: Option<&str>,
) -> Result<()> {
    let compact_before = compact_audit_json(before);
    let compact_after = compact_audit_json(after);
    tx.execute("INSERT INTO audit_logs(user_id,action,entity_type,entity_id,before_json,after_json,machine) VALUES(?1,?2,'WORK_ORDER',?3,?4,?5,?6)",params![user_id,action,entity_id,compact_before.as_deref(),compact_after.as_deref(),std::env::var("COMPUTERNAME").unwrap_or_default()])?;
    Ok(())
}

fn extension_allowed(ext: &str) -> bool {
    matches!(ext, "jpg" | "jpeg" | "png" | "webp" | "gif" | "pdf" | "doc" | "docx")
}
fn mime_allowed(mime: &str) -> bool {
    matches!(
        mime,
        "image/jpeg"
            | "image/png"
            | "image/webp"
            | "image/gif"
            | "application/pdf"
            | "application/msword"
            | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
}
fn safe_attachment_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 80 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}
fn extension_from_name(name: &str) -> std::result::Result<String, String> {
    let ext = Path::new(name)
        .extension()
        .and_then(|x| x.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !extension_allowed(&ext) {
        return Err("Tipo de arquivo não permitido".into());
    }
    Ok(ext)
}
fn safe_stored_path(stored: &str) -> std::result::Result<PathBuf, String> {
    let rel = Path::new(stored);
    if rel.is_absolute() || rel.components().any(|c| !matches!(c, Component::Normal(_))) {
        return Err("Caminho de anexo inválido".into());
    }
    Ok(attachments_root().join(rel))
}

/// Caminho relativo do anexo dentro de `anexos/`: `os-{id}/{anexo}.{extensão}`.
fn attachment_rel_path(os_id: i64, attachment_id: &str, file_name: &str) -> std::result::Result<PathBuf, String> {
    if os_id <= 0 {
        return Err("O.S. inválida para anexo".into());
    }
    if !safe_attachment_id(attachment_id) {
        return Err("Identificador de anexo inválido".into());
    }
    let ext = extension_from_name(file_name)?;
    Ok(PathBuf::from(format!("os-{}", os_id)).join(format!("{}.{}", attachment_id, ext)))
}

fn save_attachment(
    os_id: i64,
    attachment_id: &str,
    file_name: &str,
    mime_type: &str,
    data_base64: &str,
) -> std::result::Result<String, String> {
    if !mime_allowed(mime_type) {
        return Err("Tipo MIME não permitido".into());
    }
    let rel = attachment_rel_path(os_id, attachment_id, file_name)?;
    let ext = extension_from_name(file_name)?;
    let bytes = STANDARD
        .decode(data_base64)
        .map_err(|_| "Conteúdo do anexo inválido".to_string())?;
    if bytes.is_empty() {
        return Err("Anexo vazio".into());
    }
    if bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err("Anexo excede o limite de 10 MB".into());
    }
    let target = attachments_root().join(&rel);
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let temp = target.with_extension(format!("{}.tmp", ext));
    fs::write(&temp, &bytes).map_err(|e| e.to_string())?;
    if target.exists() {
        fs::remove_file(&target).map_err(|e| e.to_string())?;
    }
    fs::rename(&temp, &target).map_err(|e| e.to_string())?;
    Ok(rel.to_string_lossy().replace('\\', "/"))
}

fn read_attachment(stored_path: &str, mime_type: &str) -> std::result::Result<String, String> {
    if !mime_allowed(mime_type) {
        return Err("Tipo MIME não permitido".into());
    }
    let path = safe_stored_path(stored_path)?;
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err("Anexo excede o limite permitido".into());
    }
    Ok(format!("data:{};base64,{}", mime_type, STANDARD.encode(bytes)))
}

fn delete_attachment(stored_path: &str) -> std::result::Result<(), String> {
    let path = safe_stored_path(stored_path)?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ---------- permissões de anexos ----------
//
// Os anexos ficam em `anexos/os-{id}/`. O id é o de uma O.S. ou, no módulo Obras, o de uma
// obra. Regras:
// - anexo de uma O.S. gravada: vale a permissão da O.S. (operador só mexe na própria área);
// - sem O.S. com esse id (obra, ou O.S. nova ainda não salva): qualquer usuário logado pode
//   ver e incluir arquivos novos; substituir ou excluir um arquivo existente é só do Admin,
//   porque obras só são editadas pelo Admin.

/// Lê o id do dono do anexo a partir do caminho `os-{id}/arquivo`.
fn attachment_owner_id(stored: &str) -> std::result::Result<i64, String> {
    let invalid = || "Caminho de anexo inválido".to_string();
    let rel = Path::new(stored);
    let mut parts = rel.components();
    let (Some(Component::Normal(folder)), Some(Component::Normal(_)), None) =
        (parts.next(), parts.next(), parts.next())
    else {
        return Err(invalid());
    };
    folder
        .to_str()
        .and_then(|f| f.strip_prefix("os-"))
        .and_then(|n| n.parse::<i64>().ok())
        .filter(|id| *id > 0)
        .ok_or_else(invalid)
}

fn find_order(id: i64) -> std::result::Result<Option<Value>, String> {
    let conn = open().map_err(|e| e.to_string())?;
    let raw: Option<String> = conn
        .query_row(
            "SELECT order_json FROM work_order_records WHERE id=?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    Ok(raw.and_then(|r| serde_json::from_str(&r).ok()))
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum AttachmentAccess {
    /// Ver ou abrir o arquivo.
    Read,
    /// Incluir um arquivo que ainda não existe.
    Create,
    /// Substituir ou excluir um arquivo que já existe.
    Change,
}

/// Decide se a sessão pode acessar um anexo. `order` é a O.S. dona do anexo, se existir.
fn check_attachment_access(
    session: &Session,
    order: Option<&Value>,
    access: AttachmentAccess,
) -> std::result::Result<(), String> {
    match order {
        Some(order) if !session::can_read_order(session, order) => Err("Você não tem acesso a esta O.S.".into()),
        Some(_) => Ok(()),
        None if access == AttachmentAccess::Change && !session.is_admin() => {
            Err("Somente o Admin pode alterar ou excluir este arquivo.".into())
        }
        None => Ok(()),
    }
}

pub fn save_attachment_checked(
    session: &Session,
    os_id: i64,
    attachment_id: &str,
    file_name: &str,
    mime_type: &str,
    data_base64: &str,
) -> std::result::Result<String, String> {
    let rel = attachment_rel_path(os_id, attachment_id, file_name)?;
    let access = if attachments_root().join(&rel).exists() {
        AttachmentAccess::Change
    } else {
        AttachmentAccess::Create
    };
    check_attachment_access(session, find_order(os_id)?.as_ref(), access)?;
    save_attachment(os_id, attachment_id, file_name, mime_type, data_base64)
}

pub fn read_attachment_checked(
    session: &Session,
    stored_path: &str,
    mime_type: &str,
) -> std::result::Result<String, String> {
    let owner = find_order(attachment_owner_id(stored_path)?)?;
    check_attachment_access(session, owner.as_ref(), AttachmentAccess::Read)?;
    read_attachment(stored_path, mime_type)
}

pub fn delete_attachment_checked(session: &Session, stored_path: &str) -> std::result::Result<(), String> {
    let owner = find_order(attachment_owner_id(stored_path)?)?;
    check_attachment_access(session, owner.as_ref(), AttachmentAccess::Change)?;
    delete_attachment(stored_path)
}

/// Abre o anexo no programa padrão do sistema (Word, visualizador de PDF etc.).
pub fn open_attachment_checked(session: &Session, stored_path: &str) -> std::result::Result<(), String> {
    let owner = find_order(attachment_owner_id(stored_path)?)?;
    check_attachment_access(session, owner.as_ref(), AttachmentAccess::Read)?;
    let path = safe_stored_path(stored_path)?;
    if !path.is_file() {
        return Err("Arquivo não encontrado no HD externo".into());
    }
    // `open` usa a API do sistema (ShellExecute no Windows), sem passar pelo `cmd`, então
    // caminhos com `&`, `^` ou espaços abrem corretamente.
    open::that_detached(&path).map_err(|e| format!("Não foi possível abrir o arquivo: {e}"))
}

fn migrate_legacy_attachment_files(order: &mut Value) -> std::result::Result<bool, String> {
    let os_id = order.get("id").and_then(Value::as_i64).ok_or("O.S. histórica sem id")?;
    let Some(items) = order.get_mut("attachments").and_then(Value::as_array_mut) else {
        return Ok(false);
    };
    let mut changed = false;
    for item in items.iter_mut() {
        if item.get("storedPath").and_then(Value::as_str).is_some() {
            continue;
        }
        let Some(data_url) = item.get("dataUrl").and_then(Value::as_str).map(str::to_string) else {
            continue;
        };
        let Some((head, data)) = data_url.split_once(',') else {
            continue;
        };
        if !head.ends_with(";base64") {
            continue;
        }
        let mime = head
            .strip_prefix("data:")
            .and_then(|x| x.strip_suffix(";base64"))
            .unwrap_or("");
        let id = item.get("id").and_then(Value::as_str).unwrap_or("").to_string();
        let name = item.get("name").and_then(Value::as_str).unwrap_or("").to_string();
        let path = save_attachment(os_id, &id, &name, mime, data)?;
        if let Some(obj) = item.as_object_mut() {
            obj.insert("storedPath".into(), Value::String(path));
            obj.remove("dataUrl");
        }
        changed = true;
    }
    Ok(changed)
}

fn prepare_order(raw: &str) -> std::result::Result<(i64, i64, String), String> {
    let mut value: Value = serde_json::from_str(raw).map_err(|_| "JSON de O.S. inválido".to_string())?;
    migrate_legacy_attachment_files(&mut value)?;
    let json = value.to_string();
    let (id, number) = validate_order(&json)?;
    Ok((id, number, json))
}

fn migrate_legacy_orders(conn: &mut Connection) -> Result<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM work_order_records", [], |r| r.get(0))?;
    if count == 0 {
        let legacy: Option<String> = conn
            .query_row("SELECT value_json FROM app_snapshots WHERE key='orders'", [], |r| {
                r.get(0)
            })
            .optional()?;
        if let Some(raw) = legacy {
            if let Ok(items) = serde_json::from_str::<Vec<Value>>(&raw) {
                let tx = conn.transaction()?;
                for item in items {
                    let json = item.to_string();
                    if let Ok((id, number)) = validate_order(&json) {
                        tx.execute("INSERT OR REPLACE INTO work_order_records(id,number,order_json,updated_at) VALUES(?1,?2,?3,CURRENT_TIMESTAMP)",params![id,number,json])?;
                    }
                }
                tx.commit()?;
            }
        }
    }
    let mut stmt = conn.prepare("SELECT id,order_json FROM work_order_records")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
    let mut pending = Vec::new();
    for row in rows {
        let (id, raw) = row?;
        if let Ok(mut value) = serde_json::from_str::<Value>(&raw) {
            if migrate_legacy_attachment_files(&mut value).unwrap_or(false) {
                pending.push((id, value.to_string()));
            }
        }
    }
    drop(stmt);
    for (id, json) in pending {
        conn.execute(
            "UPDATE work_order_records SET order_json=?1,updated_at=CURRENT_TIMESTAMP WHERE id=?2",
            params![json, id],
        )?;
    }
    Ok(())
}

pub fn initialize() -> Result<()> {
    let root = portable::data_root();
    fs::create_dir_all(root.join("data")).ok();
    fs::create_dir_all(root.join("anexos")).ok();
    fs::create_dir_all(root.join("backups")).ok();
    fs::create_dir_all(root.join("logs")).ok();
    let mut conn = open()?;
    conn.execute_batch(include_str!("../migrations/001_initial.sql"))?;
    conn.execute_batch(include_str!("../migrations/002_operational_hardening.sql"))?;
    conn.execute_batch(include_str!("../migrations/003_registry_tables.sql"))?;
    migrate_legacy_orders(&mut conn)?;
    archive_previous_years(&mut conn)?;
    let needs_registry = !registry::is_active(&conn).unwrap_or(true);
    drop(conn);
    if needs_registry {
        // Cópia completa antes de mover usuários e cadastros para as tabelas novas.
        if let Err(e) = create_backup("antes-tabelas") {
            eprintln!("Backup antes da migração falhou: {e}");
        }
        let mut conn = open()?;
        // Se a migração falhar, o sistema continua usando o snapshot JSON como antes.
        if let Err(e) = registry::migrate_from_snapshots(&mut conn) {
            eprintln!("Migração de usuários/cadastros adiada: {e}");
        }
    }
    let _ = backup_daily();
    Ok(())
}

/// Usuários e cadastros vêm das tabelas próprias (depois da migração); obras continuam
/// no snapshot JSON. O formato devolvido para a tela é o mesmo nos dois casos.
pub fn load_snapshot(key: &str) -> std::result::Result<Option<String>, String> {
    let conn = open().map_err(|e| e.to_string())?;
    if registry::is_active(&conn)? {
        if key == SNAPSHOT_USERS {
            let users = registry::read_users(&conn)?;
            return Ok((!users.is_empty()).then(|| Value::Array(users).to_string()));
        }
        if key == SNAPSHOT_CATALOGS {
            let count: i64 = conn
                .query_row("SELECT COUNT(*) FROM catalog_items", [], |r| r.get(0))
                .map_err(|e| e.to_string())?;
            return if count == 0 {
                Ok(None)
            } else {
                Ok(Some(registry::read_catalogs(&conn)?.to_string()))
            };
        }
    }
    conn.query_row(
        "SELECT value_json FROM app_snapshots WHERE key=?1",
        params![key],
        |row| row.get(0),
    )
    .optional()
    .map_err(|e| e.to_string())
}
/// Campos de senha e de bloqueio: ficam só no backend e nunca vão para a tela.
const CREDENTIAL_FIELDS: &[&str] = &["passwordHash", "passwordSalt", "failedAttempts", "lockedUntil"];

/// Versão de `load_snapshot` usada pela tela: a lista de usuários vai sem hash e salt.
pub fn load_snapshot_public(key: &str) -> std::result::Result<Option<String>, String> {
    // Só as chaves conhecidas: a linha antiga `orders` (cópia de todas as O.S. de antes da
    // migração) não pode ser lida por aqui, senão escaparia do filtro por área.
    if !SNAPSHOT_KEYS.contains(&key) {
        return Err("Tipo de dado desconhecido".into());
    }
    let raw = load_snapshot(key)?;
    if key != SNAPSHOT_USERS {
        return Ok(raw);
    }
    let Some(raw) = raw else { return Ok(None) };
    let mut users: Vec<Value> = serde_json::from_str(&raw).map_err(|_| "Lista de usuários inválida".to_string())?;
    for user in users.iter_mut().filter_map(Value::as_object_mut) {
        user.remove("passwordHash");
        user.remove("passwordSalt");
    }
    serde_json::to_string(&users).map(Some).map_err(|e| e.to_string())
}

/// A tela não conhece hash e salt. Quando ela devolve a lista de usuários, quem não teve a
/// senha trocada mantém a credencial e o estado de bloqueio gravados no banco.
fn keep_stored_credentials(incoming: &str, stored: Option<&str>) -> std::result::Result<String, String> {
    let mut users: Vec<Value> = serde_json::from_str(incoming).map_err(|_| "Lista de usuários inválida".to_string())?;
    let stored: Vec<Value> = stored
        .and_then(|raw| serde_json::from_str(raw).ok())
        .unwrap_or_default();
    for user in users.iter_mut().filter_map(Value::as_object_mut) {
        let new_password = user
            .get("passwordHash")
            .and_then(Value::as_str)
            .is_some_and(|h| !h.is_empty());
        if new_password {
            continue;
        }
        let Some(id) = user.get("id").and_then(Value::as_i64) else {
            continue;
        };
        let previous = stored.iter().find(|u| u.get("id").and_then(Value::as_i64) == Some(id));
        for field in CREDENTIAL_FIELDS {
            match previous.and_then(|p| p.get(*field)) {
                Some(value) => user.insert((*field).into(), value.clone()),
                None => user.remove(*field),
            };
        }
    }
    serde_json::to_string(&users).map_err(|e| e.to_string())
}

/// O.S. de anos anteriores ficam arquivadas (mesma regra do frontend). Feito aqui na
/// inicialização porque, antes do login, o frontend não tem permissão para regravar O.S.
fn archive_previous_years(conn: &mut Connection) -> Result<()> {
    let current_year: i32 = chrono::Local::now().format("%Y").to_string().parse().unwrap_or(0);
    let mut stmt = conn.prepare("SELECT id,order_json FROM work_order_records")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))?;
    let mut pending = Vec::new();
    for row in rows {
        let (id, raw) = row?;
        let Ok(mut value) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let opened = value.get("openedAt").and_then(Value::as_str).unwrap_or("");
        let archived = value.get("archived").and_then(Value::as_bool).unwrap_or(false);
        let year: i32 = opened
            .get(..4)
            .filter(|_| opened.get(4..5) == Some("-"))
            .and_then(|y| y.parse().ok())
            .unwrap_or(0);
        let old = year > 0 && year < current_year;
        if old && !archived {
            value["archived"] = Value::Bool(true);
            pending.push((id, value.to_string()));
        }
    }
    drop(stmt);
    let tx = conn.transaction()?;
    for (id, json) in pending {
        tx.execute(
            "UPDATE work_order_records SET order_json=?1,updated_at=CURRENT_TIMESTAMP WHERE id=?2",
            params![json, id],
        )?;
    }
    tx.commit()
}

/// Gravação de cadastros, obras e usuários: só o Admin, exceto na primeira gravação de
/// cada chave (primeiro acesso, quando ainda não existe ninguém logado).
pub fn save_snapshot_checked(key: &str, value_json: &str) -> std::result::Result<(), String> {
    if !SNAPSHOT_KEYS.contains(&key) {
        return Err("Tipo de dado desconhecido".into());
    }
    let stored = load_snapshot(key)?;
    let exists = stored.as_deref().is_some_and(|raw| raw.trim() != "[]");
    let actor = if exists {
        Some(session::require_admin()?.user_id)
    } else {
        session::current().map(|s| s.user_id)
    };
    if key == SNAPSHOT_USERS {
        let merged = keep_stored_credentials(value_json, stored.as_deref())?;
        return save_snapshot(key, &merged, actor, true);
    }
    // A carga inicial dos cadastros padrão não é auditada item por item (seriam centenas de
    // "criações" sem autor); o primeiro administrador, sim.
    save_snapshot(key, value_json, actor, exists)
}

/// `with_audit` fica desligado só para as tentativas de login, que têm auditoria própria.
pub fn save_snapshot(
    key: &str,
    value_json: &str,
    actor: Option<i64>,
    with_audit: bool,
) -> std::result::Result<(), String> {
    let mut conn = open().map_err(|e| e.to_string())?;
    if registry::is_active(&conn)? && (key == SNAPSHOT_USERS || key == SNAPSHOT_CATALOGS) {
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        if key == SNAPSHOT_USERS {
            registry::write_users(&tx, value_json, actor, with_audit)?
        } else {
            registry::write_catalogs(&tx, value_json, actor, with_audit)?
        }
        return tx.commit().map_err(|e| e.to_string());
    }
    save_snapshot_json(&conn, key, value_json).map_err(|e| e.to_string())
}

/// Registra entrada, falha e bloqueio de login na auditoria.
pub fn audit_auth(user_id: Option<i64>, action: &str, login: &str) -> std::result::Result<(), String> {
    let conn = open().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO audit_logs(user_id,action,entity_type,entity_id,after_json,machine) VALUES(?1,?2,'AUTH',?1,?3,?4)",
        params![
            user_id,
            action,
            serde_json::json!({"login":login}).to_string(),
            std::env::var("COMPUTERNAME").unwrap_or_default()
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn save_snapshot_json(conn: &Connection, key: &str, value_json: &str) -> Result<()> {
    conn.execute("INSERT INTO app_snapshots(key,value_json,updated_at) VALUES(?1,?2,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=CURRENT_TIMESTAMP",params![key,value_json])?;
    Ok(())
}

/// Devolve só as O.S. que a sessão pode ver (operador: só a própria área).
pub fn load_orders(session: &Session) -> std::result::Result<Vec<String>, String> {
    let conn = open().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT order_json FROM work_order_records ORDER BY id DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| r.get::<_, String>(0))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for row in rows {
        let raw = row.map_err(|e| e.to_string())?;
        let visible = session.sees_all()
            || serde_json::from_str::<Value>(&raw).is_ok_and(|order| session::can_read_order(session, &order));
        if visible {
            out.push(raw);
        }
    }
    Ok(out)
}

fn is_work_id(id: i64) -> std::result::Result<bool, String> {
    let works: Vec<Value> = load_snapshot("works")?
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default();
    Ok(works.iter().any(|w| w.get("id").and_then(Value::as_i64) == Some(id)))
}

/// Anexo no formato antigo: conteúdo em `dataUrl` e ainda sem arquivo gravado.
fn has_inline_attachment(order: &Value) -> bool {
    order.get("attachments").and_then(Value::as_array).is_some_and(|items| {
        items
            .iter()
            .any(|a| a.get("storedPath").and_then(Value::as_str).is_none() && a.get("dataUrl").is_some())
    })
}

pub fn save_order(order_json: &str, session: &Session) -> std::result::Result<(), String> {
    let user_id = Some(session.user_id);
    // A permissão é conferida antes de `prepare_order`, que pode gravar arquivos de anexo.
    let incoming: Value = serde_json::from_str(order_json).map_err(|_| "JSON de O.S. inválido".to_string())?;
    let incoming_id = incoming.get("id").and_then(Value::as_i64).ok_or("O.S. sem id válido")?;
    let existing = find_order(incoming_id)?;
    session::check_order_write(session, existing.as_ref(), &incoming)?;
    if !session.is_admin() {
        // A pasta `anexos/os-{id}` também guarda arquivos de obras. Criar uma O.S. com o id de
        // uma obra daria ao operador acesso aos arquivos dela.
        if existing.is_none() && is_work_id(incoming_id)? {
            return Err("Este identificador já pertence a uma obra.".into());
        }
        // Anexos chegam pelo comando `save_attachment`, que confere a permissão. Anexo embutido
        // em base64 (formato antigo) só é aceito do Admin, porque gravaria o arquivo direto.
        if has_inline_attachment(&incoming) {
            return Err("Anexo inválido: envie o arquivo pelo botão de anexos.".into());
        }
    }
    let (id, number, json) = prepare_order(order_json)?;
    let mut conn = open().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    let before: Option<String> = tx
        .query_row(
            "SELECT order_json FROM work_order_records WHERE id=?1",
            params![id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let before_value = before
        .as_deref()
        .and_then(|raw| serde_json::from_str::<Value>(raw).ok());
    let after_value: Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    // Confere de novo dentro da transação, com a versão que vai ser substituída.
    session::check_order_write(session, before_value.as_ref(), &after_value)?;
    tx.execute("INSERT INTO work_order_records(id,number,order_json,updated_at) VALUES(?1,?2,?3,CURRENT_TIMESTAMP) ON CONFLICT(id) DO UPDATE SET number=excluded.number,order_json=excluded.order_json,updated_at=CURRENT_TIMESTAMP",params![id,number,&json]).map_err(|e|e.to_string())?;
    audit(
        &tx,
        user_id,
        if before.is_some() { "UPDATE" } else { "CREATE" },
        Some(id),
        before.as_deref(),
        Some(&json),
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn delete_order(id: i64, user_id: Option<i64>) -> Result<()> {
    let mut conn = open()?;
    let tx = conn.transaction()?;
    let before: Option<String> = tx
        .query_row(
            "SELECT order_json FROM work_order_records WHERE id=?1",
            params![id],
            |r| r.get(0),
        )
        .optional()?;
    tx.execute("DELETE FROM work_order_records WHERE id=?1", params![id])?;
    audit(&tx, user_id, "DELETE", Some(id), before.as_deref(), None)?;
    tx.commit()?;
    let dir = attachments_root().join(format!("os-{}", id));
    if dir.exists() {
        let _ = fs::remove_dir_all(dir);
    }
    Ok(())
}

pub fn replace_orders(order_jsons: &[String], user_id: Option<i64>) -> std::result::Result<(), String> {
    let mut validated = Vec::with_capacity(order_jsons.len());
    for raw in order_jsons {
        validated.push(prepare_order(raw)?);
    }
    let mut conn = open().map_err(|e| e.to_string())?;
    let tx = conn.transaction().map_err(|e| e.to_string())?;
    tx.execute("DELETE FROM work_order_records", [])
        .map_err(|e| e.to_string())?;
    for (id, number, json) in validated {
        tx.execute(
            "INSERT INTO work_order_records(id,number,order_json,updated_at) VALUES(?1,?2,?3,CURRENT_TIMESTAMP)",
            params![id, number, json],
        )
        .map_err(|e| e.to_string())?;
    }
    audit(&tx, user_id, "IMPORT", None, None, None).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_audit(
    entity: Option<&str>,
    search: Option<&str>,
    limit: i64,
    offset: i64,
) -> std::result::Result<Vec<crate::audit_log::AuditEntry>, String> {
    let conn = open().map_err(|e| e.to_string())?;
    crate::audit_log::query(&conn, entity, search, limit, offset)
}

pub fn database_location() -> String {
    db_path().to_string_lossy().to_string()
}

fn copy_dir_recursive(source: &Path, target: &Path) -> std::io::Result<()> {
    if !source.exists() {
        return Ok(());
    }
    fs::create_dir_all(target)?;
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        let src = entry.path();
        let dst = target.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            copy_dir_recursive(&src, &dst)?
        } else {
            fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

fn create_backup(label: &str) -> std::io::Result<String> {
    let root = portable::data_root();
    let backup_dir = root.join("backups");
    fs::create_dir_all(&backup_dir)?;
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let target = backup_dir.join(format!("sos-{}-{}", label, stamp));
    fs::create_dir_all(&target)?;
    fs::copy(db_path(), target.join("sos.db"))?;
    copy_dir_recursive(&attachments_root(), &target.join("anexos"))?;
    fs::write(target.join("LEIA-ME.txt"),"Backup completo do S.O.S. Contém o banco sos.db e a pasta anexos. Mantenha os dois juntos durante uma restauração.")?;
    Ok(target.to_string_lossy().to_string())
}
pub fn backup_now() -> std::io::Result<String> {
    create_backup("backup")
}
fn backup_daily() -> std::io::Result<Option<String>> {
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    let conn = open().map_err(|e| std::io::Error::other(e.to_string()))?;
    let last: Option<String> = conn
        .query_row("SELECT value FROM settings WHERE key='last_auto_backup'", [], |r| {
            r.get(0)
        })
        .optional()
        .map_err(|e| std::io::Error::other(e.to_string()))?;
    if last.as_deref() == Some(&today) {
        return Ok(None);
    }
    drop(conn);
    let path = create_backup("auto")?;
    let conn = open().map_err(|e| std::io::Error::other(e.to_string()))?;
    conn.execute("INSERT INTO settings(key,value,updated_at) VALUES('last_auto_backup',?1,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP",params![today]).map_err(|e|std::io::Error::other(e.to_string()))?;
    Ok(Some(path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::{Role, Scope};
    use serde_json::json;

    fn operador(scope: Scope) -> Session {
        Session {
            user_id: 2,
            role: Role::Operador,
            scope,
        }
    }
    fn admin() -> Session {
        Session {
            user_id: 1,
            role: Role::Admin,
            scope: Scope::Executivo,
        }
    }

    #[test]
    fn le_dono_do_anexo_pelo_caminho() {
        assert_eq!(attachment_owner_id("os-42/abc.pdf"), Ok(42));
        assert!(attachment_owner_id("os-42").is_err());
        assert!(attachment_owner_id("os-42/sub/abc.pdf").is_err());
        assert!(attachment_owner_id("../os-42/abc.pdf").is_err());
        assert!(attachment_owner_id("outra/abc.pdf").is_err());
        assert!(attachment_owner_id("os-0/abc.pdf").is_err());
    }

    #[test]
    fn anexo_de_os_segue_a_area_da_os() {
        let os_educacao = json!({"secretaria": "Educação"});
        let saude = operador(Scope::Saude);
        for access in [
            AttachmentAccess::Read,
            AttachmentAccess::Create,
            AttachmentAccess::Change,
        ] {
            assert!(check_attachment_access(&saude, Some(&os_educacao), access).is_err());
            assert!(check_attachment_access(&operador(Scope::Educacao), Some(&os_educacao), access).is_ok());
            assert!(check_attachment_access(&admin(), Some(&os_educacao), access).is_ok());
        }
    }

    #[test]
    fn anexo_sem_os_so_admin_altera() {
        let saude = operador(Scope::Saude);
        assert!(check_attachment_access(&saude, None, AttachmentAccess::Read).is_ok());
        assert!(check_attachment_access(&saude, None, AttachmentAccess::Create).is_ok());
        assert!(check_attachment_access(&saude, None, AttachmentAccess::Change).is_err());
        assert!(check_attachment_access(&admin(), None, AttachmentAccess::Change).is_ok());
    }

    #[test]
    fn detecta_anexo_embutido_em_base64() {
        assert!(has_inline_attachment(
            &json!({"attachments": [{"id": "a", "dataUrl": "data:x"}]})
        ));
        assert!(!has_inline_attachment(
            &json!({"attachments": [{"id": "a", "storedPath": "os-1/a.pdf", "dataUrl": "data:x"}]})
        ));
        assert!(!has_inline_attachment(&json!({"attachments": []})));
        assert!(!has_inline_attachment(&json!({})));
    }

    #[test]
    fn senha_gravada_e_mantida_quando_a_tela_nao_envia() {
        let stored = json!([
            {"id": 1, "login": "admin", "passwordHash": "h1", "passwordSalt": "s1", "failedAttempts": 3, "lockedUntil": null},
            {"id": 2, "login": "ana", "passwordHash": "h2", "passwordSalt": "s2", "failedAttempts": 0, "lockedUntil": null}
        ])
        .to_string();
        let incoming = json!([
            {"id": 1, "login": "admin", "name": "Novo nome", "failedAttempts": 0},
            {"id": 2, "login": "ana", "passwordHash": "novo", "passwordSalt": "sal", "failedAttempts": 0, "lockedUntil": null},
            {"id": 3, "login": "sem-senha"}
        ])
        .to_string();
        let merged: Vec<Value> =
            serde_json::from_str(&keep_stored_credentials(&incoming, Some(&stored)).unwrap()).unwrap();
        assert_eq!(merged[0]["passwordHash"], "h1");
        assert_eq!(
            merged[0]["failedAttempts"], 3,
            "a tela não zera o contador de tentativas"
        );
        assert_eq!(merged[0]["name"], "Novo nome");
        assert_eq!(merged[1]["passwordHash"], "novo", "senha trocada pelo Admin é gravada");
        assert!(merged[2].get("passwordHash").is_none());
    }
}
