import { afterEach, describe, expect, it, vi } from 'vitest';
import { dismiss, Notice, notify, notifyError, subscribe } from '../src/lib/notify';

describe('notify', () => {
  afterEach(() => vi.useRealTimers());

  it('erros ficam até serem fechados; avisos somem sozinhos', () => {
    vi.useFakeTimers();
    let current: Notice[] = [];
    const stop = subscribe((n) => (current = n));
    notifyError('Falhou');
    notify('Salvo', 'success');
    expect(current.map((n) => n.message)).toEqual(['Falhou', 'Salvo']);
    vi.advanceTimersByTime(7000);
    expect(current.map((n) => n.message)).toEqual(['Falhou']);
    dismiss(current[0].id);
    expect(current).toEqual([]);
    stop();
  });
});
