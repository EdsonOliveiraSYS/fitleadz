# FitLeadz · Etapa 1

PWA de captação e qualificação de leads de academias. Usa HTML, CSS, JavaScript puro e Supabase. O repositório publica somente a pasta **docs** no GitHub Pages. A pasta também é usada para o teste local.

## Supabase

1. Crie um projeto no Supabase. No **SQL Editor**, execute `supabase/schema.sql` uma vez. No projeto de teste FitLeadz, o esquema já foi aplicado.
2. Em **Authentication → Users → Add user → Create new user**, informe o e-mail do administrador e defina uma senha forte exclusiva. Confirme o endereço se o painel oferecer essa opção e copie o UUID da conta. O login da aplicação usa e-mail e senha.
3. No **SQL Editor**, execute a instrução abaixo substituindo o UUID. A tabela de administradores vincula a permissão ao ID do Supabase Auth.

   ```sql
   insert into public.admins (user_id)
   values ('00000000-0000-0000-0000-000000000000')
   on conflict do nothing;
   ```

4. Em **Authentication**, mantenha o provedor de e-mail habilitado e desabilite novos cadastros públicos. Se o projeto usar uma lista de tabelas expostas pela Data API, exponha `public.leads` e `public.admins`. O SQL habilita RLS e concede os privilégios para cada papel.
5. Em `docs/config.js`, informe a URL do projeto, uma chave **publishable**, o nome do controlador e o e-mail de privacidade. Mantenha chaves secretas, senhas e planilhas de leads fora do repositório.
6. Confira se a caixa de privacidade recebe mensagens. A página pública permite solicitar a exclusão por e-mail. Depois de confirmar a identidade da pessoa pelos canais da empresa, abra o lead no painel e use **Excluir dados**. Considere também as cópias de arquivos já exportados.

## GitHub Pages

1. Crie ou selecione o repositório. Para publicar a partir da entrega local, copie a pasta `docs` para a raiz do repositório, incluindo o arquivo `.nojekyll`. Envie também `README.md` e `supabase/schema.sql` para a raiz e a pasta correspondente, respectivamente.
2. Vá a **Settings → Pages**. Selecione **Deploy from a branch**. Escolha **main**, pasta **/docs**, e clique em **Save**.
3. Aguarde a URL no painel de Pages. Para este repositório, a URL esperada é `https://edsonoliveirasys.github.io/fitleadz/`. Abra a área administrativa em `admin.html` no mesmo endereço.
4. No painel, use **QR code → Baixar QR code em PNG** somente depois de abrir a versão publicada. O código registra origem QR e aponta para a URL onde foi gerado.
5. Em navegadores compatíveis, use a opção de instalar aplicativo. O PWA guarda os arquivos da interface para uso offline. O envio e o painel precisam de conexão com o Supabase.

## Teste local e critérios

A partir da pasta `fitleadz`, rode `python -m http.server 8000 --directory docs` e abra `http://localhost:8000/`. Use somente dados fictícios no ambiente de teste.

- Envie cadastros pela landing e pelo QR. Ambos exigem consentimento, e o Supabase registra a hora. A captação pública aceita apenas as duas origens públicas.
- A classificação considera **até 150** pequeno, **151 a 500** médio e **mais de 500 ou mais de uma unidade** grande. Até 30 dias é quente, de 31 a 90 dias é morno e só pesquisando é frio.
- No painel, teste busca, filtros, ordenação, atualização do status, observações e próximo contato. CSV e XLSX incluem todos os resultados dos filtros, inclusive os que estão em outras páginas.
- Prospecção manual exige confirmação e data do consentimento. O critério de exclusão comercial segue em aberto. Use o status **Descartado** quando identificar um contato fora do perfil.
- Importação de CSV/Excel pertence à Etapa 2. Quem importar uma lista deverá confirmar que possui base legal para tratar e contatar as pessoas da lista.

## Documentação

