# S.O.S — Sistema de Ordens de Manutenção

Sistema para gestão das Ordens de Serviço de manutenção predial e das obras do Departamento de
Engenharia.

Versão atual: **0.6.0**

## Tecnologias

- React 18 + TypeScript + Vite
- Desktop Windows com Tauri v2 (Rust) e SQLite
- Vitest para testes automatizados e Prettier para formatação

## Como rodar

```bash
npm ci               # instala as versões exatas do package-lock.json
npm run dev          # versão web em http://localhost:5173
npm run tauri dev    # versão desktop (exige Rust instalado)
```

Comandos de verificação (os mesmos executados no CI):

```bash
npm run format:check # formatação
npm test             # testes automatizados
npm run typecheck    # checagem de tipos
npm run audit        # auditoria estática de UI e segurança
npm run build        # build de produção
cargo fmt --check --manifest-path src-tauri/Cargo.toml  # formatação do Rust
cargo test --manifest-path src-tauri/Cargo.toml  # testes do backend Rust
```

## Armazenamento

- **Web:** dados no `localStorage` do navegador; anexos limitados a 900 KB.
- **Desktop:** banco SQLite. Cada O.S., usuário e cadastro é gravado em sua própria linha, com
  auditoria de criação, alteração, exclusão, importação e login (`audit_logs`). Anexos (até 10 MB)
  ficam como arquivos em `sos-data/anexos/`. Obras ainda ficam num único registro JSON. O Admin
  consulta a auditoria na tela **Auditoria**.

### Atualizar a versão

Basta substituir o `.exe` e manter a pasta `sos-data`. Ao abrir pela primeira vez a versão 0.6, o
sistema faz um backup completo (`sos-data/backups/sos-antes-tabelas-...`) e move usuários e
cadastros para as tabelas novas. A cópia antiga em JSON continua no banco; se a migração falhar, o
sistema segue usando essa cópia.

### Modo portátil

Com o arquivo `portable.flag` ao lado do executável, o sistema grava tudo junto do programa (por
exemplo, num HD externo):

- `sos-data/data/sos.db`
- `sos-data/anexos/`
- `sos-data/backups/`
- `sos-data/logs/`

Backup automático diário ao iniciar e backup manual na tela **Backup / Migração**.

## Segurança

- Não existe usuário padrão: no primeiro acesso o sistema pede a criação do administrador.
- Senhas com PBKDF2-SHA256 (210.000 iterações) e salt aleatório.
- Bloqueio de 15 minutos após 5 tentativas incorretas.
- O backup JSON não inclui usuários, hashes ou senhas.
- No desktop, o login e as permissões são verificados no Rust (`src-tauri/src/session.rs` e
  `database.rs`), mesmo que um comando seja chamado direto pelo DevTools:
  - só o Admin exclui O.S., importa, faz backup e altera usuários, cadastros e obras;
  - operadores **veem e gravam** só as O.S. da própria área (as O.S. só são carregadas depois do
    login, já filtradas);
  - anexos seguem a permissão da O.S. dona deles; arquivos sem O.S. (obras) só o Admin substitui
    ou exclui;
  - O.S. concluída ou cancelada só é reaberta pelo Admin, e paralisar exige o motivo.
- Hash e salt das senhas ficam só no banco: a tela nunca os recebe.
- Ao fechar o programa a sessão termina e é preciso entrar de novo.
- A janela do desktop tem Content Security Policy (`src-tauri/tauri.conf.json`).

## Importante

Mantenha backups regulares e não use o HD externo como única cópia dos dados oficiais. Nunca
remova o HD com o S.O.S aberto.

## Próximos passos

1. Migrar Obras para tabelas próprias.
2. Ampliar os testes (importação de planilha).

As regras de negócio estão documentadas em [`docs/LOGICA-SISTEMA.md`](docs/LOGICA-SISTEMA.md).
