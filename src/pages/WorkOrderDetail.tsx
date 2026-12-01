import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Pencil,
  Archive,
  Trash2,
  Printer,
  Share2,
  Plus,
  Camera,
  FileText,
  Clock3,
  Users,
  MessageSquareText,
  ExternalLink,
  X,
} from 'lucide-react';
import { Attachment, AuditEvent, WorkOrder } from '../types';
import { buildOrderMessage, MESSAGE_LABELS, MessageKind, orderSummary } from '../lib/orderMessages';
import AttachmentViewer from './orderDetail/AttachmentViewer';
import {
  ALLOWED_MIME,
  DESKTOP_MAX_BYTES,
  fileKind,
  fileSize,
  fileToBase64,
  fileToDataUrl,
  ViewerState,
  WEB_MAX_BYTES,
} from './orderDetail/attachmentFiles';
import OrderPrintSheet from './orderDetail/OrderPrintSheet';
import {
  deleteDesktopAttachment,
  isDesktopMode,
  openDesktopAttachment,
  readDesktopAttachment,
  saveDesktopAttachment,
} from '../lib/nativeDb';
import { notifyError, notifySuccess } from '../lib/notify';
import { useDialog } from '../components/useDialog';
import { estimateLabel, priorityLabel, statusLabel } from '../lib/labels';

