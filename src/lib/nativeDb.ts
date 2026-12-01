export const SNAPSHOT_CATALOGS = 'catalogs';
export const SNAPSHOT_USERS = 'users';
export const SNAPSHOT_WORKS = 'works';

export function isDesktopMode(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function invoke<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const api = await import('@tauri-apps/api/core');
  return api.invoke<T>(command, args);
}

/**
 * Resultado de uma gravação no banco do desktop. Em caso de falha, `error` traz a mensagem
 * do Rust (por exemplo "Sessão expirada" ou "Você não tem acesso a esta O.S."), para a tela
 * mostrar o motivo real em vez de um aviso genérico.
 */
export type DesktopResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

function errorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) return error;
  if (error instanceof Error && error.message) return error.message;
  return 'Erro desconhecido no banco de dados.';
}

/** Executa um comando do Rust e transforma a exceção em `DesktopResult`. */
async function run<T>(
  command: string,
  args: Record<string, unknown>,
  logLabel: string
): Promise<DesktopResult<T>> {
  try {
    return { ok: true, value: await invoke<T>(command, args) };
  } catch (error) {
    console.error(logLabel, error);
    return { ok: false, error: errorMessage(error) };
  }
}

const SKIPPED: DesktopResult = { ok: true, value: undefined };

export async function loadDesktopSnapshot<T>(key: string): Promise<T | null> {
  if (!isDesktopMode()) return null;
  try {
    const raw = await invoke<string | null>('load_snapshot', { key });
    return raw ? (JSON.parse(raw) as T) : null;
  } catch (error) {
    console.error(`Falha ao carregar snapshot ${key} do SQLite.`, error);
    return null;
  }
}

export async function saveDesktopSnapshot<T>(key: string, value: T): Promise<DesktopResult> {
  if (!isDesktopMode()) return SKIPPED;
  return run('save_snapshot', { key, valueJson: JSON.stringify(value) }, `Falha ao salvar ${key}.`);
}

/** O.S. que o usuário logado pode ver. Só funciona depois do login. */
export async function loadDesktopOrders<T>(): Promise<DesktopResult<T[]>> {
  if (!isDesktopMode()) return { ok: true, value: [] };
  const result = await run<string[]>('load_orders', {}, 'Falha ao carregar O.S. do SQLite.');
  return result.ok ? { ok: true, value: result.value.map((raw) => JSON.parse(raw) as T) } : result;
}

export async function saveDesktopOrder<T>(order: T): Promise<DesktopResult> {
  if (!isDesktopMode()) return SKIPPED;
  return run('save_order', { orderJson: JSON.stringify(order) }, 'Falha ao salvar O.S.');
}

export async function deleteDesktopOrder(id: number): Promise<DesktopResult> {
  if (!isDesktopMode()) return SKIPPED;
  return run('delete_order', { id }, 'Falha ao excluir O.S.');
}

export async function replaceDesktopOrders<T>(orders: T[]): Promise<DesktopResult> {
  if (!isDesktopMode()) return SKIPPED;
  return run(
    'replace_orders',
    { orderJsons: orders.map((x) => JSON.stringify(x)) },
    'Falha ao importar O.S.'
  );
}

/** Grava o arquivo em `sos-data/anexos` e devolve o caminho relativo dele. */
export async function saveDesktopAttachment(
  osId: number,
  attachmentId: string,
  fileName: string,
  mimeType: string,
  dataBase64: string
): Promise<DesktopResult<string>> {
  if (!isDesktopMode()) return { ok: false, error: 'Disponível apenas na versão desktop.' };
  return run(
    'save_attachment',
    { osId, attachmentId, fileName, mimeType, dataBase64 },
    'Falha ao salvar anexo.'
  );
}

export async function readDesktopAttachment(
  storedPath: string,
  mimeType: string
): Promise<string | null> {
  if (!isDesktopMode()) return null;
  try {
    return await invoke<string>('read_attachment', { storedPath, mimeType });
  } catch (error) {
    console.error('Falha ao ler anexo do HD externo.', error);
    return null;
  }
}

export async function deleteDesktopAttachment(storedPath: string): Promise<DesktopResult> {
  if (!isDesktopMode()) return SKIPPED;
  return run('delete_attachment', { storedPath }, 'Falha ao excluir anexo.');
}

export async function openDesktopAttachment(storedPath: string): Promise<DesktopResult> {
  if (!isDesktopMode()) return { ok: false, error: 'Disponível apenas na versão desktop.' };
  return run('open_attachment', { storedPath }, 'Falha ao abrir anexo no programa padrão.');
}

export async function runDesktopBackupSelfTest(): Promise<string | null> {
  if (!isDesktopMode()) return null;
  try {
    return await invoke<string>('backup_self_test');
  } catch (error) {
    console.error('Falha no autoteste de backup/restauração.', error);
    return null;
  }
}

export async function getDesktopDatabaseLocation(): Promise<string | null> {
  if (!isDesktopMode()) return null;
  try {
    return await invoke<string>('database_location');
  } catch {
    return null;
  }
}
export async function createDesktopBackup(): Promise<string | null> {
  if (!isDesktopMode()) return null;
  try {
    return await invoke<string>('backup_now');
  } catch (error) {
    console.error('Falha ao criar backup do SQLite.', error);
    return null;
  }
}

export type DesktopLoginResult<U> = { user: U | null; reason: 'LOCKED' | 'INVALID' | null };

/** Login feito no Rust: ele confere a senha e abre a sessão usada nas permissões. */
export async function desktopLogin<U>(login: string, password: string) {
  return invoke<DesktopLoginResult<U>>('auth_login', { login, password });
}

export async function desktopLogout(): Promise<void> {
  if (!isDesktopMode()) return;
  try {
    await invoke<void>('auth_logout');
  } catch (error) {
    console.error('Falha ao encerrar a sessão no backend.', error);
  }
}

/** Id do usuário com sessão aberta no Rust (some ao fechar o programa). */
export async function desktopSessionUserId(): Promise<number | null> {
  if (!isDesktopMode()) return null;
  try {
    return await invoke<number | null>('auth_session');
  } catch {
    return null;
  }
}

/** Registro de auditoria (só Admin). Lança erro com a mensagem do backend se recusado. */
export async function listDesktopAudit<T>(
  entity: string | null,
  search: string,
  limit: number,
  offset: number
): Promise<T[]> {
  return invoke<T[]>('list_audit', { entity, search: search.trim() || null, limit, offset });
}
