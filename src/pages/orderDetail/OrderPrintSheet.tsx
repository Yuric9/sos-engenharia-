import { formatDate } from '../../lib/orderMessages';
import { WorkOrder } from '../../types';
import { estimateLabel, priorityLabel, statusLabel } from '../../lib/labels';

/** Folha da O.S. usada só na impressão (fica escondida na tela). */
export default function OrderPrintSheet({ os }: { os: WorkOrder }) {
  return (
    <section className="print-os-sheet" aria-hidden="true">
      <div className="print-os-head">
        <div>
          <strong>S.O.S — Sistema de Ordens de Manutenção</strong>
          <span>Departamento de Engenharia • Prefeitura Municipal de Trindade</span>
        </div>
        <b>O.S. {os.number}</b>
      </div>
      <div className="print-os-status">
        <span>{statusLabel(os.status)}</span>
        <strong>{os.serviceType}</strong>
        <em>{os.progress}% concluído</em>
      </div>
      <div className="print-os-grid">
        <div>
          <label>Data de abertura</label>
          <b>{formatDate(os.openedAt)}</b>
        </div>
        <div>
          <label>Prazo</label>
          <b>{formatDate(os.deadline)}</b>
        </div>
        <div>
          <label>Prioridade</label>
          <b>{priorityLabel(os.priority)}</b>
        </div>
        <div>
          <label>Secretaria</label>
          <b>{os.secretaria}</b>
        </div>
        <div>
          <label>Unidade / Órgão</label>
          <b>{os.unidade}</b>
        </div>
        <div>
          <label>Local / Setor</label>
          <b>{os.local || '—'}</b>
        </div>
        <div>
          <label>Equipe</label>
          <b>{os.team}</b>
        </div>
        <div>
          <label>Origem da mão de obra</label>
          <b>{os.workforceOrigin}</b>
        </div>
        <div>
          <label>Tempo previsto</label>
          <b>{estimateLabel(os)}</b>
        </div>
      </div>
      <div className="print-os-block">
        <label>Descrição do serviço</label>
        <p>{os.description}</p>
      </div>
      <div className="print-os-block">
        <label>Materiais previstos/utilizados</label>
        <p>{os.materialsSummary || 'Nenhum material informado.'}</p>
      </div>
      <div className="print-os-block">
        <label>Observações</label>
        <p>{os.observations || 'Nenhuma observação registrada.'}</p>
      </div>
      <div className="print-os-bottom">
        <span>
          Ofício / Documento: <b>{os.officeDocument || '—'}</b>
        </span>
        <span>
          Anexos: <b>{os.attachments?.length || 0}</b>
        </span>
        <span>
          Atendida: <b>{os.attended ? 'Sim' : 'Não'}</b>
        </span>
      </div>
      <div className="print-os-sign">
        <div>Responsável pelo registro</div>
        <div>Responsável pela execução/conferência</div>
      </div>
    </section>
  );
}