- [Configurar GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
- [RLS no Supabase](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Chaves do Supabase](https://supabase.com/docs/guides/getting-started/api-keys)

## Prospecção com dados abertos

A tela **Prospecção de empresas** fica em `/prospeccao.html`. O GitHub Pages publica a interface. As consultas do DuckDB são executadas por um servidor local, que pode ser usado sem contratar API ou hospedagem para os dados. As três fontes são consultadas individualmente.

1. No Windows, execute `Iniciar-FitLeadz.cmd` na raiz do projeto. Na primeira execução ele instala o DuckDB em um ambiente Python isolado. Use Python 3.11 ou posterior. Abra `http://127.0.0.1:8766/prospeccao.html` quando o terminal indicar que o servidor está pronto. Mantenha o terminal aberto.
2. O **Overture** consulta os arquivos públicos pela internet. Você pode buscar em todos os países cobertos ou selecionar um país. País, região e cidade vêm do endereço publicado pela fonte. Registros sem país no endereço ficam fora dessa consulta. Pesquisas amplas podem demorar. Os nomes das categorias seguem a taxonomia do Overture.
3. Para ativar **Chile**, feche o servidor e rode na raiz: `prospecting\.venv\Scripts\python.exe prospecting\download.py cl --ano 2025`. Ele baixa o arquivo anual oficial, importa região, comuna, atividade, porte por faixa de vendas e funcionários. Situação e valores referem-se ao ano-base.
4. Para ativar **Brasil**, feche o servidor e rode: `prospecting\.venv\Scripts\python.exe prospecting\download.py br --mes AAAA-MM`. Selecione uma competência disponível no repositório oficial. O carregamento completo baixa vários gigabytes e precisa de espaço adicional para indexação. Você também pode pôr os ZIPs oficiais de Empresas, Estabelecimentos, Municípios e CNAEs na mesma pasta e executar `python prospecting/catalog.py br PASTA` no ambiente com DuckDB instalado.
5. Reabra o servidor, escolha uma fonte e use os filtros disponíveis. Em **Selecionar colunas**, escolha o que aparece na tela e no CSV ou XLSX. O limite é de 1.000 resultados por busca. O CNPJ e RUT são exportados como texto no Excel. Conserve a atribuição à fonte ao redistribuir dados do Overture.

Em outros sistemas, instale `prospecting/requirements.txt` em um ambiente virtual Python e execute `python prospecting/server.py`. O servidor escuta somente no computador local. O banco `prospecting/catalog.duckdb` e os ZIPs de origem ficam fora do Git.

- [Overture Places](https://docs.overturemaps.org/schema/reference/places/place/)
- [Licença e atribuição do Overture](https://docs.overturemaps.org/attribution/)
- [Dados abertos da Receita Federal](https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/dados-abertos/cadastros)
- [Nóminas de pessoas jurídicas do SII](https://www.sii.cl/sobre_el_sii/nominapersonasjuridicas.html)

### CNPJ em Parquet

Para obter os 22 arquivos do espelho, rode `python prospecting/baixar_cnpj_parquet.py` na raiz do projeto. O comando baixa aproximadamente 4,4 GB e pode retomar uma transferência interrompida.

O FitLeadz também pode consultar diretamente a competência 2026-11 do espelho CNPJ Aberto. Aponte a variável `FITLEADZ_CNPJ_PARQUET` para uma pasta com `manifest.json`, as dez partes de `empresas`, as dez partes de `estabelecimentos`, `municipios` e `cnaes`, preservando os caminhos do espelho. Por padrão o servidor procura em `dados/cnpj-2026-11`. O manifesto precisa informar a competência em `month` e os caminhos e tamanhos em `files`. A pesquisa usa os arquivos diretamente, sem expandi-los. A origem aparece nos resultados. Sócios e Simples Nacional não participam dos filtros dessa tela.

- [CNPJ Aberto, competência 2026-11](https://huggingface.co/datasets/cnpjaberto/cnpj-dados-receita-brasil-2026-11)

## Publicar a prospecção no Hugging Face

Novos Spaces Docker podem exigir PRO. O Hugging Face retornou HTTP 402 ao criar o Space deste projeto. Para implantação sem assinatura, consulte a seção Oracle Cloud Always Free. 

1. Crie uma conta em https://huggingface.co/join e confirme o e-mail. Em **Settings → Access Tokens**, crie uma credencial de escrita para publicação. Autentique o CLI somente no seu terminal. A credencial não deve ir no GitHub, no site ou no chat.
2. Em um ambiente Python com as dependências de `cloud/requirements.txt`, autentique e publique a partir da raiz do repositório:

   ```powershell
   python -m pip install -r cloud/requirements.txt
   hf auth login
   python cloud/publicar.py SEU_USUARIO
   ```

   O script confere a conta autenticada, cria ou atualiza o Space Docker **fitleadz** e confere o plano **CPU Basic**. O Space expõe o código e o estado das fontes. A consulta exige autenticação de administrador autorizada pelo Supabase.
3. Acompanhe os logs do Space. Abra `https://SEU_USUARIO-fitleadz.hf.space/health` e verifique se Overture, Chile e Brasil aparecem como `ready`. Na primeira ativação, o servidor prepara automaticamente os arquivos abertos do Chile e do Brasil. O armazenamento do plano gratuito pode ser recriado; nesse caso, o carregamento é repetido.
4. Defina a URL HTTPS **real** do Space em `docs/cloud-config.js` e faça commit no GitHub. A origem autorizada no servidor é `https://edsonoliveirasys.github.io`. Teste no site publicado com uma conta marcada como administradora no Supabase. No painel use **Prospectar empresas** na mesma aba. O navegador gera CSV e XLSX com as colunas selecionadas.
5. Se o Space estiver em repouso, o primeiro acesso pode demorar. A versão local usa o endereço de loopback e os dados disponíveis neste PC.

- [Criar conta Hugging Face](https://huggingface.co/join)
- [Docker Spaces](https://huggingface.co/docs/hub/spaces-sdks-docker)

## Oracle Cloud Always Free

O GitHub Pages continua publicando a interface. A VM executa o motor de busca, e o navegador gera o CSV e o Excel. O proxy Caddy atende HTTPS. O Supabase verifica se a sessão pertence a um administrador antes de aceitar uma busca.

1. Crie a conta [Oracle Cloud Free Tier](https://signup.oraclecloud.com/) e mantenha o tipo de conta gratuito. Na região principal, crie uma instância Ubuntu ARM `VM.Standard.A1.Flex` identificada como **Always Free eligible**. Use até **2 OCPUs e 12 GB** dentro da franquia disponível na conta. Use o volume de inicialização padrão dentro da franquia e um IPv4 público. Se a região estiver sem capacidade gratuita, aguarde ou tente outro domínio de disponibilidade da mesma região.
2. Na criação da VM, adicione a chave SSH pública fornecida para o FitLeadz. Na rede da VM, permita TCP 80 e 443 da internet para HTTPS. Restrinja TCP 22 ao endereço IP público do administrador; combine essa regra com o firewall da VM. A porta 7860 fica apenas entre os contêineres.
3. Use um nome DNS apontando para o IPv4 público. Se não houver domínio próprio, pode-se testar `IP-COM-HÍFENS.sslip.io`. Na VM, clone `https://github.com/EdsonOliveiraSYS/fitleadz.git` e rode `bash cloud/oracle/iniciar.sh SEU_HOST` na raiz. O script instala Docker, inicia o Caddy e usa volumes locais persistentes para as bases. As fontes podem levar alguns minutos para preparar na primeira execução.
4. Verifique `https://SEU_HOST/health`, confirme `ready` para cada fonte e confira que a busca rejeita uma chamada anônima. A seguir, defina `https://SEU_HOST` em `docs/cloud-config.js`, publique no GitHub Pages e teste o fluxo com login, filtros e exportação no site.
5. Para diagnosticar por SSH, execute `sudo docker compose -f cloud/oracle/compose.yaml ps` e `sudo docker compose -f cloud/oracle/compose.yaml logs --tail=100 api https` na raiz. A Oracle pode recolher instâncias Always Free ociosas de acordo com sua política.

- [Recursos Always Free da Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)
- [HTTPS automático do Caddy](https://caddyserver.com/docs/automatic-https)
