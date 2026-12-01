import { lazy, Suspense, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  ClipboardPlus,
  FileText,
  Database,
  BarChart3,
  Archive,
  LogOut,
  Users,
  Building2,
  HardDrive,
  ShieldCheck,
  FileSpreadsheet,
  HardHat,
  Menu,
  X,
} from 'lucide-react';
import Dashboard from './pages/Dashboard';
import WorkOrderDetail from './pages/WorkOrderDetail';
import WorkOrderForm from './pages/WorkOrderForm';
import WorkOrders from './pages/WorkOrders';
import Login from './pages/Login';
import Cadastros from './pages/Cadastros';
import Usuarios from './pages/Usuarios';
import Reports from './pages/Reports';
import ArchivedOrders from './pages/ArchivedOrders';
import Works from './pages/Works';
import DataBackup, { SosBackupFile } from './pages/DataBackup';
import Auditoria from './pages/Auditoria';

// A importação usa a biblioteca de planilhas (pesada) e só é aberta pelo Admin.
const ImportSpreadsheet = lazy(() => import('./pages/ImportSpreadsheet'));
import { StatusOS, WorkOrder } from './types';
import {
  clearOrdersCache,
  loadOrders,
  normalizeOrders,
  recalcOverdue,
  saveOrders,
} from './lib/storage';
import { AppUser, UserScope, currentUser, loadUsers, logout, saveUsers } from './lib/auth';
import { Catalogs, loadCatalogs, saveCatalogs } from './lib/catalogs';
import { orderScope } from './lib/orderScope';
import {
  auditEvent,
  CLOSED_STATUSES,
  duplicateWarning,
  prepareHistoricalOrders,
  statusChangeError,
  withAutoAudit,
} from './lib/orderRules';
import {
  createDesktopBackup,
  DesktopResult,
  deleteDesktopOrder,
  desktopSessionUserId,
  getDesktopDatabaseLocation,
  isDesktopMode,
  loadDesktopOrders,
  loadDesktopSnapshot,
  replaceDesktopOrders,
  saveDesktopOrder,
  saveDesktopSnapshot,
  SNAPSHOT_CATALOGS,
  SNAPSHOT_USERS,
} from './lib/nativeDb';
import { notifyError } from './lib/notify';

type View =
  | 'dashboard'
  | 'orders'
  | 'new'
  | 'edit'
  | 'cadastros'
  | 'usuarios'
  | 'reports'
  | 'archived'
  | 'backup'
  | 'import'
  | 'works'
  | 'audit';
export const OWN_TEAM = 'Mão de obra própria — Departamento de Engenharia';
export const RP_NAME = 'RP CONSTRUÇÕES LOCAÇÕES E CONSULTORIA EIRELI';
export const INOVART_NAME = 'INOVART COMÉRCIO DE EQUIPAMENTOS EIRELI EPP';
const SCOPE_LABELS: Record<UserScope, string> = {
  EXECUTIVO: 'Executivo',
  SAUDE: 'Saúde',
  EDUCACAO: 'Educação',
  GABINETE: 'Gabinete do Prefeito',
};
function ensureWorkforceOptions(c: Catalogs): Catalogs {
  const obsolete = new Set(['Equipe da Secretaria', 'Empresa Terceirizada']);
  const equipes = c.equipes
    .filter((x) => !obsolete.has(x.name))
    .map((x) =>
      x.name === 'Equipe Própria'
        ? { ...x, name: OWN_TEAM, detail: 'Mão de obra própria do Departamento de Engenharia' }
        : x
    );
  const defaults = [
    {
      id: 91000,
      name: OWN_TEAM,
      active: true,
      detail: 'Mão de obra própria do Departamento de Engenharia',
    },
    {
      id: 91001,
      name: RP_NAME,
      active: true,
      detail: 'Empresa terceirizada • Manutenções dos órgãos do Executivo',
    },
    {
      id: 91002,
      name: INOVART_NAME,
      active: true,
      detail: 'Empresa terceirizada • Manutenções da Saúde',
    },
  ];
  defaults.forEach((item) => {
    if (!equipes.some((x) => x.name === item.name)) equipes.push(item);
  });
  return { ...c, equipes };
}

