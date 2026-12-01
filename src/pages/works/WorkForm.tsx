import { FormEvent, useState } from 'react';
import { ArrowLeft, Save } from 'lucide-react';
import { WorkStatus, WorkArea, WorkRecord, STATUS_LABELS, normalizeWork } from './model';
import { notifyError } from '../../lib/notify';

export default function WorkForm({
  initial,
  onCancel,
  onSave,
}: {
  initial: WorkRecord;
  onCancel: () => void;
  onSave: (w: WorkRecord) => void;
}) {
  const [f, setF] = useState<WorkRecord>(normalizeWork(initial));
  const set = (k: keyof WorkRecord, v: any) => setF((x) => ({ ...x, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const missing: string[] = [];
    if (!f.name.trim()) missing.push('Nome da obra');
    if (!f.company.trim()) missing.push('Empresa contratada');
    if (!f.object.trim()) missing.push('Objeto/descrição');
    if (missing.length) {
      notifyError(`Ainda falta preencher: ${missing.join(', ')}.`);
      return;
    }
    onSave({ ...f, updatedAt: new Date().toISOString() });
  };
  return (
    <>
      <header className="topbar">
        <div className="title-row">
          <button className="icon-btn" onClick={onCancel} aria-label="Voltar">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div>
            <h1>{initial.name ? 'Editar obra' : 'Nova obra'}</h1>
            <p>Cadastro e acompanhamento da obra.</p>
          </div>
        </div>
      </header>
      <form className="works-form" onSubmit={submit}>
        <section className="panel">
          <div className="panel-title">
            <div>
              <h3>Identificação da obra</h3>
              <p className="hint">Informações principais e situação atual.</p>
            </div>
          </div>
          <div className="form-grid">
            <label>
              <span>Nome da obra</span>
              <input value={f.name} onChange={(e) => set('name', e.target.value)} />
            </label>
            <label>
              <span>Área</span>
              <select value={f.area} onChange={(e) => set('area', e.target.value as WorkArea)}>
                <option value="EXECUTIVO">Executivo</option>
                <option value="SAUDE">Saúde</option>
                <option value="EDUCACAO">Educação</option>
                <option value="OUTRA">Outra</option>
              </select>
            </label>
            <label>
              <span>Endereço</span>
              <input value={f.address} onChange={(e) => set('address', e.target.value)} />
            </label>
            <label>
              <span>Status</span>
              <select
                value={f.status}
                onChange={(e) => set('status', e.target.value as WorkStatus)}
              >
                {Object.entries(STATUS_LABELS).map(([v, l]) => (
                  <option value={v} key={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">
            <div>
              <h3>Empresa contratada</h3>
              <p className="hint">Identifique a empresa responsável pela execução da obra.</p>
            </div>
          </div>
          <div className="form-grid">
            <label>
              <span>Empresa contratada</span>
              <input
                value={f.company}
                onChange={(e) => set('company', e.target.value)}
                placeholder="Nome da empresa"
              />
            </label>
          </div>
        </section>
        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title">
            <div>
              <h3>Execução e fiscalização</h3>
              <p className="hint">Prazos, responsáveis e percentual de execução física.</p>
            </div>
          </div>
          <div className="form-grid">
            <label>
              <span>Data de início</span>
              <input
                type="date"
                value={f.startDate}
                onChange={(e) => set('startDate', e.target.value)}
              />
            </label>
            <label>
              <span>Previsão de término</span>
              <input
                type="date"
                value={f.expectedEndDate}
                onChange={(e) => set('expectedEndDate', e.target.value)}
              />
            </label>
            <label>
              <span>Avanço físico (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                value={f.physicalProgress}
                onChange={(e) =>
                  set('physicalProgress', Math.max(0, Math.min(100, Number(e.target.value))))
                }
              />
            </label>
            <label>
              <span>Responsável técnico</span>
              <input
                value={f.technicalResponsible}
                onChange={(e) => set('technicalResponsible', e.target.value)}
              />
            </label>
            <label>
              <span>Fiscal da obra</span>
              <input value={f.inspector} onChange={(e) => set('inspector', e.target.value)} />
            </label>
          </div>
          <label style={{ display: 'block', marginTop: 14 }}>
            <span>Objeto / descrição da obra</span>
            <textarea
              value={f.object}
              onChange={(e) => set('object', e.target.value)}
              style={{ minHeight: 110 }}
            />
          </label>
        </section>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button className="primary" type="submit">
            <Save size={18} />
            Salvar obra
          </button>
        </div>
      </form>
    </>
  );
}
