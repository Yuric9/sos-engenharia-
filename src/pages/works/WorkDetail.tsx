import { useRef, useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  FileText,
  HardHat,
  Image as ImageIcon,
  Paperclip,
  Plus,
  Ruler,
  Trash2,
  WalletCards,
} from 'lucide-react';
import {
  deleteDesktopAttachment,
  isDesktopMode,
  openDesktopAttachment,
  readDesktopAttachment,
  saveDesktopAttachment,
} from '../../lib/nativeDb';
import {
  DocumentKind,
  WorkDocument,
  WorkRecord,
  STATUS_LABELS,
  AREA_LABELS,
  DOC_LABELS,
  money,
  brDate,
  fileToDataUrl,
  humanSize,
} from './model';
import MeasurementForm from './MeasurementForm';
import UpdateForm from './UpdateForm';
import { notifyError } from '../../lib/notify';

export default function WorkDetail({
  work,
  isAdmin,
  onBack,
  onEdit,
  newMeasurement,
  setNewMeasurement,
  onSave,
}: {
  work: WorkRecord;
  isAdmin: boolean;
  onBack: () => void;
  onEdit: () => void;
  newMeasurement: boolean;
  setNewMeasurement: (v: boolean) => void;
  /** Grava a obra; resolve `true` quando o banco confirmou a gravação. */
  onSave: (w: WorkRecord) => Promise<boolean>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [docKind, setDocKind] = useState<DocumentKind>('OUTRO');
  const [addingUpdate, setAddingUpdate] = useState(false);
  const addDocument = async (file: File | null) => {
    if (!file) return;
    const max = isDesktopMode() ? 10 * 1024 * 1024 : 2 * 1024 * 1024;
    if (file.size > max) {
      notifyError(`Arquivo acima do limite de ${isDesktopMode() ? '10 MB' : '2 MB'}.`);
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      const id = crypto.randomUUID();
      let storedPath: string | undefined;
      if (isDesktopMode()) {
        const base64 = dataUrl.split(',')[1] || '';
        const saved = await saveDesktopAttachment(
          work.id,
          id,
          file.name,
          file.type || 'application/octet-stream',
          base64
        );
        if (!saved.ok) {
          notifyError(`Não foi possível salvar o arquivo.\n\nMotivo: ${saved.error}`);
          return;
        }
        storedPath = saved.value;
      }
      const doc: WorkDocument = {
        id,
        name: file.name,
        type: file.type || 'application/octet-stream',
        kind: docKind,
        createdAt: new Date().toISOString(),
        sizeBytes: file.size,
        storedPath,
        dataUrl: isDesktopMode() ? undefined : dataUrl,
      };
      onSave({ ...work, documents: [...work.documents, doc], updatedAt: new Date().toISOString() });
    } catch {
      notifyError('Não foi possível anexar o arquivo.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const openDocument = async (doc: WorkDocument) => {
    if (isDesktopMode() && doc.storedPath) {
      const opened = await openDesktopAttachment(doc.storedPath);
      if (!opened.ok)
        notifyError(
          `Não foi possível abrir o arquivo no programa padrão.\n\nMotivo: ${opened.error}`
        );
      return;
    }
    let src = doc.dataUrl || '';
    if (!src && doc.storedPath) src = (await readDesktopAttachment(doc.storedPath, doc.type)) || '';
    if (!src) {
      notifyError('Arquivo não encontrado.');
      return;
    }
    const win = window.open(src, '_blank');
    if (!win) notifyError('Não foi possível abrir o arquivo nesta versão.');
  };
  const removeDocument = async (doc: WorkDocument) => {
    if (!isAdmin) return;
    if (!confirm(`Excluir o arquivo "${doc.name}" desta obra?`)) return;
    // Primeiro grava a obra sem o arquivo; só depois apaga o arquivo do disco.
    const saved = await onSave({
      ...work,
      documents: work.documents.filter((x) => x.id !== doc.id),
      updatedAt: new Date().toISOString(),
    });
    if (!saved || !doc.storedPath) return;
    const removed = await deleteDesktopAttachment(doc.storedPath);
    if (!removed.ok)
      notifyError(
        `O arquivo foi retirado da obra, mas não pôde ser apagado do disco.\n\nMotivo: ${removed.error}`
      );
  };
  const removeMeasurement = (id: number) => {
    if (!isAdmin) return;
    const m = work.measurements.find((x) => x.id === id);
    if (!m || !confirm(`Excluir a medição nº ${m.number}?`)) return;
    onSave({
      ...work,
      measurements: work.measurements.filter((x) => x.id !== id),
      updatedAt: new Date().toISOString(),
    });
  };
  return (
    <>
      <header className="topbar">
        <div className="title-row">
          <button className="icon-btn" onClick={onBack} aria-label="Voltar">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div>
            <h1>{work.name}</h1>
            <p>
              {AREA_LABELS[work.area]} • {work.company || 'Empresa não informada'}
            </p>
          </div>
        </div>
        {isAdmin && (
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={onEdit}>Editar obra</button>
            <button className="primary" onClick={() => setNewMeasurement(true)}>
              <Plus size={18} />
              Nova medição
            </button>
          </div>
        )}
      </header>
      <section className="cards">
        <article className="metric">
          <div>
            <span>Status</span>
            <strong style={{ fontSize: 18 }}>{STATUS_LABELS[work.status]}</strong>
          </div>
          <HardHat size={22} />
        </article>
        <article className="metric">
          <div>
            <span>Avanço físico</span>
            <strong>{work.physicalProgress}%</strong>
          </div>
          <Ruler size={22} />
        </article>
        <article className="metric">
          <div>
            <span>Medições</span>
            <strong>{work.measurements.length}</strong>
          </div>
          <WalletCards size={22} />
        </article>
        <article className="metric">
          <div>
            <span>Documentos</span>
            <strong>{work.documents.length}</strong>
          </div>
          <FileText size={22} />
        </article>
      </section>
      <section className="detail-grid">
        <article className="panel">
          <h3>Dados da obra</h3>
          <p>
            <b>Área:</b> {AREA_LABELS[work.area]}
          </p>
          <p>
            <b>Endereço:</b> {work.address || '—'}
          </p>
          <p>
            <b>Empresa:</b> {work.company || '—'}
          </p>
          <p>
            <b>Responsável técnico:</b> {work.technicalResponsible || '—'}
          </p>
          <p>
            <b>Fiscal:</b> {work.inspector || '—'}
          </p>
          <p>
            <b>Objeto:</b> {work.object || '—'}
          </p>
        </article>
        <article className="panel">
          <h3>Prazos e execução</h3>
          <p>
            <b>Início:</b> {brDate(work.startDate)}
          </p>
          <p>
            <b>Previsão de término:</b> {brDate(work.expectedEndDate)}
          </p>
          <p>
            <b>Status:</b> {STATUS_LABELS[work.status]}
          </p>
          <p>
            <b>Execução física:</b> {work.physicalProgress}%
          </p>
        </article>
      </section>
      <section className="table-card">
        <div className="table-toolbar">
          <div>
            <h2>Medições</h2>
            <p>Registro técnico das medições da obra, sem controle de pagamento.</p>
          </div>
        </div>
        {work.measurements.length === 0 ? (
          <div style={{ padding: 24 }}>Nenhuma medição cadastrada.</div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Nº</th>
                  <th>Data</th>
                  <th>Período</th>
                  <th>Valor</th>
                  <th>Status</th>
                  <th>Observações</th>
                  {isAdmin && <th>Ações</th>}
                </tr>
              </thead>
              <tbody>
                {work.measurements.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <b>{m.number}</b>
                    </td>
                    <td>{brDate(m.date)}</td>
                    <td>{m.period || '—'}</td>
                    <td>{money.format(m.value)}</td>
                    <td>{m.status}</td>
                    <td>{m.notes || '—'}</td>
                    {isAdmin && (
                      <td>
                        <button
                          className="icon-btn"
                          title="Excluir medição"
                          aria-label={`Excluir medição ${m.number}`}
                          onClick={() => removeMeasurement(m.id)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {newMeasurement && isAdmin && (
        <MeasurementForm
          nextNumber={work.measurements.reduce((n, m) => Math.max(n, m.number), 0) + 1}
          onCancel={() => setNewMeasurement(false)}
          onSave={(m) => {
            onSave({
              ...work,
              measurements: [...work.measurements, m],
              updatedAt: new Date().toISOString(),
            });
            setNewMeasurement(false);
          }}
        />
      )}
      <section className="table-card" style={{ marginTop: 18 }}>
        <div className="table-toolbar">
          <div>
            <h2>Documentos, fotos e aditivos</h2>
            <p>Contrato, projetos, medições, fotos, aditivos e demais arquivos da obra.</p>
          </div>
          {isAdmin && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <select
                aria-label="Tipo do documento"
                value={docKind}
                onChange={(e) => setDocKind(e.target.value as DocumentKind)}
              >
                {Object.entries(DOC_LABELS).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
              <button className="primary" onClick={() => fileRef.current?.click()}>
                <Paperclip size={17} />
                Anexar arquivo
              </button>
              <input
                ref={fileRef}
                hidden
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                onChange={(e) => addDocument(e.target.files?.[0] || null)}
              />
            </div>
          )}
        </div>
        {work.documents.length === 0 ? (
          <div style={{ padding: 24 }}>Nenhum arquivo anexado.</div>
        ) : (
          <div className="cards" style={{ padding: 16 }}>
            {work.documents.map((doc) => (
              <article className="metric" key={doc.id} style={{ minWidth: 220 }}>
                <div style={{ minWidth: 0 }}>
                  <span>{DOC_LABELS[doc.kind]}</span>
                  <strong style={{ fontSize: 14, wordBreak: 'break-word' }}>{doc.name}</strong>
                  <small>{humanSize(doc.sizeBytes)}</small>
                  <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                    <button type="button" onClick={() => openDocument(doc)}>
                      <ExternalLink size={15} />
                      Abrir
                    </button>
                    {isAdmin && (
                      <button type="button" onClick={() => removeDocument(doc)}>
                        <Trash2 size={15} />
                        Excluir
                      </button>
                    )}
                  </div>
                </div>
                {doc.kind === 'FOTO' ? <ImageIcon size={22} /> : <FileText size={22} />}
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="table-card" style={{ marginTop: 18 }}>
        <div className="table-toolbar">
          <div>
            <h2>Andamentos da obra</h2>
            <p>Histórico cronológico das atualizações de execução e percentual físico.</p>
          </div>
          {isAdmin && (
            <button onClick={() => setAddingUpdate(true)}>
              <Plus size={17} />
              Novo andamento
            </button>
          )}
        </div>
        {work.updates.length === 0 ? (
          <div style={{ padding: 24 }}>Nenhum andamento registrado.</div>
        ) : (
          <div style={{ padding: 16 }}>
            {[...work.updates]
              .sort((a, b) => b.date.localeCompare(a.date))
              .map((u) => (
                <article className="panel" key={u.id} style={{ marginBottom: 10 }}>
                  <b>{brDate(u.date)}</b>
                  {typeof u.progress === 'number' && <span> • Avanço físico: {u.progress}%</span>}
                  <p style={{ marginBottom: 0 }}>{u.text}</p>
                </article>
              ))}
          </div>
        )}
        {addingUpdate && isAdmin && (
          <UpdateForm
            currentProgress={work.physicalProgress}
            onCancel={() => setAddingUpdate(false)}
            onSave={(u) => {
              onSave({
                ...work,
                physicalProgress:
                  typeof u.progress === 'number' ? u.progress : work.physicalProgress,
                updates: [...work.updates, u],
                updatedAt: new Date().toISOString(),
              });
              setAddingUpdate(false);
            }}
          />
        )}
      </section>
    </>
  );
}