export default function App() {
  const desktop = isDesktopMode();
  const [session, setSession] = useState<AppUser | null>(() => currentUser());
  // No desktop as O.S. só chegam do Rust depois do login (já filtradas pela área do usuário).
  const [orders, setOrders] = useState<WorkOrder[]>(() =>
    desktop ? [] : prepareHistoricalOrders(normalizeOrders(loadOrders()))
  );
  const [catalogs, setCatalogs] = useState<Catalogs>(() => ensureWorkforceOptions(loadCatalogs()));
  const [users, setUsers] = useState<AppUser[]>(() => loadUsers());
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<View>('dashboard');
  // No celular o menu lateral fica recolhido para o conteúdo aparecer primeiro.
  const [menuOpen, setMenuOpen] = useState(false);
  const [hydrating, setHydrating] = useState(desktop);
  const [databaseLocation, setDatabaseLocation] = useState<string | null>(null);
  const [loadingOrders, setLoadingOrders] = useState(false);

  useEffect(() => {
    if (!desktop) {
      setHydrating(false);
      return;
    }
    let cancelled = false;
    (async () => {
      clearOrdersCache();
      const [savedCatalogs, savedUsers, location] = await Promise.all([
        loadDesktopSnapshot<Catalogs>(SNAPSHOT_CATALOGS),
        loadDesktopSnapshot<AppUser[]>(SNAPSHOT_USERS),
        getDesktopDatabaseLocation(),
      ]);
      if (cancelled) return;
      if (savedCatalogs) {
        const prepared = ensureWorkforceOptions(savedCatalogs);
        saveCatalogs(prepared);
        setCatalogs(prepared);
      } else await saveDesktopSnapshot(SNAPSHOT_CATALOGS, catalogs);
      if (savedUsers) {
        saveUsers(savedUsers);
        setUsers(loadUsers());
      } else if (users.length && users.every((u) => u.passwordHash && u.passwordSalt)) {
        // Versões antigas guardavam os usuários só no navegador: leva-os para o banco.
        await saveDesktopSnapshot(SNAPSHOT_USERS, users);
      } else {
        // O banco é a fonte dos usuários no desktop. Sem usuários lá, vale o primeiro acesso.
        saveUsers([]);
        setUsers([]);
      }
      setDatabaseLocation(location);
      // A sessão do Rust some ao fechar o programa; sem ela as gravações seriam recusadas.
      const backendUserId = await desktopSessionUserId();
      if (currentUser() && backendUserId !== currentUser()?.id) logout();
      setSession(currentUser());
      setHydrating(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Depois do login (ou ao reabrir com a sessão do Rust ativa), busca as O.S. no banco.
  const sessionId = session?.id;
  useEffect(() => {
    if (!desktop || hydrating) return;
    if (sessionId === undefined) {
      setOrders([]);
      return;
    }
    let cancelled = false;
    setLoadingOrders(true);
    loadDesktopOrders<WorkOrder>().then((result) => {
      if (cancelled) return;
      setLoadingOrders(false);
      if (!result.ok) {
        notifyError(`Não foi possível carregar as O.S. do banco.\n\n${result.error}`);
        return;
      }
      setOrders(prepareHistoricalOrders(normalizeOrders(result.value)));
    });
    return () => {
      cancelled = true;
    };
  }, [desktop, hydrating, sessionId]);

  useEffect(() => setMenuOpen(false), [view, selected]);

  if (hydrating)
    return (
      <div style={{ padding: 32, fontFamily: 'system-ui' }}>
        <h2>S.O.S</h2>
        <p>Carregando banco de dados do HD externo…</p>
      </div>
    );
  if (!session)
    return (
      <Login
        onLogin={(user) => {
          // O login atualiza tentativas/bloqueio; recarrega a lista para não sobrescrevê-la depois.
          setUsers(loadUsers());
          setSession(user);
        }}
      />
    );
  const isAdmin = session.role === 'ADMIN';
  const sessionScope: UserScope = session.scope || 'EXECUTIVO';
  const canSeeAll = isAdmin || sessionScope === 'GABINETE';
  const accessibleOrders = canSeeAll
    ? orders
    : orders.filter((o) => orderScope(o) === sessionScope);
  const current = accessibleOrders.find((x) => x.id === selected);
  const goDashboard = () => {
    setSelected(null);
    setView('dashboard');
  };

  /** Mostra o motivo real da falha devolvido pelo banco (sessão, permissão, HD etc.). */
  const failed = (message: string, result: DesktopResult<unknown>) => {
    if (!result.ok) notifyError(`${message}\n\nMotivo: ${result.error}`);
    return false;
  };

  const persistOrderChange = async (producer: (previous: WorkOrder[]) => WorkOrder[]) => {
    const next = prepareHistoricalOrders(producer(orders)).map(recalcOverdue);
    if (desktop) {
      const oldById = new Map(orders.map((o) => [o.id, o]));
      const nextById = new Map(next.map((o) => [o.id, o]));
      for (const item of next) {
        const before = oldById.get(item.id);
        if (!before || JSON.stringify(before) !== JSON.stringify(item)) {
          const saved = await saveDesktopOrder(item);
          if (!saved.ok) return failed(`Não foi possível salvar a O.S. ${item.number}.`, saved);
        }
      }
      for (const item of orders) {
        if (!nextById.has(item.id)) {
          const deleted = await deleteDesktopOrder(item.id);
          if (!deleted.ok)
            return failed(`Não foi possível excluir a O.S. ${item.number}.`, deleted);
        }
      }
    } else if (!saveOrders(next)) {
      notifyError(
        'Não foi possível salvar a alteração. O armazenamento deste navegador pode estar cheio.'
      );
      return false;
    }
    setOrders(next);
    return true;
  };

  const persistCatalogs = async (next: Catalogs) => {
    if (desktop) {
      const saved = await saveDesktopSnapshot(SNAPSHOT_CATALOGS, next);
      if (!saved.ok) {
        failed('Não foi possível salvar o cadastro.', saved);
        return;
      }
      saveCatalogs(next);
    } else if (!saveCatalogs(next)) {
      notifyError('Não foi possível salvar o cadastro.');
      return;
    }
    setCatalogs(next);
  };
  const persistUsers = async (next: AppUser[]) => {
    if (desktop) {
      const saved = await saveDesktopSnapshot(SNAPSHOT_USERS, next);
      if (!saved.ok) {
        failed('Não foi possível salvar o usuário.', saved);
        return;
      }
      saveUsers(next);
    } else if (!saveUsers(next)) {
      notifyError('Não foi possível salvar a alteração de usuário.');
      return;
    }
    setUsers(loadUsers());
    const refreshed = next.find((x) => x.id === session.id && x.active);
    if (refreshed) setSession(refreshed);
  };

  const importBackup = async (backup: SosBackupFile) => {
    const nextOrders = prepareHistoricalOrders(normalizeOrders(backup.orders));
    const nextCatalogs = ensureWorkforceOptions(backup.catalogs);
    if (desktop) {
      const replaced = await replaceDesktopOrders(nextOrders);
      if (!replaced.ok) return failed('A importação das O.S. não foi concluída.', replaced);
      const saved = await saveDesktopSnapshot(SNAPSHOT_CATALOGS, nextCatalogs);
      if (!saved.ok) return failed('A importação dos cadastros não foi concluída.', saved);
    }
    if ((!desktop && !saveOrders(nextOrders)) || !saveCatalogs(nextCatalogs)) {
      notifyError('Não foi possível atualizar o armazenamento local de apoio.');
      return false;
    }
    setOrders(nextOrders);
    setCatalogs(nextCatalogs);
    setSelected(null);
    setView('dashboard');
    return true;
  };
  const importSpreadsheetOrders = async (items: WorkOrder[]) => {
    if (!isAdmin) return false;
    const used = new Set(orders.map((o) => o.id));
    let nextId = Date.now();
    const safe = items.map((item) => {
      let id = item.id;
      while (used.has(id)) {
        id = ++nextId;
      }
      used.add(id);
      return {
        ...item,
        id,
        history: [
          auditEvent(
            'IMPORTACAO',
            'O.S. importada de planilha',
            session.name,
            item.importBatch || item.importOrigin
          ),
          ...(item.history || []),
        ],
      };
    });
    const merged = prepareHistoricalOrders(normalizeOrders([...safe, ...orders])).map(
      recalcOverdue
    );
    if (desktop) {
      const replaced = await replaceDesktopOrders(merged);
      if (!replaced.ok) return failed('A planilha não pôde ser gravada no banco.', replaced);
    } else if (!saveOrders(merged)) {
      notifyError('Não foi possível atualizar o armazenamento local de apoio.');
      return false;
    }
    setOrders(merged);
    setSelected(null);
    return true;
  };

  const updateOrder = async (os: WorkOrder): Promise<boolean> => {
    if (!canSeeAll && orderScope(os) !== sessionScope) {
      notifyError('Você não tem acesso a esta O.S.');
      return false;
    }
    if (!Number.isInteger(os.number) || os.number <= 0) {
      notifyError('Informe um número de O.S. válido.');
      return false;
    }
    const before = orders.find((x) => x.id === os.id);
    const ruleError = statusChangeError(before, os, isAdmin);
    if (ruleError) {
      notifyError(ruleError);
      return false;
    }
    const secured =
      !isAdmin && sessionScope !== 'GABINETE'
        ? { ...os, importOrigin: SCOPE_LABELS[sessionScope] }
        : os;
    const updated = recalcOverdue(withAutoAudit(before, secured, session.name));
    const saved = await persistOrderChange((previous) =>
      previous.map((x) => (x.id === updated.id ? updated : x))
    );
    if (saved) setSelected(updated.id);
    return saved;
  };
  const bulkStatusChange = async (ids: number[], status: StatusOS, pauseReason?: string) => {
    const requested = new Set(ids);
    // Operador não reabre O.S. concluída/cancelada: essas ficam de fora do lote.
    const reopenBlocked = (o: WorkOrder) =>
      !isAdmin && CLOSED_STATUSES.includes(o.status) && o.status !== status;
    const allowed = new Set(
      accessibleOrders.filter((o) => !o.archived && !reopenBlocked(o)).map((o) => o.id)
    );
    const targets = orders.filter((o) => requested.has(o.id) && allowed.has(o.id) && !o.archived);
    const skipped = orders.filter((o) => requested.has(o.id) && reopenBlocked(o));
    if (skipped.length)
      notifyError(
        `${skipped.length} O.S. concluída(s) ou cancelada(s) ficaram de fora: somente o Admin pode reabri-las (${skipped.map((o) => o.number).join(', ')}).`
      );
    if (!targets.length) {
      notifyError('Nenhuma O.S. ativa válida foi encontrada para atualização.');
      return false;
    }
    if (status === 'PARALISADA' && !pauseReason?.trim()) {
      notifyError('Informe o motivo da paralisação.');
      return false;
    }
    return persistOrderChange((previous) =>
      previous.map((o) => {
        if (!requested.has(o.id) || !allowed.has(o.id) || o.archived) return o;
        const next: WorkOrder = {
          ...o,
          status,
          pauseReason: status === 'PARALISADA' ? pauseReason?.trim() : o.pauseReason,
          attended: status === 'ATENDIDA' || status === 'CONCLUIDA',
          progress: status === 'CONCLUIDA' ? 100 : o.progress,
        };
        return recalcOverdue(withAutoAudit(o, next, session.name));
      })
    );
  };
  const bulkCharge = async (ids: number[], context: string) => {
    const requested = new Set(ids);
    const allowed = new Set(
      accessibleOrders
        .filter(
          (o) =>
            !o.archived &&
            o.overdueDays > 0 &&
            !['ATENDIDA', 'CONCLUIDA', 'CANCELADA'].includes(o.status)
        )
        .map((o) => o.id)
    );
    const targets = orders.filter((o) => requested.has(o.id) && allowed.has(o.id));
    if (!targets.length) {
      notifyError('Nenhuma O.S. ativa em atraso foi encontrada para registrar a cobrança.');
      return false;
    }
    return persistOrderChange((previous) =>
      previous.map((o) => {
        if (!requested.has(o.id) || !allowed.has(o.id)) return o;
        const previousCharges = (o.history || []).filter(
          (h) => h.kind === 'MENSAGEM' && h.messageKind === 'ATRASO'
        ).length;
        const event = auditEvent(
          'MENSAGEM',
          'Cobrança em lote — atraso',
          session.name,
          `Cobrança nº ${previousCharges + 1} • ${context}`,
          'ATRASO'
        );
        return { ...o, history: [event, ...(o.history || [])] };
      })
    );
  };
  const saveForm = async (os: WorkOrder) => {
    if (!Number.isInteger(os.number) || os.number <= 0) {
      notifyError('Informe um número de O.S. válido.');
      return;
    }
    const secured =
      !isAdmin && sessionScope !== 'GABINETE'
        ? { ...os, importOrigin: SCOPE_LABELS[sessionScope] }
        : !os.importOrigin
          ? { ...os, importOrigin: SCOPE_LABELS[orderScope(os)] }
          : os;
    const before = orders.find((x) => x.id === secured.id);
    const ruleError = statusChangeError(before, secured, isAdmin);
    if (ruleError) {
      notifyError(ruleError);
      return;
    }
    const duplicate = duplicateWarning(secured, orders);
    if (
      duplicate &&
      !confirm(`Atenção: possível O.S. duplicada.\n\n${duplicate}\n\nDeseja salvar mesmo assim?`)
    )
      return;
    const updated = recalcOverdue(withAutoAudit(before, secured, session.name));
    const saved = await persistOrderChange((previous) =>
      before ? previous.map((x) => (x.id === updated.id ? updated : x)) : [updated, ...previous]
    );
    if (saved) {
      setSelected(updated.id);
      setView('dashboard');
    }
  };
  const remove = async (id: number) => {
    if (!isAdmin) return notifyError('Somente Admin pode excluir uma O.S.');
    const saved = await persistOrderChange((previous) => previous.filter((o) => o.id !== id));
    if (saved) goDashboard();
  };
  const signout = () => {
    logout();
    if (desktop) setOrders([]);
    setSession(null);
  };
  const openOrder = (id: number) => {
    const allowed = accessibleOrders.some((o) => o.id === id);
    if (!allowed) {
      notifyError('Você não tem acesso a esta O.S.');
      return;
    }
    setSelected(id);
    setView('dashboard');
  };

  return (
    <div className="institution-shell">
      <header className="municipal-header">
        <div className="department-title">
          <Building2 size={18} />
          <div>
            <b>Departamento de Engenharia</b>
            <span>S.O.S — Sistema de Ordens de Manutenção</span>
          </div>
        </div>
        <div className="user-chip">
          <strong>{session.name}</strong>
          <span>
            {isAdmin ? 'ADMIN • Todas as áreas' : `OPERADOR • ${SCOPE_LABELS[sessionScope]}`}
          </span>
        </div>
      </header>
      <div className="app-shell">
        <aside className={`sidebar${menuOpen ? ' is-open' : ''}`}>
          <div className="side-heading">
            <strong>S.O.S</strong>
            <span>Gestão de obras e manutenções</span>
          </div>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="main-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
            {menuOpen ? 'Fechar menu' : 'Menu'}
          </button>
          <nav id="main-nav" aria-label="Menu principal">
            <button
              className={view === 'dashboard' && !selected ? 'active' : ''}
              onClick={goDashboard}
            >
              <LayoutDashboard size={18} />
              Dashboard
            </button>
            <button
              className={view === 'new' ? 'active' : ''}
              onClick={() => {
                setSelected(null);
                setView('new');
              }}
            >
              <ClipboardPlus size={18} />
              Nova O.S.
            </button>
            <button
              className={view === 'orders' ? 'active' : ''}
              onClick={() => {
                setSelected(null);
                setView('orders');
              }}
            >
              <FileText size={18} />
              Ordens de Serviço
            </button>
            <button
              className={view === 'reports' ? 'active' : ''}
              onClick={() => {
                setSelected(null);
                setView('reports');
              }}
            >
              <BarChart3 size={18} />
              Relatórios
            </button>
            <button
              className={view === 'archived' ? 'active' : ''}
              onClick={() => {
                setSelected(null);
                setView('archived');
              }}
            >
              <Archive size={18} />
              Arquivadas
            </button>
            <button
              className={view === 'works' ? 'active' : ''}
              onClick={() => {
                setSelected(null);
                setView('works');
              }}
            >
              <HardHat size={18} />
              Obras
            </button>
            {isAdmin && (
              <div
                style={{
                  fontSize: 10,
                  fontWeight: 800,
                  letterSpacing: '.12em',
                  color: '#b8d8ca',
                  padding: '16px 12px 5px',
                }}
              >
                ADMINISTRATIVO
              </div>
            )}
            {isAdmin && (
              <button
                className={view === 'cadastros' ? 'active' : ''}
                onClick={() => {
                  setSelected(null);
                  setView('cadastros');
                }}
              >
                <Database size={18} />
                Cadastros
              </button>
            )}
            {isAdmin && (
              <button
                className={view === 'import' ? 'active' : ''}
                onClick={() => {
                  setSelected(null);
                  setView('import');
                }}
              >
                <FileSpreadsheet size={18} />
                Importar Planilha
              </button>
            )}
            {isAdmin && (
              <button
                className={view === 'usuarios' ? 'active' : ''}
                onClick={() => {
                  setSelected(null);
                  setView('usuarios');
                }}
              >
                <Users size={18} />
                Usuários
              </button>
            )}
            {isAdmin && (
              <button
                className={view === 'backup' ? 'active' : ''}
                onClick={() => {
                  setSelected(null);
                  setView('backup');
                }}
              >
                <HardDrive size={18} />
                Backup / Migração
              </button>
            )}
            {isAdmin && (
              <button
                className={view === 'audit' ? 'active' : ''}
                onClick={() => {
                  setSelected(null);
                  setView('audit');
                }}
              >
                <ShieldCheck size={18} />
                Auditoria
              </button>
            )}
          </nav>
          <button className="logout" onClick={signout}>
            <LogOut size={18} />
            Sair
          </button>
        </aside>
        <main className="main">
          {loadingOrders && <p className="hint">Carregando O.S. do banco de dados…</p>}
          {view === 'works' ? (
            <Works isAdmin={isAdmin} />
          ) : view === 'import' && isAdmin ? (
            <Suspense fallback={<p className="hint">Carregando…</p>}>
              <ImportSpreadsheet orders={orders} onImport={importSpreadsheetOrders} />
            </Suspense>
          ) : view === 'audit' && isAdmin ? (
            <Auditoria />
          ) : view === 'backup' && isAdmin ? (
            <DataBackup
              orders={orders}
              catalogs={catalogs}
              desktop={desktop}
              databaseLocation={databaseLocation}
              onImport={importBackup}
              onNativeBackup={createDesktopBackup}
            />
          ) : view === 'cadastros' && isAdmin ? (
            <Cadastros catalogs={catalogs} onChange={persistCatalogs} isAdmin={isAdmin} />
          ) : view === 'usuarios' && isAdmin ? (
            <Usuarios users={users} onChange={persistUsers} />
          ) : view === 'reports' ? (
            <Reports orders={accessibleOrders} onOpen={openOrder} onBulkCharge={bulkCharge} />
          ) : view === 'archived' ? (
            <ArchivedOrders orders={accessibleOrders} onOpen={openOrder} />
          ) : view === 'orders' ? (
            <WorkOrders
              orders={accessibleOrders}
              onOpen={openOrder}
              onBulkStatus={bulkStatusChange}
            />
          ) : view === 'new' ? (
            <WorkOrderForm
              catalogs={catalogs}
              number={0}
              onCancel={goDashboard}
              onSave={saveForm}
              canReopen={isAdmin}
            />
          ) : view === 'edit' && current ? (
            <WorkOrderForm
              catalogs={catalogs}
              initial={current}
              number={current.number}
              onCancel={() => setView('dashboard')}
              onSave={saveForm}
              canReopen={isAdmin}
            />
          ) : current ? (
            <WorkOrderDetail
              os={current}
              actor={session.name}
              onBack={goDashboard}
              onEdit={() => setView('edit')}
              onChange={updateOrder}
              onDelete={() => remove(current.id)}
              canDelete={isAdmin}
            />
          ) : (
            <Dashboard orders={accessibleOrders} onOpen={openOrder} onNew={() => setView('new')} />
          )}
        </main>
      </div>
      <footer className="municipal-footer">
        <span>Prefeitura Municipal de Trindade • Departamento de Engenharia</span>
        <span>
          {desktop
            ? `Banco SQLite externo${databaseLocation ? ` • ${databaseLocation}` : ''}`
            : 'S.O.S — Sistema interno de Ordens de Manutenção'}
        </span>
      </footer>
    </div>
  );
}