export default function WorkOrderDetail({
  os,
  actor,
  onBack,
  onEdit,
  onChange,
  onDelete,
  canDelete,
}: {
  os: WorkOrder;
  actor: string;
  onBack: () => void;
  onEdit: () => void;
  /** Grava a O.S.; resolve `true` quando o banco confirmou a gravação. */
  onChange: (os: WorkOrder) => Promise<boolean>;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const desktop = isDesktopMode();
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [viewer, setViewer] = useState<ViewerState>(null);
  const [messageOpen, setMessageOpen] = useState(false);
  const [messageKind, setMessageKind] = useState<MessageKind>('PREVISAO');
  const [messageDraft, setMessageDraft] = useState('');
  const messageDialogRef = useDialog<HTMLDivElement>(() => setMessageOpen(false), messageOpen);
  const attachments = os.attachments || [];
  const history = os.history || [];
  const images = attachments.filter((a) => a.type.startsWith('image/'));
  const documents = attachments.filter((a) => !a.type.startsWith('image/'));
  const fmt = (date: string) => new Date(date + 'T12:00:00').toLocaleDateString('pt-BR');
  const fmtDateTime = (value: string) =>
    new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const summary = orderSummary(os);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(summary);
      notifySuccess('Resumo copiado. Você pode colar no WhatsApp.');
    } catch {
      prompt('Copie o resumo:', summary);
    }
  };
  const canCharge =
    os.overdueDays > 0 &&
    !os.archived &&
    os.status !== 'ATENDIDA' &&
    os.status !== 'CONCLUIDA' &&
    os.status !== 'CANCELADA';
  const openMessage = (kind: MessageKind) => {
    setMessageKind(kind);
    setMessageDraft(buildOrderMessage(os, kind));
    setMessageOpen(true);
  };
  const registerMessage = () => {
    const previous = history.filter(
      (h) => h.kind === 'MENSAGEM' && h.messageKind === messageKind
    ).length;
    const event: AuditEvent = {
      id: crypto.randomUUID(),
      at: new Date().toISOString(),
      kind: 'MENSAGEM',
      label: `Mensagem copiada — ${MESSAGE_LABELS[messageKind]}`,
      detail: messageKind === 'ATRASO' ? `Cobrança nº ${previous + 1}` : undefined,
      actor,
      messageKind,
    };
    onChange({ ...os, history: [event, ...history] });
  };
  const copyMessage = async () => {
    try {
      await navigator.clipboard.writeText(messageDraft);
      registerMessage();
      notifySuccess('Mensagem copiada. Você pode colar no WhatsApp.');
      setMessageOpen(false);
    } catch {
      prompt('Copie a mensagem:', messageDraft);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!desktop) return;
      const next: Record<string, string> = {};
      for (const a of attachments) {
        if (a.dataUrl) {
          next[a.id] = a.dataUrl;
          continue;
        }
        if (a.storedPath && a.type.startsWith('image/')) {
          const data = await readDesktopAttachment(a.storedPath, a.type);
          if (data) next[a.id] = data;
        }
      }
      if (!cancelled) setPreviews(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [desktop, os.attachments]);
  useEffect(() => {
    if (!viewer) return;
    const onKey = (e: KeyboardEvent) => {
      if (viewer.imageIndex === undefined) return;
      if (e.key === 'ArrowLeft') void navigateImage(-1);
      if (e.key === 'ArrowRight') void navigateImage(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const resolveUrl = async (a: Attachment) => {
    if (a.dataUrl) return a.dataUrl;
    if (desktop && a.storedPath) return await readDesktopAttachment(a.storedPath, a.type);
    return null;
  };
  const createAttachment = async (file: File): Promise<Attachment | null> => {
    if (!ALLOWED_MIME.has(file.type)) {
      notifyError(`${file.name}: tipo de arquivo não permitido.`);
      return null;
    }
    const max = desktop ? DESKTOP_MAX_BYTES : WEB_MAX_BYTES;
    if (file.size > max) {
      notifyError(`${file.name}: limite de ${desktop ? '10 MB' : '900 KB'} por arquivo.`);
      return null;
    }
    const id = crypto.randomUUID();
    const category = file.type.startsWith('image/') ? 'DURANTE' : 'OUTRO';
    const createdAt = new Date().toISOString();
    if (desktop) {
      const dataBase64 = await fileToBase64(file);
      const saved = await saveDesktopAttachment(os.id, id, file.name, file.type, dataBase64);
      if (!saved.ok) {
        notifyError(`${file.name}: não foi possível salvar o arquivo.\n\nMotivo: ${saved.error}`);
        return null;
      }
      return {
        id,
        name: file.name,
        type: file.type,
        category,
        storedPath: saved.value,
        sizeBytes: file.size,
        createdAt,
      };
    }
    return {
      id,
      name: file.name,
      type: file.type,
      category,
      dataUrl: await fileToDataUrl(file),
      sizeBytes: file.size,
      createdAt,
    };
  };
  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    try {
      const created = await Promise.all(Array.from(files).map(createAttachment));
      const added = created.filter((x): x is Attachment => Boolean(x));
      if (!added.length) return;
      const next = [...attachments, ...added];
      onChange({ ...os, attachments: next, attachmentsCount: next.length });
    } catch {
      notifyError('Não foi possível processar um ou mais arquivos selecionados.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const openAttachment = async (a: Attachment) => {
    if (desktop && a.storedPath && !a.type.startsWith('image/') && a.type !== 'application/pdf') {
      const opened = await openDesktopAttachment(a.storedPath);
      if (!opened.ok)
        notifyError(
          `Não foi possível abrir este arquivo no programa padrão.\n\nMotivo: ${opened.error}`
        );
      return;
    }
    const url = await resolveUrl(a);
    if (!url) {
      notifyError('Não foi possível abrir este arquivo.');
      return;
    }
    const index = a.type.startsWith('image/') ? images.findIndex((x) => x.id === a.id) : -1;
    setViewer({ attachment: a, url, imageIndex: index >= 0 ? index : undefined });
  };
  const navigateImage = async (step: number) => {
    if (viewer?.imageIndex === undefined || !images.length) return;
    const nextIndex = (viewer.imageIndex + step + images.length) % images.length;
    const a = images[nextIndex];
    const url = await resolveUrl(a);
    if (!url) return;
    setViewer({ attachment: a, url, imageIndex: nextIndex });
  };
  const delAttachment = async (a: Attachment) => {
    if (
      !confirm(
        `Excluir o arquivo \"${a.name}\" desta O.S.? Esta ação removerá o arquivo armazenado.`
      )
    )
      return;
    // Primeiro grava a O.S. sem o anexo; só depois apaga o arquivo. Se a gravação falhar,
    // a O.S. continua apontando para um arquivo que ainda existe.
    const next = attachments.filter((x) => x.id !== a.id);
    if (!(await onChange({ ...os, attachments: next, attachmentsCount: next.length }))) return;
    if (viewer?.attachment.id === a.id) setViewer(null);
    if (desktop && a.storedPath) {
      const removed = await deleteDesktopAttachment(a.storedPath);
      if (!removed.ok)
        notifyError(
          `O anexo foi retirado da O.S., mas o arquivo não pôde ser apagado do disco.\n\nMotivo: ${removed.error}`
        );
    }
  };
  const archive = () => onChange({ ...os, archived: !os.archived });
  const remove = () => {
    if (confirm(`Excluir definitivamente a O.S. ${os.number}?`)) onDelete();
  };
  const materialPdfs = attachments.filter((a) => a.category === 'MATERIAL');
  return (
    <>
      <OrderPrintSheet os={os} />
      <header className="topbar">
        <div className="title-row">
          <button className="icon-btn" onClick={onBack} aria-label="Voltar">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div>
            <h1>O.S. {os.number}</h1>
            <p>
              {[os.secretaria, os.unidade, os.local]
                .filter((part, i, all) => part && all.indexOf(part) === i)
                .join(' • ')}
            </p>
          </div>
        </div>
        <div className="actions">
          <button onClick={onEdit}>
            <Pencil size={16} />
            Editar
          </button>
          <button onClick={archive}>
            <Archive size={16} />
            {os.archived ? 'Restaurar' : 'Arquivar'}
          </button>
          <button onClick={() => window.print()}>
            <Printer size={16} />
            Imprimir
          </button>
          <button onClick={share}>
            <Share2 size={16} />
            Gerar resumo
          </button>
          <button onClick={() => openMessage(canCharge ? 'ATRASO' : 'PREVISAO')}>
            <MessageSquareText size={16} />
            Mensagens
          </button>
          {canDelete && (
            <button className="danger" onClick={remove}>
              <Trash2 size={16} />
              Excluir
            </button>
          )}
        </div>
      </header>
      <section className="detail-hero">
        <div>
          <span className={`status s-${os.status.toLowerCase()}`}>{statusLabel(os.status)}</span>
          <h2>{os.serviceType}</h2>
          <p>{os.description}</p>
        </div>
        <div className="progress-box">
          <div>
            <span>Progresso</span>
            <strong>{os.progress}%</strong>
          </div>
          <div className="progress-track">
            <i style={{ width: `${os.progress}%` }} />
          </div>
          <small>
            {os.overdueDays > 0
              ? `Atrasada há ${os.overdueDays} dias`
              : os.attended || os.status === 'ATENDIDA'
                ? 'Atendida — contagem de atraso encerrada'
                : 'Dentro do prazo'}
          </small>
        </div>
      </section>
      <section className="detail-grid">
        <article>
          <span>Data de abertura</span>
          <strong>{fmt(os.openedAt)}</strong>
        </article>
        <article>
          <span>Prazo</span>
          <strong>{fmt(os.deadline)}</strong>
        </article>
        <article>
          <span>Tempo previsto</span>
          <strong>{estimateLabel(os)}</strong>
        </article>
        <article>
          <span>Equipe</span>
          <strong>{os.team}</strong>
          <small>{os.workforceOrigin}</small>
        </article>
      </section>
      <section className="content-grid">
        <article className="panel">
          <div className="panel-title">
            <h3>Informações da O.S.</h3>
            <button onClick={onEdit}>
              <Pencil size={15} />
              Editar
            </button>
          </div>
          <dl>
            <dt>Secretaria</dt>
            <dd>{os.secretaria}</dd>
            <dt>Unidade</dt>
            <dd>{os.unidade}</dd>
            <dt>Local</dt>
            <dd>{os.local || '—'}</dd>
            <dt>Ofício</dt>
            <dd>{os.officeDocument || 'Sem ofício vinculado'}</dd>
            <dt>Prioridade</dt>
            <dd>{priorityLabel(os.priority)}</dd>
            <dt>Atendida</dt>
            <dd>{os.attended ? 'Sim' : 'Não'}</dd>
            <dt>Observações</dt>
            <dd>{os.observations || '—'}</dd>
          </dl>
        </article>
        <article className="panel">
          <div className="panel-title">
            <h3>Materiais</h3>
            <button onClick={onEdit}>
              <Plus size={15} />
              Editar
            </button>
          </div>
          <p>{os.materialsSummary || 'Nenhum material informado.'}</p>
          {materialPdfs.map((a) => (
            <div className="mini-row" key={a.id}>
              <FileText size={17} />
              <div>
                <b>{a.name}</b>
                <span>Lista de materiais em PDF</span>
              </div>
              <button onClick={() => openAttachment(a)}>
                <ExternalLink size={14} />
                Abrir
              </button>
              <button onClick={() => delAttachment(a)}>
                <Trash2 size={14} />
                Excluir
              </button>
            </div>
          ))}
        </article>
        <article className="panel wide os-attachments">
          <div className="panel-title">
            <div>
              <h3>Fotos e documentos</h3>
            </div>
            <button onClick={() => fileRef.current?.click()}>
              <Plus size={15} />
              Anexar
            </button>
            <input
              ref={fileRef}
              type="file"
              multiple
              hidden
              accept="image/jpeg,image/png,image/webp,image/gif,.pdf,.doc,.docx"
              onChange={(e) => addFiles(e.target.files)}
            />
          </div>
          {attachments.length === 0 ? (
            <div className="attachment-empty">
              <Camera />
              <strong>Nenhum anexo</strong>
              <span>Adicione fotos, ofícios, PDFs, prints ou comprovantes.</span>
            </div>
          ) : (
            <>
              {images.length > 0 && (
                <section className="attachment-group">
                  <div className="attachment-group-title">
                    <h4>Galeria de fotos</h4>
                    <span>
                      {images.length} {images.length === 1 ? 'imagem' : 'imagens'}
                    </span>
                  </div>
                  <div className="photo-grid">
                    {images.map((a) => (
                      <article className="photo-card" key={a.id}>
                        <button
                          className="photo-thumb"
                          type="button"
                          onClick={() => openAttachment(a)}
                        >
                          <img
                            src={a.dataUrl || previews[a.id]}
                            alt={a.name}
                            width={160}
                            height={120}
                            loading="lazy"
                          />
                          <span>Visualizar</span>
                        </button>
                        <div className="photo-meta">
                          <strong title={a.name}>{a.name}</strong>
                          <small>
                            {a.category} • {fileSize(a)}
                          </small>
                          <div>
                            <button type="button" onClick={() => openAttachment(a)}>
                              <ExternalLink size={14} />
                              Abrir
                            </button>
                            <button type="button" onClick={() => delAttachment(a)}>
                              <Trash2 size={14} />
                              Excluir
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
              {documents.length > 0 && (
                <section className="attachment-group">
                  <div className="attachment-group-title">
                    <h4>Documentos e arquivos</h4>
                    <span>
                      {documents.length} {documents.length === 1 ? 'arquivo' : 'arquivos'}
                    </span>
                  </div>
                  <div className="document-grid">
                    {documents.map((a) => (
                      <article className="document-card" key={a.id}>
                        <div className="document-icon">
                          <FileText size={24} />
                          <span>{fileKind(a)}</span>
                        </div>
                        <div className="document-meta">
                          <strong title={a.name}>{a.name}</strong>
                          <small>
                            {a.category} • {fileSize(a)}
                          </small>
                          <small>{fmt(a.createdAt.slice(0, 10))}</small>
                        </div>
                        <div className="document-actions">
                          <button type="button" onClick={() => openAttachment(a)}>
                            <ExternalLink size={14} />
                            Abrir
                          </button>
                          <button type="button" onClick={() => delAttachment(a)}>
                            <Trash2 size={14} />
                            Excluir
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
          <p className="hint">
            {desktop
              ? 'PDFs e imagens abrem no sistema; Word e outros documentos abrem no programa padrão do Windows.'
              : 'Na versão web, anexos pequenos permanecem no armazenamento local para compatibilidade.'}
          </p>
        </article>
        <article className="panel">
          <div className="panel-title">
            <h3>Andamento</h3>
            <button onClick={onEdit}>
              <Plus size={15} />
              Atualizar
            </button>
          </div>
          <div className="timeline">
            <div>
              <Clock3 />
              <p>
                <b>Status atual</b>
                <br />
                {statusLabel(os.status)} — {os.progress}% concluído.
              </p>
            </div>
            <div>
              <MessageSquareText />
              <p>
                <b>Observação</b>
                <br />
                {os.observations || 'Nenhuma observação registrada.'}
              </p>
            </div>
          </div>
        </article>
        <article className="panel">
          <div className="panel-title">
            <h3>Mão de obra</h3>
            <button onClick={onEdit}>
              <Plus size={15} />
              Editar
            </button>
          </div>
          <div className="mini-row">
            <Users size={18} />
            <div>
              <b>{os.team}</b>
              <span>
                Previsto: {estimateLabel(os)} • {os.workforceOrigin}
              </span>
            </div>
          </div>
        </article>
        <article className="panel wide">
          <div className="panel-title">
            <div>
              <h3>Histórico da O.S.</h3>
              <p className="hint">Alterações, anexos, mensagens e movimentações importantes.</p>
            </div>
            <span>{history.length} registro(s)</span>
          </div>
          {history.length === 0 ? (
            <p className="hint">
              Os novos eventos desta O.S. passarão a ser registrados a partir desta versão.
            </p>
          ) : (
            <div className="timeline">
              {history.slice(0, 80).map((item) => (
                <div key={item.id}>
                  <Clock3 />
                  <p>
                    <b>{item.label}</b>
                    <br />
                    <span>
                      {fmtDateTime(item.at)}
                      {item.actor ? ` • ${item.actor}` : ''}
                    </span>
                    {item.detail && (
                      <>
                        <br />
                        {item.detail}
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>
      {viewer && (
        <AttachmentViewer
          viewer={viewer}
          imageCount={images.length}
          onClose={() => setViewer(null)}
          onNavigate={(step) => void navigateImage(step)}
        />
      )}
      {messageOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="message-dialog-title"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            background: 'rgba(7,28,18,.55)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
          }}
          onClick={() => setMessageOpen(false)}
        >
          <div
            ref={messageDialogRef}
            tabIndex={-1}
            style={{
              width: 'min(760px,96vw)',
              maxHeight: '90vh',
              overflow: 'auto',
              background: '#fff',
              borderRadius: 16,
              padding: 22,
              boxShadow: '0 24px 70px rgba(0,0,0,.25)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <div>
                <h3 id="message-dialog-title" style={{ margin: '0 0 4px' }}>
                  Mensagens da O.S.
                </h3>
                <p className="hint" style={{ margin: 0 }}>
                  Escolha um modelo, revise o texto e copie para o WhatsApp.
                </p>
              </div>
              <button
                className="icon-btn"
                type="button"
                aria-label="Fechar"
                onClick={() => setMessageOpen(false)}
              >
                <X size={20} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {canCharge && (
                <button
                  type="button"
                  className={messageKind === 'ATRASO' ? 'primary' : ''}
                  onClick={() => openMessage('ATRASO')}
                >
                  Cobrar atraso
                </button>
              )}
              <button
                type="button"
                className={messageKind === 'PREVISAO' ? 'primary' : ''}
                onClick={() => openMessage('PREVISAO')}
              >
                Pedir previsão
              </button>
              <button
                type="button"
                className={messageKind === 'ANDAMENTO' ? 'primary' : ''}
                onClick={() => openMessage('ANDAMENTO')}
              >
                Atualização
              </button>
              <button
                type="button"
                className={messageKind === 'MATERIAL' ? 'primary' : ''}
                onClick={() => openMessage('MATERIAL')}
              >
                Material pendente
              </button>
              <button
                type="button"
                className={messageKind === 'FOTOS' ? 'primary' : ''}
                onClick={() => openMessage('FOTOS')}
              >
                Solicitar fotos
              </button>
              <button
                type="button"
                className={messageKind === 'CONCLUSAO' ? 'primary' : ''}
                onClick={() => openMessage('CONCLUSAO')}
              >
                Confirmar conclusão
              </button>
            </div>
            <textarea
              aria-label="Texto da mensagem"
              value={messageDraft}
              onChange={(e) => setMessageDraft(e.target.value)}
              style={{
                width: '100%',
                minHeight: 310,
                resize: 'vertical',
                border: '1px solid #cfdcd3',
                borderRadius: 10,
                padding: 14,
                font: 'inherit',
                lineHeight: 1.5,
                boxSizing: 'border-box',
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 14 }}>
              <button type="button" onClick={() => setMessageOpen(false)}>
                Cancelar
              </button>
              <button type="button" className="primary" onClick={copyMessage}>
                <MessageSquareText size={16} />
                Copiar para WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
