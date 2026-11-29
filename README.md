# Daily Studio

Editor de Stories e Status em React/Vite. O acesso ao editor exige uma conta do Daily Studio com e-mail verificado. O documento atual, os templates e os favoritos da conta são salvos no IndexedDB e sincronizados com o Neon. A seção ativa e os arquivos usados como fundo são mantidos por navegador. Em outro navegador, é possível selecionar o arquivo novamente para recuperar o enquadramento.

[Versão original no AI Studio](https://ai.studio/apps/225d8ecc-1601-49fd-8ff9-7e53e9a5135e)

## Desenvolvimento local

Requer Node.js 22.12 ou mais recente e Bun para instalar as dependências.

1. No [painel do Neon](https://console.neon.tech), crie `daily-studio` em AWS São Paulo (`aws-sa-east-1`). Crie a branch `development` antes de cadastrar usuários e ative Better Auth nas duas branches.
2. Em cada branch, habilite **Sign-in with Email**, **Verify at Sign-up** com **Verification code** e **Revoke sessions on password reset**. Use o SMTP compartilhado para desenvolvimento e mantenha **Allow Localhost** habilitado nessa branch.
3. Copie `.env.example` para `.env.local`. Preencha `NEON_AUTH_BASE_URL` com a URL completa de Auth da branch `development`, incluindo o caminho. Para gerar `NEON_AUTH_COOKIE_SECRET`, execute `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"` e salve a saída no arquivo local.
4. Execute `bun install --frozen-lockfile` e `npm run dev`. Abra [Daily Studio local](http://localhost:3000). Para usar a CLI da Vercel, execute `npx vercel dev --local --listen 3000` com a porta livre. Os dois comandos expõem `/api/auth/*` na mesma origem que o editor e usam o mesmo handler.

Para habilitar a sincronização, aplique [a migração SQL](migrations/001_workspace.sql) na branch de desenvolvimento usando a conexão direta do proprietário. Configure `EDITOR_DATABASE_URL` com a conexão em pool de um usuário com acesso ao esquema `daily_studio`, permissões de leitura, inserção e atualização nas tabelas e uso das sequências. Para testar a reabertura offline localmente, rode `npm run build` e `npm run preview` e abra o preview com uma sessão válida antes de desconectar.

Verificações do repositório com `npm run lint`, `npm run build` e `npm test`.

## Vercel

1. No projeto Vercel `dailystudio`, configure `NEON_AUTH_BASE_URL` e `NEON_AUTH_COOKIE_SECRET` como variáveis da função. Em **Preview**, use a URL da branch `development`. Em **Production**, use a URL da branch principal e gere outro segredo.
2. Cadastre a origem HTTPS exata do preview nos domínios confiáveis da branch `development`. Valide cadastro, código por e-mail, recuperação, recarregamento, troca de conta e saída nesse preview.
3. Na branch de produção, registre a origem `https://dailystudiobeta.vercel.app`, defina **Daily Studio** como nome e desative **Allow Localhost**. Configure o SMTP próprio no Neon e confira a chegada dos dois tipos de código. Valide o fluxo completo em HTTPS antes de liberar a URL pública.

Aplique a migração do editor e configure `EDITOR_DATABASE_URL` como segredo em cada ambiente da Vercel. O Preview deve apontar para o banco de desenvolvimento e Production para o banco de produção. Mantenha a URL fora do código e de variáveis públicas.

[Configuração de produção do Neon Auth](https://neon.com/docs/auth/production-checklist)

## Dados salvos antes do login

O Daily Studio oferece a importação quando encontra dados legados no mesmo endereço que a conta ainda não salvou. A confirmação vincula esses dados a uma única conta. O documento, os templates ou os favoritos já salvos pela conta têm prioridade. Se você usava o AI Studio ou outro endereço, abra esse endereço no mesmo navegador para acessar os dados gravados ali.
