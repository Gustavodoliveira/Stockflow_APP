# Stockflow App e PWA

O mesmo projeto Expo atende Android, iOS e a versão instalável pelo navegador. Contém estoque, pedidos, produção, inventário e relatórios. A versão web está configurada como SPA para abrir também links diretos de pedidos e contagens.

## Executar em desenvolvimento

1. Use Node.js 24 com o Expo SDK 58. Se usa nvm, execute `nvm use`.
2. Execute `npm ci`.
3. Crie `.env` a partir de `.env.example` e informe `EXPO_PUBLIC_API_URL` com a URL da sua API, incluindo seu contexto (`/api` no perfil Docker; outros perfis podem usar `/v1/stockflow-api`).
4. Execute `npm start` para o app ou `npm run web` para desenvolvimento web.

As variáveis `EXPO_PUBLIC_*` entram no JavaScript público do app. Configure somente a URL da API; tokens e segredos do iApp ficam exclusivamente na API.

## Gerar e testar o PWA

```sh
npm run build:pwa
npm run test:pwa
npm run preview:pwa
```

Acesse `http://localhost:4173`. O build completo é gerado em `dist/`, incluindo manifest, ícones e service worker com versão baseada no conteúdo dos arquivos. Não é necessário instalar Workbox ou alterar o app nativo.

Se não definir `EXPO_PUBLIC_API_URL`, o PWA usa `/api`. Para testar esse modo com a API rodando no perfil Docker, use:

```sh
PWA_API_PROXY_TARGET=http://127.0.0.1:8080 npm run preview:pwa
```

O servidor de prévia escuta em `127.0.0.1` por padrão. Ele encaminha `/api/...` para o backend quando o proxy é configurado; sem proxy devolve erro JSON, nunca a página HTML como resposta de API. Uma URL absoluta em `EXPO_PUBLIC_API_URL` acessa diretamente o servidor indicado e precisa de CORS habilitado nele.

A API Stockflow permite, por padrão, as origens `http://localhost:8081` e `http://localhost:4173`. Para outro domínio, configure no backend:

```sh
APP_CORS_ALLOWED_ORIGINS=https://stockflow.seu-dominio.com
```

Múltiplas origens são separadas por vírgula. A autenticação usa o mesmo Bearer JWT. No navegador, a sessão fica no armazenamento local do domínio; no Android/iOS continua no SecureStore. A expiração do token e a saída de outra aba invalidam a sessão.

## Publicar e instalar

Publique **todo o conteúdo de `dist/`** na raiz de um domínio com HTTPS e configure fallback de rotas para `index.html`. O exemplo `deploy/nginx.conf.example` mostra arquivos estáticos, links diretos, cache e proxy `/api/` para o backend. Ajuste o domínio, o diretório, o contexto da API e a terminação HTTPS do seu servidor. Este pacote usa a raiz do domínio, não um subdiretório de GitHub Pages.

Para separar os domínios do PWA e da API, gere o build com a URL HTTPS absoluta da API e configure `APP_CORS_ALLOWED_ORIGINS` no backend. HTTPS no PWA também exige HTTPS na API, evitando conteúdo misto.

- Chrome/Edge: use “Instalar Stockflow neste dispositivo” quando o navegador oferecer a instalação, ou o menu de instalação do navegador.
- iPhone/iPad: no Safari, use Compartilhar → Adicionar à Tela de Início.
- O computador pode testar a instalação em `localhost`. A instalação em um celular acessando outro servidor requer HTTPS.

O service worker é registrado somente no build de produção, em HTTPS ou localhost. No modo de desenvolvimento (`npm run web`) não é registrado.

## Conexão e atualizações

O cache contém somente HTML, JavaScript, imagens, ícones e fontes públicos do aplicativo. Respostas da API, PDFs autenticados, tokens e requisições com Authorization não entram no cache do service worker. Sem conexão é possível abrir o aplicativo já instalado, mas consultas, salvamentos, separações e movimentações continuam exigindo acesso à API; não existe sincronização automática de operações offline. As tentativas de inventário já implementadas continuam guardadas por usuário para repetição explícita com a mesma chave.

Novas versões mostram o botão de atualização. A atualização pede que o usuário salve o trabalho antes de recarregar, mantém uma versão anterior do shell para outras abas e não recarrega silenciosamente abas com trabalho em andamento. Não aplique cache permanente ao `index.html`, manifest ou `sw.js`.

As caixas de confirmação e o seletor de data da produção têm implementações próprias para web. O download de cupons e relatórios usa a autenticação e gera o arquivo no navegador.

## Verificações

- `npx tsc --noEmit`: tipos compartilhados e implementações web/nativas.
- `npm run test:pwa`: cache público, links offline, exclusão da API/autenticação, atualizações e dimensões dos ícones; executar após `build:pwa`.
- `npx expo export --platform android`: verificação de compatibilidade do pacote nativo.

A publicação do código no GitHub não hospeda o site nem atualiza a API da EC2. Nenhum teste deve lançar estoque real no iApp.
