import { FormEvent, useState } from 'react';
import { Save } from 'lucide-react';
import { MeasurementStatus, Measurement, today } from './model';
import { notifyError } from '../../lib/notify';

export default function MeasurementForm({
  nextNumber,
  onCancel,
  onSave,
}: {
  nextNumber: number;
  onCancel: () => void;
  onSave: (m: Measurement) => void;
}) {
  const [m, setM] = useState<Measurement>({
    id: Date.now(),
    number: nextNumber,
    date: today(),
    period: '',
    value: 0,
    status: 'RASCUNHO',
    notes: '',
  });
  const set = (k: keyof Measurement, v: any) => setM((x) => ({ ...x, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (m.number <= 0 || m.value <= 0) {
      notifyError('Informe número e valor válidos para a medição.');
      return;
    }
    onSave(m);
  };
  return (
    <section className="panel" style={{ marginTop: 18 }}>
      <div className="panel-title">
        <h3>Nova medição</h3>
        <button onClick={onCancel}>Cancelar</button>
      </div>
      <form onSubmit={submit} className="form-grid">
        <label>
          <span>Número</span>
          <input
            type="number"
            min="1"
            value={m.number}
            onChange={(e) => set('number', Number(e.target.value))}
          />
        </label>
        <label>
          <span>Data</span>
          <input type="date" value={m.date} onChange={(e) => set('date', e.target.value)} />
        </label>
        <label>
          <span>Período</span>
          <input
            value={m.period}
            onChange={(e) => set('period', e.target.value)}
            placeholder="Ex.: agosto/2026"
          />
        </label>
        <label>
          <span>Valor da medição</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={m.value}
            onChange={(e) => set('value', Number(e.target.value))}
          />
        </label>
        <label>
          <span>Status</span>
          <select
            value={m.status}
            onChange={(e) => set('status', e.target.value as MeasurementStatus)}
          >
            <option value="RASCUNHO">Rascunho</option>
            <option value="APROVADA">Aprovada</option>
            <option value="CANCELADA">Cancelada</option>
          </select>
        </label>
        <label style={{ gridColumn: '1 / -1' }}>
          <span>Observações</span>
          <textarea value={m.notes || ''} onChange={(e) => set('notes', e.target.value)} />
        </label>
        <div>
          <button className="primary" type="submit">
            <Save size={18} />
            Salvar medição
          </button>
        </div>
      </form>
    </section>
  );
}
