import { describe, expect, it } from 'vitest';
import { buildOrderMessage, formatDate, orderSummary } from '../src/lib/orderMessages';
import type { WorkOrder } from '../src/types';

const os = {
  number: 42,
  secretaria: 'Saúde',
  unidade: 'UBS Centro',
  local: 'Recepção',
  description: 'Trocar lâmpadas',
  team: 'Equipe Própria',
  status: 'EM_ANDAMENTO',
  progress: 40,
  deadline: '2026-05-10',
  materialsSummary: '',
  overdueDays: 1,
} as WorkOrder;

describe('orderMessages', () => {
  it('formata data no padrão brasileiro', () => {
    expect(formatDate('2026-05-10')).toBe('10/05/2026');
  });

  it('monta o resumo da O.S.', () => {
    const text = orderSummary(os);
    expect(text).toContain('O.S. 42 — Saúde / UBS Centro');
    expect(text).toContain('Status: Em andamento');
    expect(text).toContain('Materiais: Não informado');
  });

  it('cobrança de atraso usa singular para 1 dia e mostra o local completo', () => {
    const text = buildOrderMessage(os, 'ATRASO');
    expect(text).toContain('em atraso há 1 dia.');
    expect(text).toContain('Local: Saúde / UBS Centro / Recepção');
    expect(text).toContain('Equipe/empresa responsável: Equipe Própria');
  });

  it('pedido de andamento traz status e progresso', () => {
    expect(buildOrderMessage(os, 'ANDAMENTO')).toContain('Progresso registrado: 40%');
  });
});
