import { useState } from 'react';
import { Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { Catalogs, CatalogKind, CatalogItem } from '../lib/catalogs';
import { notifyError } from '../lib/notify';
const labels: Record<CatalogKind, string> = {
  secretarias: 'Secretarias / Órgãos',
  unidades: 'Unidades / Departamentos',
  equipes: 'Mão de obra / Empresas',
  tecnicos: 'Técnicos',
  materiais: 'Materiais',
};
export default function Cadastros({
  catalogs,
  onChange,
  isAdmin,
}: {
  catalogs: Catalogs;
  onChange: (c: Catalogs) => void;
  isAdmin: boolean;
}) {
  const [kind, setKind] = useState<CatalogKind>('secretarias');
  const items = catalogs[kind];
  const add = () => {
    if (kind === 'equipes' && !isAdmin)
      return notifyError('Somente Admin pode cadastrar nova empresa.');
    const name = prompt(
      kind === 'equipes' ? 'Nome da empresa / mão de obra' : `Nome - ${labels[kind]}`
    );
    if (!name) return;
    let parent = '';
    let detail = '';
    let address = '';
    if (kind === 'unidades') {
      parent = prompt('Secretaria / órgão vinculado') || '';
      address = prompt('Endereço da unidade / órgão') || '';
    }
    if (kind === 'equipes')
      detail = prompt('Descrição / responsabilidade (ex.: Manutenções da Saúde)') || '';
    if (['tecnicos', 'materiais'].includes(kind))
      detail =
        prompt(
          kind === 'materiais' ? 'Unidade de medida / detalhe' : 'Descrição / especialidade'
        ) || '';
    onChange({
      ...catalogs,
      [kind]: [...items, { id: Date.now(), name, active: true, parent, detail, address }],
    });
  };
  const edit = (it: CatalogItem) => {
    const name = prompt('Editar nome', it.name);
    if (!name) return;
    const detail = ['equipes', 'tecnicos', 'materiais'].includes(kind)
      ? (prompt(kind === 'equipes' ? 'Descrição / responsabilidade' : 'Detalhe', it.detail || '') ??
        it.detail)
      : it.detail;
    const parent =
      kind === 'unidades'
        ? (prompt('Secretaria / órgão vinculado', it.parent || '') ?? it.parent)
        : it.parent;
    const address =
      kind === 'unidades'
        ? (prompt('Endereço da unidade / órgão', it.address || '') ?? it.address)
        : it.address;
    onChange({
      ...catalogs,
      [kind]: items.map((x) => (x.id === it.id ? { ...x, name, detail, parent, address } : x)),
    });
  };
  const toggle = (it: CatalogItem) =>
    onChange({
      ...catalogs,
      [kind]: items.map((x) => (x.id === it.id ? { ...x, active: !x.active } : x)),
    });
  const remove = (it: CatalogItem) => {
    if (!isAdmin) return notifyError('Somente Admin pode excluir cadastros.');
    if (confirm(`Excluir definitivamente ${it.name}?`))
      onChange({ ...catalogs, [kind]: items.filter((x) => x.id !== it.id) });
  };
  return (
    <>
      <header className="topbar">
        <div>
          <h1>Cadastros</h1>
          <p>Listas usadas no cadastro das O.S.</p>
        </div>
        <button className="primary" onClick={add}>
          <Plus size={18} />
          {kind === 'equipes' ? 'Cadastrar nova empresa' : 'Novo cadastro'}
        </button>
      </header>
      <div className="filters">
        {(Object.keys(labels) as CatalogKind[]).map((k) => (
          <button
            key={k}
            className={kind === k ? 'selected' : ''}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            {labels[k]}
          </button>
        ))}
      </div>
      <section className="table-card">
        <div className="table-toolbar">
          <div>
            <h2>{labels[kind]}</h2>
            <p>
              {kind === 'equipes'
                ? 'Mão de obra própria e empresas terceirizadas com contrato ativo.'
                : 'Editar, inativar e excluir conforme permissão.'}
            </p>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Vínculo / detalhe</th>
              {kind === 'unidades' && <th>Endereço</th>}
              <th>Status</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td>
                  <b>{it.name}</b>
                </td>
                <td>{it.parent || it.detail || '—'}</td>
                {kind === 'unidades' && <td>{it.address || '—'}</td>}
                <td>{it.active ? 'Ativo' : 'Inativo'}</td>
                <td>
                  <div className="actions">
                    <button onClick={() => edit(it)}>
                      <Pencil size={14} />
                      Editar
                    </button>
                    <button onClick={() => toggle(it)}>
                      <Power size={14} />
                      {it.active ? 'Inativar' : 'Ativar'}
                    </button>
                    {isAdmin && (
                      <button className="danger" onClick={() => remove(it)}>
                        <Trash2 size={14} />
                        Excluir
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
