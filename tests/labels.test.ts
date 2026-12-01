import { describe, expect, it } from 'vitest';
import { estimateLabel, priorityLabel, statusLabel } from '../src/lib/labels';

describe('labels', () => {
  it('traduz status e prioridade para texto amigável', () => {
    expect(statusLabel('EM_ANDAMENTO')).toBe('Em andamento');
    expect(statusLabel('CONCLUIDA')).toBe('Concluída');
    expect(priorityLabel('MEDIA')).toBe('Média');
  });

  it('mantém valores desconhecidos de dados antigos', () => {
    expect(statusLabel('OUTRO')).toBe('OUTRO');
  });

  it('usa singular e plural no tempo previsto', () => {
    expect(estimateLabel({ estimatedAmount: 1, estimatedUnit: 'DIARIAS' })).toBe('1 diária');
    expect(estimateLabel({ estimatedAmount: 2, estimatedUnit: 'DIARIAS' })).toBe('2 diárias');
    expect(estimateLabel({ estimatedAmount: 1, estimatedUnit: 'HORAS' })).toBe('1 hora');
    expect(estimateLabel({ estimatedAmount: 1.5, estimatedUnit: 'HORAS' })).toBe('1,5 horas');
  });
});
