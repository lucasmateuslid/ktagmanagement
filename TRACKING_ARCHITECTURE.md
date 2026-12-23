# Arquitetura de tracking 5.1

O frontend React/Vite usa a API Express autenticada; o backend usa Firebase Admin para o Firestore multi-tenant e mantém todas as credenciais dos provedores fora do navegador. O worker da VPS coleta K-Tag periodicamente. Veículos ficam em `tenants/{tenantId}/vehicles`, tags em `tenants/{tenantId}/tags` e os snapshots K-Tag em `tenants/{tenantId}/tag_history`.

## Identificadores

- `id`: documento interno da tag; nunca é enviado ao Traccar.
- `accessoryId`: serial/patrimônio apresentado ao usuário.
- `identifierOriginal`: entrada preservada sem perda.
- `identifierNormalized`: resultado da regra específica do tipo.
- `traccarUniqueId`: valor exato que o equipamento deve transmitir.
- `traccarDeviceId`: inteiro gerado pelo Traccar, usado nas APIs de posição e rota.

IMEI aceita exatamente 15 dígitos e Luhn. MAC remove apenas `:`, `-` e espaços, converte para maiúsculas e exige 12 hexadecimais. Serial numérico não recebe padding implicitamente. O perfil documentado `xadtag_legacy_numeric_10_to_15` é a única exceção atual: exige 10 dígitos e adiciona cinco zeros à esquerda, produzindo 15 dígitos; por decisão de integração esse também é o `traccarUniqueId` sugerido, mas o campo enviado continua explícito e exato.

## Cadastro, vínculo e localização

`POST /api/integrations/traccar/xadtags` reserva localmente identificador e `uniqueId`, procura o dispositivo pelo `uniqueId` exato e só cria quando ausente. Indisponibilidade deixa a tag `pending`; `POST /:id/retry` repete a operação idempotente. Resposta de criação não valida comunicação: somente uma posição real associada ao mesmo `deviceId` registra `communicationValidatedAt`.

`PUT /api/vehicles/:vehicleId/tag` e `DELETE /api/vehicles/:vehicleId/tag` são as únicas operações de vínculo. A transação valida os dois documentos, consulta uso concorrente, libera a tag anterior, sincroniza ambos os lados e grava auditoria. As regras bloqueiam alteração direta de `vehicle.tagId` e dos campos `linkedEntity*`.

`GET /api/vehicles` ordena por `createdAt` e ID, usa cursor opaco e busca prefixada por HMAC. Clientes recebem apenas `clientId` derivado da sessão. `GET /api/livemap/vehicles/:vehicleId/history` exige `from`/`to`, aceita até 30 dias por padrão e pagina com cursor opaco. XADTag consulta rotas Traccar em janelas; K-Tag lê `tag_history`. O contrato mantém provedor e tag em cada ponto porque um veículo pode trocar de equipamento no período. Toda resposta contém `requestId`, é `no-store` e passa por rate limit por usuário e veículo.

## Fluxo do histórico

```text
Mapa / Relatórios / Exportação
             |
             v
GET /api/livemap/vehicles/:vehicleId/history
             |
     sessão + autorização do veículo
             |
       assignments do período
        /                 \
 K-TAG / Firestore     XADTAG / Traccar
        \                 /
       validação + deduplicação
             |
       página cronológica
```

O worker consulta lotes de até 50 K-Tags. Cada snapshot válido recebe ID determinístico por tag, timestamp e coordenadas. Repetições são idempotentes; pontos atrasados são preservados sem regredir `lastPosition`. Respostas 429/5xx usam backoff exponencial com jitter. A API do fornecedor entrega somente o snapshot mais recente, portanto não há recuperação retroativa de pontos perdidos entre ciclos.

