// Textos prontos para copiar e enviar (WhatsApp, e-mail) sobre uma O.S.
import { WorkOrder } from '../types';
import { statusLabel } from './labels';

export type MessageKind = 'ATRASO' | 'PREVISAO' | 'ANDAMENTO' | 'MATERIAL' | 'FOTOS' | 'CONCLUSAO';
export const MESSAGE_LABELS: Record<MessageKind, string> = {
  ATRASO: 'Cobrar atraso',
  PREVISAO: 'Pedir previsão',
  ANDAMENTO: 'Atualização de andamento',
  MATERIAL: 'Material pendente',
  FOTOS: 'Solicitar fotos',
  CONCLUSAO: 'Confirmar conclusão',
};

/** Data `AAAA-MM-DD` no formato brasileiro. */
export const formatDate = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('pt-BR');

/** Resumo curto da O.S. para compartilhar. */
export function orderSummary(os: WorkOrder) {
  return `O.S. ${os.number} — ${os.secretaria} / ${os.unidade}\nServiço: ${os.description}\nEquipe: ${os.team}\nStatus: ${statusLabel(os.status)}\nProgresso: ${os.progress}%\nPrazo: ${formatDate(os.deadline)}\nMateriais: ${os.materialsSummary || 'Não informado'}`;
}

/** Mensagem pronta para o tipo de cobrança/solicitação escolhido. */
export function buildOrderMessage(os: WorkOrder, kind: MessageKind) {
  const locationLine = `${os.secretaria}${os.unidade ? ` / ${os.unidade}` : ''}${os.local ? ` / ${os.local}` : ''}`;
  const teamLine =
    os.team && os.team !== 'Não informado' ? `\nEquipe/empresa responsável: ${os.team}` : '';
  const base = `O.S. nº ${os.number}\nServiço: ${os.description}\nLocal: ${locationLine}\nPrazo: ${formatDate(os.deadline)}${teamLine}`;
  if (kind === 'ATRASO')
    return `Cobrança de O.S. em atraso\n\nOlá. Solicitamos atualização referente à ${base}.\nA O.S. encontra-se em atraso há ${os.overdueDays} ${os.overdueDays === 1 ? 'dia' : 'dias'}.\n\nFavor informar a situação atual do serviço e a previsão para conclusão.\n\nDepartamento de Engenharia`;
  if (kind === 'PREVISAO')
    return `Solicitação de previsão de atendimento\n\nOlá. Solicitamos uma previsão de atendimento referente à ${base}.\n\nFavor informar a data prevista para início/execução do serviço.\n\nDepartamento de Engenharia`;
  if (kind === 'ANDAMENTO')
    return `Solicitação de atualização de andamento\n\nOlá. Solicitamos atualização referente à ${base}.\nStatus atual: ${statusLabel(os.status)}\nProgresso registrado: ${os.progress}%\n\nFavor informar o que já foi executado, o que ainda falta e a previsão para conclusão.\n\nDepartamento de Engenharia`;
  if (kind === 'MATERIAL')
    return `Cobrança de material pendente\n\nOlá. Solicitamos atualização referente à ${base}.\nMateriais registrados: ${os.materialsSummary || 'não informados'}\n\nFavor informar a situação do material pendente e a previsão para continuidade do serviço.\n\nDepartamento de Engenharia`;
  if (kind === 'FOTOS')
    return `Solicitação de registro fotográfico\n\nOlá. Referente à ${base}.\n\nFavor encaminhar fotos do serviço executado, preferencialmente do antes, durante e após a execução, para registro e acompanhamento da O.S.\n\nDepartamento de Engenharia`;
  return `Confirmação de conclusão de serviço\n\nOlá. Referente à ${base}.\n\nFavor confirmar se o serviço foi executado e concluído de forma satisfatória no local. Caso exista alguma pendência, pedimos que seja informada.\n\nDepartamento de Engenharia`;
}
