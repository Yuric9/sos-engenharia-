# S.O.S Desktop — Lógica Funcional Consolidada

## Centro do sistema

A Dashboard é a visão operacional. Exibe cards/gráficos simples no topo e uma tabela compacta com O.S., data, Secretaria/Unidade, serviço, equipe, prazo/tempo e situação. Clicar em uma linha abre a ficha completa da O.S.

## Ficha completa da O.S.

Cada O.S. funciona como um prontuário: Resumo, Andamentos, Fotos e Arquivos, Materiais, Mão de Obra, Histórico e Encerramento. Permite editar todos os dados, adicionar/remover anexos, arquivar/restaurar e excluir conforme permissão.

## Dados principais

Número automático sequencial infinito; data de abertura; solicitante/setor/contato; origem (ofício, memorando, verbal, telefone, e-mail, outro); Secretaria > Unidade > Local em cascata; tipo e descrição do serviço; prioridade; prazo; tempo estimado em horas/diárias; equipe executora; origem da mão de obra; materiais; observações; status; progresso; atendimento e encerramento.

## Status

ABERTA; EM_ANDAMENTO; PARALISADA; AGUARDANDO_MATERIAL; ATENDIDA; CONCLUIDA; CANCELADA. Paralisação exige motivo (campo `pauseReason`, registrado no histórico). Conclusão/cancelamento só podem ser reabertos por Admin. As duas regras são conferidas na tela (`src/lib/orderRules.ts`) e no backend (`check_order_write` em `src-tauri/src/session.rs`).

## Progresso e resumo

Progresso de 0–100%, sugerido pelo status e editável. Botão Gerar Resumo produz versão interna, compartilhável e relatório PDF com início, andamento e conclusão. Pode abrir WhatsApp com texto preparado; integração API pode ser adicionada depois.

## Anexos

Fotos Antes/Durante/Final, prints, ofícios, notas fiscais, comprovantes, orçamentos, laudos e outros. Múltiplos anexos por O.S.; registrar usuário/data/hora; exclusão controlada e auditada.

## CRUD e arquivamento

Cadastros: criar, visualizar, editar, inativar, restaurar e excluir quando não houver vínculos. O.S.: editar, arquivar, restaurar e excluir por permissão. Exclusão definitiva deve ser confirmada e auditada.

## Equipes

Saúde, Educação, Administrativo, Equipe Própria e quaisquer outras cadastradas. Registrar origem da mão de obra: própria, equipe da Secretaria, terceirizada ou outra. Dashboard e relatórios filtram por equipe.

## Dashboard e relatórios

Cards de abertas, em andamento, paralisadas, aguardando material, atendidas, concluídas, atrasadas, canceladas e arquivadas. Gráficos mensais, por Secretaria, Unidade, Equipe, Serviço e status. Cards/gráficos funcionam como filtros da lista.

## Segurança

ADMIN e OPERADOR. Hash de senha, bloqueio após 5 tentativas, log de acesso e auditoria. Histórico registra mudanças relevantes e valores antes/depois.

## Backup e portabilidade

Tauri + React/Vite + Rust + SQLite. Modo instalado usa pasta local do Windows. Modo portátil é ativado com `portable.flag` ao lado do executável e mantém `sos-data/data`, `anexos`, `backups`, `logs`. Backup diário + manual/restauração. Não executar banco diretamente em pasta sincronizada durante uso simultâneo.

## Importação histórica

A planilha Excel antiga será importada como base legada preservando número, data, local, serviço, atendimento, horas/diárias, observação, material e entrega. Duplicidades e datas suspeitas são sinalizadas, não apagadas automaticamente.

## Regras que não devem mudar sem justificativa

1. O número da O.S. é manual.
2. Possível duplicidade de número/ano/origem gera aviso, mas não bloqueia o salvamento.
3. A identificação de O.S. importada considera número + ano + origem (Executivo, Saúde, Educação ou outra), pois o mesmo número pode existir em bases diferentes.
4. O Dashboard considera apenas o ano atual e não inclui itens arquivados.
5. Registros de anos anteriores são arquivados automaticamente.
6. Campos obrigatórios da O.S.: Número, Data, Secretaria, Tipo de serviço, Equipe, Prazo, Prioridade e Tempo previsto. Unidade/Órgão, Local, Descrição, Ofício, Materiais e Observações são opcionais.
7. Ao carregar o PDF de uma O.S., o sistema tenta preencher número, data oficial e demais dados detectáveis; o PDF original fica anexado.
8. PDF de materiais é apenas arquivado, sem interpretação dos itens.
9. ADMIN tem acesso administrativo completo; no máximo 2 perfis ADMIN.
10. OPERADOR não vê menus administrativos. Operador da Saúde vê só O.S. da Saúde; Educação, só Educação; Executivo, só Executivo. O Gabinete do Prefeito tem visão geral, sem funções administrativas. No desktop o filtro é aplicado no Rust: o operador não recebe O.S. nem anexos de outras áreas.
11. Obras são um módulo separado e não entram nas métricas do Dashboard de O.S.
12. Todos podem consultar Obras; somente ADMIN cadastra ou edita.
13. Medições de Obras são registro técnico, sem controle de pagamento.
14. O modo portátil funciona com o executável + `portable.flag`, com dados em `sos-data/` ao lado do executável.
15. O build de produção no Windows abre sem janela de console.
16. Anexos no desktop são gravados como arquivos em `sos-data/anexos`, não como base64 no SQLite.