O refresh da frota processa gravações Traccar com concorrência limitada e divide o relatório em partes de até 100 veículos/posições por documento Firestore. Uma posição nova sem endereço mantém `address: null`; o endereço antigo só é reutilizado quando as coordenadas coincidem. O endpoint de geocodificação reversa usa o resolvedor do backend: Traccar primeiro e Photon apenas com `SERVER_ADDRESS_PUBLIC_PHOTON=true`, raio e distância máxima de 100 m. O Nominatim público não participa da atualização automática. Em produção com milhares de equipamentos, dimensione o provedor de geocodificação reversa do Traccar; caso ele não responda, mostre endereço pendente em vez de associar um endereço distante. Execute `npm run audit:tracking -- --tenant=TENANT` antes da publicação para revisar `DUPLICATE_TRACCAR_DEVICE` e `LEGACY_ADDRESS_REVIEW`; o relatório de auditoria não comprova que um endereço textual antigo está correto.

## H-TAG (easytrack, porta 5056)

A H-TAG é uma tag 100% Traccar, como a XADTAG, que fala o protocolo `easytrack` na porta 5056 (`TRACCAR_EASYTRACK_PORT`). As duas compartilham o mesmo pipeline: rotas `/api/integrations/traccar/xadtags` com `model: 'H_TAG'`, reserva em `xadtag_identifiers`, realtime, histórico e livemap. O perfil por modelo fica em `packages/backend/src/domain/traccarTagModel.ts`; a H-TAG aceita somente IMEI de 15 dígitos com Luhn, e esse IMEI é o `traccarUniqueId`. O formato `<empresa>+<imei>` é só o **nome** do device no Traccar; o uniqueId segue o IMEI puro, porque o E3+ transmite apenas o IMEI e o Traccar compara o uniqueId exatamente. O cadastro fica em `/tags/new` e `/tags/:id/edit`. A importação em lote usa a planilha `modelo_importacao_h_tag.xlsx`, com as colunas `nome` e `imei`. A porta precisa estar habilitada no Traccar da VPS (veja `deploy/vps/README.md`).

K-TAGs podem ter IMEI GT06 separado do serial Feibao. O backend reserva o IMEI em `traccar_ktag_identifiers`, registra o dispositivo Traccar e só valida comunicação após receber uma posição do `traccarDeviceId` correspondente. O Traccar é a fonte principal para K-TAGs integradas; a Feibao permanece como fallback identificado e para tags legadas sem IMEI. Antes da migração, confira no log de protocolo do Traccar se o login real do equipamento envia esse IMEI. Rode `npm run audit:tracking -- --tenant=TENANT` para um relatório JSON somente de leitura de vínculos e posições divergentes. A opção `--apply` remove apenas `lastPosition` de veículo comprovadamente pertencente a outra tag ou veículo, revalidando o vínculo em transação; os demais conflitos exigem revisão.

## Migração, implantação e rollback

Antes de publicar, rode `npm run typecheck`, `npm run test --workspace=@ktag/backend`, `npm run test --workspace=@ktag/web` e `npm run build`. Para carga local, execute `scripts/local-fleet-equipment-load.mjs` em emuladores isolados (1.000 tags e 1.000 rastreadores) e `scripts/local-fleet-scale.mjs` (2.001 veículos, mudança de coordenadas e dispositivo duplicado). No ambiente de produção, confirme que `GET /api/server/geocode?latitude=...&longitude=...` do Traccar responde aos pontos reais e que o provedor contratado suporta a taxa de posições novas da frota. Verifique amostras de endereço com coordenadas e placa e rode a auditoria somente de leitura por tenant antes de ativar o worker. Se o geocodificador não estiver configurado ou exceder sua capacidade, a aplicação deve deixar o endereço pendente.

Execute primeiro `npx tsx scripts/migrate-tracking.ts --tenant=TENANT --report=/caminho/seguro/report.json`. Conflitos de uma tag em vários veículos ou referências ausentes nunca são corrigidos silenciosamente. Revise o relatório e só então repita com `--apply`. Use a mesma `SEARCH_INDEX_KEY` do backend. Publique `firestore.indexes.json` antes de ativar a UI paginada e `firestore.rules` junto da API.

