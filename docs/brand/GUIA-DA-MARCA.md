# Monitora 360: guia rápido da marca

Versão escolhida: **Dupla**. O símbolo é o "M." (o M desenhado como rota e o ponto laranja como o veículo). O nome mantém o zero em órbita, com o mesmo ponto andando no anel.

## Ajustes finos desta versão

- Mais respiro entre "monitora" e "360", para o "a" não encostar no "3".
- Versão vertical nova, com o símbolo em cima, para redes sociais, crachá e materiais quadrados.
- Favicon de 16 px redesenhado na grade de pixels: hastes de 2 px nítidas e ponto maior.
- Ícone de app em três formatos: com cantos arredondados, sem cantos para iPhone (o iOS arredonda sozinho) e "maskable" para Android, com o símbolo dentro da área segura.
- Versões em uma cor só (preto e branco) para carimbo, adesivo, gravação e fundo laranja.

## Qual arquivo usar

| Uso | Arquivo |
|---|---|
| Site, sistema, cabeçalho | `svg/logo-horizontal.svg` (claro) ou `-escuro.svg` |
| Apresentação, proposta, rodapé de e-mail | `svg/logo-com-slogan.svg` |
| Perfil de rede social, crachá, adesivo quadrado | `svg/logo-vertical.svg` |
| Quando o símbolo já aparece perto | `svg/nome.svg` (só o nome) |
| Ícone do app, avatar, marcador no mapa | `svg/simbolo.svg` ou `png/app-icon-1024.png` |
| Uma cor só (gravação, carimbo, fundo laranja) | arquivos `-mono-preto` e `-mono-branco` |
| Aba do navegador e celular | pasta `web/` (veja abaixo) |
| Prévia de link no WhatsApp e redes | `png/og-image-1200x630.png` |

SVG para tela e gráfica. PNG para quem pede imagem (Word, Canva, WhatsApp).

## Cores

| Cor | Hex | Onde |
|---|---|---|
| Âmbar | `#F59E0B` | laranja em fundo escuro |
| Âmbar claro | `#D97706` | laranja em fundo branco |
| Tinta | `#18181B` | M, "monitora" e fundo do ícone |
| Fundo escuro | `#09090B` | fundos escuros e cor do tema do app |
| Cinza | `#71717A` / `#A1A1AA` | slogan no claro / no escuro |

As variáveis estão prontas em `cores.css`.

Contraste: o âmbar `#F59E0B` em fundo branco fica fraco (2,2:1). No branco, use sempre o `#D97706` (3,2:1, bom para logo). No escuro, o `#F59E0B` dá 9,3:1.

## Fonte

Manrope, peso 800 no nome e 700 no slogan, com espaçamento largo. É gratuita (licença OFL) no Google Fonts. Nos arquivos, o texto já está convertido em desenho, então a logo não depende da fonte instalada.

## Área de proteção e tamanho mínimo

- Deixe em volta da logo um espaço livre igual ao **diâmetro do ponto laranja do símbolo**. Nada de texto, borda ou foto dentro dessa margem.
- Logo horizontal: no mínimo **120 px** de largura na tela ou **30 mm** impressa.
- Logo com slogan: no mínimo **180 px** ou **45 mm**; menor que isso, use a versão sem slogan.
- Símbolo: no mínimo **24 px**. Abaixo disso, use o `favicon-16.svg`, feito para 16 px.

## O que evitar

- Trocar as cores dos pontos ou pintar o M de laranja.
- Separar "monitora" de "360" ou trocar o zero em órbita por um 0 comum.
- Esticar, girar ou inclinar.
- Usar o laranja `#F59E0B` sobre branco.
- Colocar a logo direto sobre foto movimentada. Use uma faixa escura ou a versão em uma cor só.
- Recriar a logo digitando o nome numa fonte. Use sempre os arquivos.

## Para o site (pasta `web/`)

1. Copie os arquivos da pasta `web/` para a raiz do site.
2. Cole o conteúdo de `web/head.html` dentro do `<head>`.
3. O `site.webmanifest` já aponta para os ícones de 192 e 512 px e para o maskable.
4. No `head.html`, troque `SEU-DOMINIO` pelo endereço do site. O WhatsApp e as redes só mostram a imagem de prévia com o endereço completo, com https://.

A versão visual deste guia está em `GUIA-DA-MARCA.html`. Abra no navegador.

O `favicon.ico` tem 16, 32 e 48 px dentro dele. O de 16 é o redesenhado na grade de pixels.

## Para refazer os arquivos

Os scripts `gerar_kit.py` e `exportar_kit.py` ficam na pasta `monitora360-logo`. Eles precisam do Python com `fonttools` e `cairosvg`, e da fonte Manrope (veja o LEIA-ME.md).
