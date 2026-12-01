// Textos que a tela mostra para os valores internos (ex.: "MEDIA" → "Média").
import { Priority, StatusOS, WorkOrder } from '../types';

export const STATUS_LABELS: Record<StatusOS, string> = {
  ABERTA: 'Aberta',
  EM_ANDAMENTO: 'Em andamento',
  PARALISADA: 'Paralisada',
  AGUARDANDO_MATERIAL: 'Aguardando material',
  ATENDIDA: 'Atendida',
  CONCLUIDA: 'Concluída',
  CANCELADA: 'Cancelada',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  BAIXA: 'Baixa',
  MEDIA: 'Média',
  ALTA: 'Alta',
  URGENTE: 'Urgente',
};

/** Valores desconhecidos (dados antigos) aparecem como vieram. */
export const statusLabel = (status: string) => STATUS_LABELS[status as StatusOS] ?? status;
export const priorityLabel = (priority: string) =>
  PRIORITY_LABELS[priority as Priority] ?? priority;

const amountFormat = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** "1 diária", "2 diárias", "1,5 horas". */
export function estimateLabel(os: Pick<WorkOrder, 'estimatedAmount' | 'estimatedUnit'>) {
  const amount = Number(os.estimatedAmount) || 0;
  const one = amount === 1;
  const unit = os.estimatedUnit === 'HORAS' ? (one ? 'hora' : 'horas') : one ? 'diária' : 'diárias';
  return `${amountFormat.format(amount)} ${unit}`;
}
