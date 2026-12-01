import { useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react';
import { dismiss, Notice, subscribe } from '../lib/notify';

const ICONS = { info: Info, success: CheckCircle2, error: CircleAlert };

/** Mostra os avisos de `notify()`. Fica no canto da tela, em todas as páginas. */
export default function Toaster() {
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => subscribe(setNotices), []);
  return (
    <div className="toaster" aria-live="polite" aria-relevant="additions">
      {notices.map((n) => {
        const Icon = ICONS[n.tone];
        return (
          <div
            key={n.id}
            className={`toast toast--${n.tone}`}
            role={n.tone === 'error' ? 'alert' : 'status'}
          >
            <Icon size={18} aria-hidden="true" />
            <p>{n.message}</p>
            <button type="button" aria-label="Fechar aviso" onClick={() => dismiss(n.id)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
