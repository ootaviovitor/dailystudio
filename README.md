# Daily Studio

Editor de Stories e Status em React/Vite. O acesso ao editor exige uma conta do Daily Studio com e-mail verificado. A biblioteca de projetos, os templates e os favoritos da conta são salvos no IndexedDB e sincronizados com o Neon. Cada projeto tem formato próprio (`story` 9:16, `feed-3-4`, `feed-4-5` e `square` 1:1), telas, revisão e rascunho independentes. O projeto aberto, a seção ativa e os arquivos usados como fundo são mantidos por navegador. Em outro navegador, é possível selecionar o arquivo novamente para recuperar o enquadramento.

[Versão original no AI Studio](https://ai.studio/apps/225d8ecc-1601-49fd-8ff9-7e53e9a5135e)

## Desenvolvimento local

Requer Node.js 22.12 ou mais recente e Bun para instalar as dependências.

1. No [painel do Neon](https://console.neon.tech), crie `daily-studio` em AWS São Paulo (`aws-sa-east-1`). Crie a branch `development` antes de cadastrar usuários e ative Better Auth nas duas branches.
2. Em cada branch, habilite **Sign-in with Email**, **Verify at Sign-up** com **Verification code** e **Revoke sessions on password reset**. Use o SMTP compartilhado para desenvolvimento e mantenha **Allow Localhost** habilitado nessa branch.
3. Copie `.env.example` para `.env.local`. Preencha `NEON_AUTH_BASE_URL` com a URL completa de Auth da branch `development`, incluindo o caminho. Para gerar `NEON_AUTH_COOKIE_SECRET`, execute `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"` e salve a saída no arquivo local. Para testar o envio pelo celular, crie um Blob store na Vercel e preencha `BLOB_READ_WRITE_TOKEN` com o token somente-leitura/escrita do store.
4. Execute `bun install --frozen-lockfile` e `npm run dev`. Abra [Daily Studio local](http://localhost:3000). Para usar a CLI da Vercel, execute `npx vercel dev --local --listen 3000` com a porta livre. Os dois comandos expõem `/api/auth/*` na mesma origem que o editor e usam o mesmo handler.

Para habilitar a sincronização, aplique as migrações SQL na branch de desenvolvimento, nesta ordem, usando a conexão direta do proprietário: [workspace](migrations/001_workspace.sql), [uploads](migrations/002_upload_sessions.sql) e [projetos](migrations/003_projects.sql). Configure `EDITOR_DATABASE_URL` com a conexão em pool de um usuário com acesso ao esquema `daily_studio`, permissões de leitura, inserção, atualização e exclusão nas tabelas e uso das sequências. Para testar a reabertura offline localmente, rode `npm run build` e `npm run preview` e abra o preview com uma sessão válida antes de desconectar.

A migração `003_projects.sql` é aditiva e idempotente: cria `daily_studio.projects`, copia o documento atual de `daily_studio.documents` para `project_id = 'legacy-main'` convertido para versão 3/`story` preservando a revisão e concede `SELECT, INSERT, UPDATE` ao papel `daily_studio_app` quando ele existe. Rodar a migração de novo não duplica nem ressuscita projetos excluídos (tombstones em `deleted_at`), e `daily_studio.documents`/`daily_studio.library` permanecem intactas. O teste de integração opcional da migração roda com `DAILY_STUDIO_MIGRATION_TEST_URL` apontando para uma branch de teste; sem essa variável ele é ignorado.

## Envio pelo celular

No editor, abra **Mídia e Fundo → Enviar do celular**. O editor cria uma sessão de 10 minutos e mostra um QR Code gerado no próprio navegador. A página `/enviar` lê o token apenas do fragmento da URL (`#...`), então ele não aparece em logs de servidor, e não exibe nenhum dado da conta.

O celular envia o arquivo direto para o Vercel Blob. O editor consulta a sessão a cada 1,5 segundo, baixa o arquivo para o mesmo fluxo de mídia do IndexedDB e apaga o blob. Cada sessão aceita até 10 arquivos, 100 MB por arquivo e 250 MB no total. Blobs pendentes são removidos quando a sessão é fechada, consumida ou expira; a limpeza também roda ao criar ou consultar sessões, sem cron.

Aplique também [a migração de uploads](migrations/002_upload_sessions.sql) na mesma branch. O banco guarda somente o hash SHA-256 do token.

Verificações do repositório com `npm run lint`, `npm run build` e `npm test`.

## Vercel

1. No projeto Vercel `dailystudio`, configure `NEON_AUTH_BASE_URL` e `NEON_AUTH_COOKIE_SECRET` como variáveis da função. Em **Preview**, use a URL da branch `development`. Em **Production**, use a URL da branch principal e gere outro segredo.
2. Cadastre a origem HTTPS exata do preview nos domínios confiáveis da branch `development`. Valide cadastro, código por e-mail, recuperação, recarregamento, troca de conta e saída nesse preview.
3. Na branch de produção, registre a origem `https://dailystudiobeta.vercel.app`, defina **Daily Studio** como nome e desative **Allow Localhost**. Configure o SMTP próprio no Neon e confira a chegada dos dois tipos de código. Valide o fluxo completo em HTTPS antes de liberar a URL pública.

Aplique as migrações do editor (`001_workspace.sql`, `002_upload_sessions.sql` e `003_projects.sql`) e configure `EDITOR_DATABASE_URL` como segredo em cada ambiente da Vercel. O Preview deve apontar para o banco de desenvolvimento e Production para o banco de produção. Aplique a `003_projects.sql` em produção em um passo separado, com autorização explícita e usando a conexão do proprietário. Mantenha a URL fora do código e de variáveis públicas.

## Biblioteca de projetos e sincronização

A biblioteca é aberta pelo botão **Projetos** na barra superior. Cada conta tem seus próprios projetos, com busca por nome, filtro por formato, lista de ativos/arquivados e ações de abrir, renomear, duplicar, converter para outro formato, arquivar, restaurar e excluir. Excluir grava um tombstone (`deleted_at`) em vez de apagar a linha; arquivar apenas marca o projeto como fora da operação e pode ser desfeito.

O workspace local usa a chave `[3, conta]` no IndexedDB e migra automaticamente o workspace antigo para o projeto `legacy-main` (`story`), preservando rascunho, conflito, favoritos, templates, seção lateral e referências de mídia. Projetos novos, edições, renomeações, duplicações, conversões, arquivamentos e exclusões funcionam offline e entram na fila de sincronização. A API `/api/editor` retorna os resumos de todos os projetos não excluídos e o documento completo apenas do projeto solicitado (`projectId`), aceita rascunhos e exclusões de vários projetos por requisição e responde por projeto (`saved`, `conflict` ou `deleted`). Conflitos ficam restritos ao projeto afetado. Se um projeto for excluído em outra sessão, a edição local não sincronizada fica disponível para recuperação como uma cópia com novo id. Mídias locais só são apagadas do IndexedDB depois da confirmação da exclusão e quando nenhum outro projeto, template, recuperação ou pendência referencia o mesmo `localMediaId`.

## Rollback e limite de compatibilidade

Voltar o código para uma versão anterior à biblioteca não apaga os projetos criados: a versão antiga continua lendo `daily_studio.documents` e mostra apenas o projeto legado como estava antes da migração, sem tocar em `daily_studio.projects`. Projetos novos e alterações feitas no modelo por projeto permanecem guardados na tabela nova e voltam a aparecer quando o código atual for restaurado. O endpoint novo ainda aceita o rascunho único enviado por um cliente antigo, mapeando-o para `legacy-main`; se o projeto migrado já tiver revisão maior, a escrita é tratada como conflito e nunca sobrescreve o valor mais novo.

Para o envio pelo celular, crie um **Blob store** no projeto da Vercel e conecte-o aos ambientes desejados. A integração adiciona `BLOB_READ_WRITE_TOKEN` como variável privada; não use prefixo `VITE_` nem exponha o token no cliente. Depois do deploy, abra o editor, gere um QR Code e confirme o envio de uma foto e de um vídeo em um celular real.

[Configuração de produção do Neon Auth](https://neon.com/docs/auth/production-checklist)

## Dados salvos antes do login

O Daily Studio oferece a importação quando encontra dados legados no mesmo endereço que a conta ainda não salvou. A confirmação vincula esses dados a uma única conta. O documento, os templates ou os favoritos já salvos pela conta têm prioridade. Se você usava o AI Studio ou outro endereço, abra esse endereço no mesmo navegador para acessar os dados gravados ali.
