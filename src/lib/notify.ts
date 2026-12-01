// Avisos na tela (toasts) no lugar de `alert()`: não travam a tela e são anunciados por
// leitores de tela. Qualquer parte do sistema chama `notify(...)`; o `<Toaster />` mostra.

export type NotifyTone = 'info' | 'success' | 'error';
export interface Notice {
  id: number;
  message: string;
  tone: NotifyTone;
}

type Listener = (notices: Notice[]) => void;
let notices: Notice[] = [];
let nextId = 1;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((listener) => listener(notices));
}

/** Avisos de sucesso/informação somem sozinhos; erros ficam até a pessoa fechar. */
const AUTO_CLOSE_MS = 6000;

export function notify(message: string, tone: NotifyTone = 'info') {
  const notice = { id: nextId++, message, tone };
  notices = [...notices.slice(-4), notice];
  emit();
  if (tone !== 'error') setTimeout(() => dismiss(notice.id), AUTO_CLOSE_MS);
}

export const notifyError = (message: string) => notify(message, 'error');
export const notifySuccess = (message: string) => notify(message, 'success');

export function dismiss(id: number) {
  notices = notices.filter((n) => n.id !== id);
  emit();
}

export function subscribe(listener: Listener) {
  listeners.add(listener);
  listener(notices);
  return () => {
    listeners.delete(listener);
  };
}
