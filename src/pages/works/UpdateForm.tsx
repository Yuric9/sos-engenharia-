import { FormEvent, useState } from 'react';
import { Save } from 'lucide-react';
import { WorkUpdate, today } from './model';
import { notifyError } from '../../lib/notify';

export default function UpdateForm({
  currentProgress,
  onCancel,
  onSave,
}: {
  currentProgress: number;
  onCancel: () => void;
  onSave: (u: WorkUpdate) => void;
}) {
  const [date, setDate] = useState(today());
  const [text, setText] = useState('');
  const [progress, setProgress] = useState(currentProgress);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      notifyError('Informe a descrição do andamento.');
      return;
    }
    onSave({
      id: Date.now(),
      date,
      text: text.trim(),
      progress: Math.max(0, Math.min(100, progress)),
    });
  };
  return (
    <section className="panel" style={{ margin: 16 }}>
      <form onSubmit={submit} className="form-grid">
        <label>
          <span>Data</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label>
          <span>Avanço físico (%)</span>
          <input
            type="number"
            min="0"
            max="100"
            value={progress}
            onChange={(e) => setProgress(Number(e.target.value))}
          />
        </label>
        <label style={{ gridColumn: '1 / -1' }}>
          <span>Descrição do andamento</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            style={{ minHeight: 90 }}
          />
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button className="primary" type="submit">
            <Save size={17} />
            Salvar andamento
          </button>
        </div>
      </form>
    </section>
  );
}
