# Confiança nos dados: desenho

Aprovado em 23/12/2026 (caminho A). Base: `bb09c0a`. Branch: `feat/confianca-dados`.

## Por quê
O operador precisa poder confiar no que a tela mostra. Hoje uma falha de leitura aparece como "nada cadastrado", um botão do Dashboard apaga o índice de busca do veículo e um toque exclui um usuário.

## Objetivos
1. **Erro visível.** Falha de leitura mostra aviso e "Tentar novamente". Cópia local aparece com aviso de que pode estar desatualizada.
2. **Gravações seguras.** Alterar um campo grava só aquele campo. Excluir tag corrige o veículo. A auditoria usa o nome da conta logada.
3. **Usuários.** Recusar e excluir sempre confirmam. Pendentes no topo. Cadastro e edição em página própria.
4. **Ficha do veículo.** Carrega só aquele veículo e abre com status, bateria, bloqueio, última posição e próximo serviço.
5. **Dashboard.** "Precisa de atenção" primeiro, depois agenda e números. Gráficos recolhidos em "Análises".

## Fora do escopo
Redesenho de Tags, Mapa e Empresas (só recebem o aviso de erro). Proxy K-TAG, geocodificação, WebSocket, `plateHash`, janela da escuta de agendamentos. Deploy, regras e índices do Firestore, migração, envio de comando a equipamento.

## Abordagens consideradas
- **Lançar erro nos carregadores de `storage`.** É direto, mas 28 arquivos os chamam e vários não tratam erro: trocaria "vazio" por tela travada.
- **Registro de saúde das leituras (escolhida).** Os carregadores continuam devolvendo lista e registram `ok`, `stale`, `failed` ou `denied` por coleção. A tela consulta o registro e mostra o aviso. Nenhum chamador quebra e a adoção é gradual.
- **Tratar tela a tela.** Repete lógica e não alcança a causa.

## Decisões
- Uma falha nunca fica no cache de 45 s. Assim "Tentar novamente" lê de novo.
- Leitura offline do Firestore pode voltar vazia sem erro (`metadata.fromCache`). Vazia conta como `failed`; com dados conta como `stale`.
- `permission-denied` é `denied`: não gera aviso, porque tentar de novo não resolve.
- O bloqueio na ficha mostra o **último comando**, não um estado: o sistema não sabe se o aparelho cortou de fato.
- A ficha usa a posição já gravada no veículo e não consulta o Traccar sozinha.
- Regras de design: `CLAUDE.md` do repositório vem antes das skills impeccable e taste.
