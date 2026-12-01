import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  CirclePause,
  Clock3,
  HardHat,
  Plus,
  Search,
  WalletCards,
} from 'lucide-react';
import {
  isDesktopMode,
  loadDesktopSnapshot,
  saveDesktopSnapshot,
  SNAPSHOT_WORKS,
} from '../lib/nativeDb';
import {
  WorkStatus,
  WorkRecord,
  STATUS_LABELS,
  AREA_LABELS,
  brDate,
  normalizeWork,
  loadLocal,
  saveLocal,
  blankWork,
  statusClass,
} from './works/model';
import WorkForm from './works/WorkForm';
import WorkDetail from './works/WorkDetail';
import { RowOpenButton } from '../components/ui';
import { notifyError } from '../lib/notify';

export default function Works({ isAdmin }: { isAdmin: boolean }) {
  const desktop = isDesktopMode();
  const [works, setWorks] = useState<WorkRecord[]>(() => loadLocal());
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<WorkRecord | null>(null);
  const [newMeasurement, setNewMeasurement] = useState(false);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'TODAS' | WorkStatus>('TODAS');

  useEffect(() => {
    if (!desktop) return;
    let cancelled = false;
    (async () => {
      const saved = await loadDesktopSnapshot<any[]>(SNAPSHOT_WORKS);
      if (cancelled) return;
      if (saved) {
        const fixed = saved.map(normalizeWork);
        setWorks(fixed);
        saveLocal(fixed);
        if (isAdmin) await saveDesktopSnapshot(SNAPSHOT_WORKS, fixed);
      } else if (works.length) await saveDesktopSnapshot(SNAPSHOT_WORKS, works);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const persist = async (next: WorkRecord[]) => {
    const saved = desktop ? await saveDesktopSnapshot(SNAPSHOT_WORKS, next) : null;
    if (saved && !saved.ok) {
      notifyError(`Não foi possível salvar as obras no banco.\n\nMotivo: ${saved.error}`);
      return false;
    }
    if (!saveLocal(next)) {
      notifyError('Não foi possível atualizar o armazenamento local de apoio.');
      return false;
    }
    setWorks(next);
    return true;
  };
  const metrics = useMemo(
    () =>
      [
        ['Obras cadastradas', works.length, Building2],
        ['Em andamento', works.filter((x) => x.status === 'EM_ANDAMENTO').length, HardHat],
        ['Paralisadas', works.filter((x) => x.status === 'PARALISADA').length, CirclePause],
        ['Atrasadas', works.filter((x) => x.status === 'ATRASADA').length, Clock3],
        ['Concluídas', works.filter((x) => x.status === 'CONCLUIDA').length, CheckCircle2],
        ['Medições', works.reduce((s, w) => s + w.measurements.length, 0), WalletCards],
      ] as const,
    [works]
  );
  const visible = useMemo(
    () =>
      works.filter(
        (w) =>
          `${w.name} ${w.address} ${w.company} ${AREA_LABELS[w.area]}`
            .toLowerCase()
            .includes(q.toLowerCase()) &&
          (filter === 'TODAS' || w.status === filter)
      ),
    [works, q, filter]
  );
  const current = works.find((x) => x.id === selected) || null;

  if (editing)
    return (
      <WorkForm
        initial={editing}
        onCancel={() => setEditing(null)}
        onSave={async (item) => {
          const exists = works.some((x) => x.id === item.id);
          const next = exists ? works.map((x) => (x.id === item.id ? item : x)) : [item, ...works];
          if (await persist(next)) {
            setEditing(null);
            setSelected(item.id);
          }
        }}
      />
    );
  if (current)
    return (
      <WorkDetail
        work={current}
        isAdmin={isAdmin}
        onBack={() => setSelected(null)}
        onEdit={() => setEditing({ ...current })}
        newMeasurement={newMeasurement}
        setNewMeasurement={setNewMeasurement}
        onSave={async (item) => {
          const saved = await persist(works.map((x) => (x.id === item.id ? item : x)));
          if (saved) setSelected(item.id);
          return saved;
        }}
      />
    );

  return (
    <>
      <header className="topbar">
        <div>
          <h1>Obras</h1>
          <p>Obras, contratos e execução física.</p>
        </div>
        {isAdmin && (
          <button className="primary" type="button" onClick={() => setEditing(blankWork())}>
            <Plus size={18} />
            Nova obra
          </button>
        )}
      </header>
      <section className="cards">
        {metrics.map(([label, value, Icon]) => (
          <article className="metric" key={label}>
            <div>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
            <Icon size={22} />
          </article>
        ))}
      </section>
      <section className="table-card">
        <div className="table-toolbar">
          <div>
            <h2>Obras cadastradas</h2>
            <p>Somente o Admin pode cadastrar ou alterar obras.</p>
          </div>
          <div className="search">
            <Search size={17} />
            <input
              aria-label="Buscar obras"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Obra, endereço, empresa…"
            />
          </div>
        </div>
        <div className="filters">
          {(
            [
              ['TODAS', 'Todas'],
              ['NAO_INICIADA', 'Não iniciadas'],
              ['EM_ANDAMENTO', 'Em andamento'],
              ['PARALISADA', 'Paralisadas'],
              ['ATRASADA', 'Atrasadas'],
              ['CONCLUIDA', 'Concluídas'],
            ] as const
          ).map(([v, l]) => (
            <button
              key={v}
              className={filter === v ? 'selected' : ''}
              aria-pressed={filter === v}
              onClick={() => setFilter(v)}
            >
              {l}
            </button>
          ))}
        </div>
        {visible.length === 0 ? (
          <div style={{ padding: 36, textAlign: 'center' }}>
            <HardHat size={34} style={{ marginBottom: 10, opacity: 0.45 }} />
            <h3 style={{ margin: '0 0 6px' }}>
              {works.length ? 'Nenhuma obra encontrada' : 'Nenhuma obra cadastrada'}
            </h3>
            <p style={{ margin: 0 }}>
              {works.length
                ? 'Altere a busca ou os filtros para localizar uma obra.'
                : 'Cadastre a primeira obra para iniciar o acompanhamento.'}
            </p>
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Obra</th>
                  <th>Área</th>
                  <th>Empresa</th>
                  <th>Prazo</th>
                  <th>Situação</th>
                  <th>Avanço</th>
                  <th>Medições</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((w) => (
                  <tr key={w.id} onClick={() => setSelected(w.id)}>
                    <td>
                      <RowOpenButton
                        label={`Abrir obra ${w.name}`}
                        onOpen={() => setSelected(w.id)}
                      >
                        <b>{w.name}</b>
                      </RowOpenButton>
                      <span className="sub">{w.address || 'Endereço não informado'}</span>
                    </td>
                    <td>{AREA_LABELS[w.area]}</td>
                    <td>{w.company || '—'}</td>
                    <td>{brDate(w.expectedEndDate)}</td>
                    <td>
                      <span className={`status ${statusClass(w.status)}`}>
                        {STATUS_LABELS[w.status]}
                      </span>
                    </td>
                    <td>
                      <b>{w.physicalProgress}%</b>
                      <span className="sub">execução física</span>
                    </td>
                    <td>{w.measurements.length}</td>
                    <td>
                      <ChevronRight size={18} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
