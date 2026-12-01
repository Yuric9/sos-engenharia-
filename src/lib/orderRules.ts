// Regras de negócio das Ordens de Serviço, separadas das telas para poderem ser testadas.
// As regras de status também são conferidas no Rust (`src-tauri/src/session.rs`); aqui elas
// servem para avisar o usuário antes de tentar gravar.
import { AuditEvent, AuditKind, StatusOS, WorkOrder } from '../types';
import { compactScopeValue } from './orderScope';

/** Status que encerram a O.S.: depois deles, só o Admin pode mudar o status de novo. */
export const CLOSED_STATUSES: StatusOS[] = ['CONCLUIDA', 'CANCELADA'];

export function yearOf(date: string) {
  return /^\d{4}-/.test(date) ? date.slice(0, 4) : '';
}

/** O.S. de anos anteriores ficam arquivadas automaticamente. */
export function prepareHistoricalOrders(
  items: WorkOrder[],
  currentYear = new Date().getFullYear()
) {
  return items.map((o) => {
    const y = Number(yearOf(o.openedAt));
    return y > 0 && y < currentYear && !o.archived ? { ...o, archived: true } : o;
  });
}

/**
 * Confere as regras de mudança de status. Devolve a mensagem de erro, ou `null` se pode gravar.
 * - O.S. concluída ou cancelada só é reaberta pelo Admin.
 * - Ao paralisar, o motivo é obrigatório.
 */
export function statusChangeError(
  before: WorkOrder | undefined,
  next: WorkOrder,
  isAdmin: boolean
): string | null {
  if (
    before &&
    CLOSED_STATUSES.includes(before.status) &&
    before.status !== next.status &&
    !isAdmin
  )
    return 'Somente o Admin pode reabrir uma O.S. concluída ou cancelada.';
  const becamePaused = next.status === 'PARALISADA' && before?.status !== 'PARALISADA';
  if (becamePaused && !next.pauseReason?.trim()) return 'Informe o motivo da paralisação.';
  return null;
}

export function auditEvent(
  kind: AuditKind,
  label: string,
  actor: string,
  detail?: string,
  messageKind?: string
): AuditEvent {
  return {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    kind,
    label,
    detail,
    actor,
    messageKind,
  };
}

function comparable(o: WorkOrder) {
  const { history, ...rest } = o;
  return rest;
}

/** Acrescenta ao histórico da O.S. o que mudou entre `before` e `next`. */
export function withAutoAudit(
  before: WorkOrder | undefined,
  next: WorkOrder,
  actor: string
): WorkOrder {
  const history = [...(next.history || before?.history || [])];
  if (!before)
    return {
      ...next,
      history: [
        auditEvent('CRIACAO', 'O.S. criada', actor, `O.S. ${next.number}/${yearOf(next.openedAt)}`),
        ...history,
      ],
    };
  let added = false;
  if (before.status !== next.status) {
    const change = `${before.status.replaceAll('_', ' ')} → ${next.status.replaceAll('_', ' ')}`;
    const reason =
      next.status === 'PARALISADA' && next.pauseReason?.trim()
        ? ` • Motivo: ${next.pauseReason.trim()}`
        : '';
    history.unshift(auditEvent('STATUS', 'Status alterado', actor, change + reason));
    added = true;
  }
  if (before.archived !== next.archived) {
    history.unshift(
      auditEvent(
        next.archived ? 'ARQUIVO' : 'RESTAURACAO',
        next.archived ? 'O.S. arquivada' : 'O.S. restaurada',
        actor
      )
    );
    added = true;
  }
  const beforeIds = new Set((before.attachments || []).map((a) => a.id));
  const nextIds = new Set((next.attachments || []).map((a) => a.id));
  const addedFiles = (next.attachments || []).filter((a) => !beforeIds.has(a.id));
  const removedFiles = (before.attachments || []).filter((a) => !nextIds.has(a.id));
  if (addedFiles.length || removedFiles.length) {
    const detail = [
      addedFiles.length ? `${addedFiles.length} anexado(s)` : null,
      removedFiles.length ? `${removedFiles.length} removido(s)` : null,
    ]
      .filter(Boolean)
      .join(' • ');
    history.unshift(auditEvent('ANEXO', 'Anexos atualizados', actor, detail));
    added = true;
  }
  if (!added && JSON.stringify(comparable(before)) !== JSON.stringify(comparable(next)))
    history.unshift(auditEvent('EDICAO', 'O.S. editada', actor));
  return { ...next, history };
}

/**
 * Procura uma O.S. possivelmente duplicada na mesma origem (regra 2 de LOGICA-SISTEMA.md:
 * o aviso não bloqueia o salvamento). Devolve o motivo do aviso, ou `null`.
 */
export function duplicateWarning(order: WorkOrder, others: WorkOrder[]): string | null {
  const compact = compactScopeValue;
  const candidates = others.filter((x) => x.id !== order.id);
  const source = compact(order.importOrigin || order.secretaria);
  const sameSource = (x: WorkOrder) => compact(x.importOrigin || x.secretaria) === source;
  const sameNumberYear = candidates.find(
    (x) =>
      x.number === order.number && yearOf(x.openedAt) === yearOf(order.openedAt) && sameSource(x)
  );
  if (sameNumberYear)
    return `Já existe a O.S. ${order.number}/${yearOf(order.openedAt)} nesta mesma origem.`;
  const sameNumberOtherYear = candidates.find((x) => x.number === order.number && sameSource(x));
  if (sameNumberOtherYear)
    return `O número ${order.number} já aparece em ${yearOf(sameNumberOtherYear.openedAt)} nesta mesma origem.`;
  const verySimilar = candidates.find(
    (x) =>
      sameSource(x) &&
      x.openedAt === order.openedAt &&
      compact(x.unidade) === compact(order.unidade) &&
      compact(x.serviceType) === compact(order.serviceType) &&
      compact(x.description) === compact(order.description)
  );
  if (verySimilar) return 'Já existe uma O.S. muito parecida nesta mesma origem.';
  return null;
}
