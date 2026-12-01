import { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, useEffect, useState } from 'react';
import { Search } from 'lucide-react';

export type StatusTone = 'danger' | 'warning' | 'success' | 'info' | 'neutral';

export function Button({
  variant = 'secondary',
  className = '',
  children,
  onClick,
  ...props
}: {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  className?: string;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      onClick={onClick}
      className={`ui-btn ui-btn--${variant} ${className}`.trim()}
      {...props}
    >
      {children}
    </button>
  );
}

export function SegmentedTabs<T extends string>({
  value,
  options,
  onChange,
  labels,
}: {
  value: T;
  options: readonly T[];
  onChange: (value: T) => void;
  labels: Record<T, string>;
}) {
  return (
    <div className="ui-tabs" role="tablist" aria-label="Contexto">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={value === option}
          className={`ui-tab ${value === option ? 'is-active' : ''}`}
          onClick={() => onChange(option)}
        >
          {labels[option]}
        </button>
      ))}
    </div>
  );
}

export function FilterPill({
  active = false,
  children,
  onClick,
  ...props
}: { active?: boolean; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`ui-filter-pill ${active ? 'is-active' : ''}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function StatusBadge({
  tone = 'neutral',
  children,
}: {
  tone?: StatusTone;
  children: ReactNode;
}) {
  return <span className={`ui-badge ui-badge--${tone}`}>{children}</span>;
}

export function SearchInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`ui-search ${className}`.trim()}>
      <Search size={17} aria-hidden="true" />
      {/* O rótulo só tem o ícone: sem aria-label o campo ficaria sem nome. */}
      <input aria-label={props['aria-label'] ?? props.placeholder} {...props} />
    </label>
  );
}

/**
 * Botão que abre o item de uma linha de tabela. A linha continua clicável com o mouse, mas
 * `<tr>` não recebe foco: sem este botão a O.S. não abriria pelo teclado (Tab + Enter).
 */
export function RowOpenButton({
  label,
  onOpen,
  children,
}: {
  label: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="row-open"
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
    >
      {children}
    </button>
  );
}

/** Quantas linhas as tabelas grandes mostram de cada vez. */
export const PAGE_SIZE = 50;

/**
 * Mostra só as primeiras linhas de uma lista grande e libera mais sob demanda. Volta ao começo
 * quando o resultado muda (novo filtro ou busca). A comparação usa tamanho e ids, e não a
 * referência do array, porque algumas telas recriam a lista a cada renderização.
 */
export function useShowMore<T extends { id: number }>(items: T[], pageSize = PAGE_SIZE) {
  const [limit, setLimit] = useState(pageSize);
  const resultKey = `${items.length}:${items[0]?.id ?? ''}:${items[items.length - 1]?.id ?? ''}`;
  useEffect(() => setLimit(pageSize), [resultKey, pageSize]);
  return {
    shown: items.slice(0, limit),
    total: items.length,
    hidden: Math.max(0, items.length - limit),
    showMore: () => setLimit((current) => current + pageSize),
  };
}

export function ShowMore({
  total,
  hidden,
  onShowMore,
}: {
  total: number;
  hidden: number;
  onShowMore: () => void;
}) {
  if (hidden <= 0) return null;
  return (
    <div className="show-more">
      <span>
        Mostrando {total - hidden} de {total}
      </span>
      <Button onClick={onShowMore}>Mostrar mais {Math.min(hidden, PAGE_SIZE)}</Button>
    </div>
  );
}