A retenção usa `expiresAt` e a política TTL versionada em `firestore.indexes.json`. O executor K-Tag de produção é somente o worker da VPS; os antigos jobs agendados das Functions devem permanecer removidos. Em rollback, pare o serviço `worker` antes de voltar a imagem e não apague históricos automaticamente. Reservas em `xadtag_identifiers` e `tag_identifier_keys` devem ser preservadas enquanto existirem tags correspondentes.

## Índices exigidos

Os índices versionados cobrem veículos por `clientId + createdAt + __name__`, pesquisa por `searchPrefixes + createdAt + __name__`, histórico por `timestamp + __name__` e o mapeamento de tags Traccar. Filtros adicionais podem gerar sugestões de índices compostos do Firestore; registre-os no arquivo antes de produção.

## Veículo com tag e rastreador

Cada equipamento tem a própria posição (`tagId` da tag; `tracker:<id>` do rastreador). A regra vive em `packages/shared/src/positionSources.ts` e é a única usada por front e backend:

- **Posição principal** (`vehicle.lastPosition`, lista, status online/offline): a do **rastreador**, sempre que ele tiver posição válida (`primaryPosition`). A tag é a **redundância**: aparece como segundo pino e segunda linha, ligados à mesma ficha. Não existe "a mais recente vence". **Contingência:** se o rastreador está sem posição há mais de `POSITION_FAILOVER_MINUTES` (padrão **15 min**; `0` desliga) E a tag tem uma posição mais nova que a dele, a **tag assume** como principal (`vehicle.lastPosition`, status, pino, ficha, link público, ocorrência do Guardião); assim que o rastreador comunica de novo ele retoma. O mesmo valor vale no front (`VITE_POSITION_FAILOVER_MINUTES`, lido no build) — se divergirem, a tela e o `lastPosition` discordam por alguns minutos. Na promoção (`canPromoteVehiclePosition`), entre fontes diferentes o ponto novo só substitui o gravado se seria o principal contra ele (`primaryPosition`); na mesma fonte vale a mais nova (o mesmo ponto é idempotente). A troca é por evento: o `lastPosition` muda quando chega o próximo ponto da tag (ou do rastreador), não por relógio.
- **Divergência** (`positionDivergence`): só compara com as duas fontes ativas (até 15 min) e perto no tempo (até 3 min com velocidade conhecida, até 30 s sem ela). Tolerância = 100 m + o que o veículo pode ter andado entre os dois horários (velocidade em nós do Traccar). Fora dessas condições o estado é `inactive` ou `skewed`, nunca `diverged`: é falta de comunicação, não divergência. Não há registro histórico nem notificação de divergência; o aviso é calculado na hora.
- **Âncora** (`services/vehicleAnchor.ts`): vigia o aparelho do rastreador. Na contingência (rastreador sem posição há mais de `POSITION_FAILOVER_MINUTES` e a tag com posição mais nova) passa a vigiar a posição da tag, e volta ao rastreador quando ele comunica. Trocar de equipamento zera a contagem de confirmações (2 posições fora do raio do MESMO aparelho). O comando de bloqueio continua indo ao rastreador: se ele foi arrancado/está offline, o bloqueio fica na fila. O aparelho da tag é lido no Firestore só quando o rastreador está mudo (cache de 10 min por âncora). O disparo guarda `triggeredSource` (`tracker`|`tag`) e o push avisa quando a posição é da tag.
- `GET /api/vehicles/:id/position` atualiza as duas fontes e devolve a principal em `data` (o rastreador; a tag se ele não tem posição ou está em contingência) e cada fonte em `sources`. `GET /api/vehicles/:id/positions` é somente leitura: devolve a posição gravada de cada fonte, a principal e a divergência (usado pela ficha).
- Uso interno vê as duas posições (mapa com pino cheio para o rastreador e pino menor tracejado para a tag, lista com linha "Tag · redundância", painel do mapa, ficha e filtro do histórico). Em contingência a tag passa a ser o pino cheio (aviso "Tag assumiu" na lista, alerta na ficha) e o rastreador vira o pino tracejado "sem comunicar". Abrir o mapa pela ficha, lista ou dashboard abre o rastreador primeiro. O cliente final continua vendo uma posição só (a principal).
