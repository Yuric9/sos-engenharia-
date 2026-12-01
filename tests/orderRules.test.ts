import { describe, expect, it } from 'vitest';
import {
  duplicateWarning,
  prepareHistoricalOrders,
  statusChangeError,
  withAutoAudit,
} from '../src/lib/orderRules';
import type { WorkOrder } from '../src/types';

const order = (extra: Partial<WorkOrder> = {}) =>
  ({
    id: 1,
    number: 10,
    openedAt: '2026-03-01',
    status: 'ABERTA',
    secretaria: 'Saúde',
    unidade: 'UBS Centro',
    serviceType: 'Elétrica',
    description: 'Trocar lâmpadas',
    archived: false,
    attachments: [],
    history: [],
    ...extra,
  }) as WorkOrder;

describe('statusChangeError', () => {
  it('só o Admin reabre O.S. concluída ou cancelada', () => {
    const concluida = order({ status: 'CONCLUIDA' });
    const reaberta = order({ status: 'EM_ANDAMENTO' });
    expect(statusChangeError(concluida, reaberta, false)).toContain('Admin');
    expect(statusChangeError(order({ status: 'CANCELADA' }), reaberta, false)).toContain('Admin');
    expect(statusChangeError(concluida, reaberta, true)).toBeNull();
  });

  it('permite editar uma O.S. concluída sem mudar o status', () => {
    const concluida = order({ status: 'CONCLUIDA' });
    expect(statusChangeError(concluida, { ...concluida, observations: 'ok' }, false)).toBeNull();
  });

  it('exige motivo ao paralisar', () => {
    const aberta = order();
    expect(statusChangeError(aberta, order({ status: 'PARALISADA' }), true)).toContain('motivo');
    expect(
      statusChangeError(aberta, order({ status: 'PARALISADA', pauseReason: '   ' }), true)
    ).toContain('motivo');
    expect(
      statusChangeError(aberta, order({ status: 'PARALISADA', pauseReason: 'Sem material' }), false)
    ).toBeNull();
  });

  it('não exige motivo de O.S. que já estava paralisada', () => {
    const paralisada = order({ status: 'PARALISADA' });
    expect(statusChangeError(paralisada, { ...paralisada, progress: 50 }, false)).toBeNull();
  });
});

describe('withAutoAudit', () => {
  it('registra criação', () => {
    const created = withAutoAudit(undefined, order(), 'Ana');
    expect(created.history?.[0]).toMatchObject({ kind: 'CRIACAO', detail: 'O.S. 10/2026' });
  });

  it('registra mudança de status com o motivo da paralisação', () => {
    const next = order({ status: 'PARALISADA', pauseReason: 'Chuva' });
    const event = withAutoAudit(order(), next, 'Ana').history?.[0];
    expect(event).toMatchObject({ kind: 'STATUS', actor: 'Ana' });
    expect(event?.detail).toBe('ABERTA → PARALISADA • Motivo: Chuva');
  });

  it('registra edição simples só quando algo mudou', () => {
    expect(withAutoAudit(order(), order(), 'Ana').history).toEqual([]);
    expect(withAutoAudit(order(), order({ description: 'Outro' }), 'Ana').history?.[0].kind).toBe(
      'EDICAO'
    );
  });
});

describe('duplicateWarning', () => {
  const existing = order({ id: 1 });

  it('avisa número repetido no mesmo ano e origem', () => {
    expect(duplicateWarning(order({ id: 2 }), [existing])).toContain('10/2026');
  });

  it('avisa número repetido em outro ano', () => {
    expect(duplicateWarning(order({ id: 2, openedAt: '2025-05-01' }), [existing])).toContain(
      'já aparece em 2026'
    );
  });

  it('ignora o mesmo número em outra origem e a própria O.S.', () => {
    expect(duplicateWarning(order({ id: 2, secretaria: 'Educação' }), [existing])).toBeNull();
    expect(duplicateWarning(existing, [existing])).toBeNull();
  });

  it('avisa O.S. muito parecida com outro número', () => {
    expect(duplicateWarning(order({ id: 2, number: 99 }), [existing])).toContain('muito parecida');
  });
});

describe('prepareHistoricalOrders', () => {
  it('arquiva O.S. de anos anteriores', () => {
    const [old, current] = prepareHistoricalOrders(
      [order({ openedAt: '2025-12-31' }), order({ openedAt: '2026-01-02' })],
      2026
    );
    expect(old.archived).toBe(true);
    expect(current.archived).toBe(false);
  });
});
