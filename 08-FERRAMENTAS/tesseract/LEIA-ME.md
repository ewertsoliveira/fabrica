# Edição de vídeo com o Tesseract

Scripts que levam um vídeo falado (cru ou já editado) a um Reels pronto, tudo local.
Nada aqui carrega identidade de empresa: cores, fontes, endereço da conta e vocabulário
vêm do contrato de marca da empresa ativa (o `marca.yaml`, caminho `marca` em
`node _fabrica/core/empresa.js caminhos`; leitor em `08-FERRAMENTAS/marca/`).
Sem `marca.yaml`, os scripts usam `marca.exemplo.yaml` (empresa fictícia) e avisam em destaque.

## Pré-requisitos

| Ferramenta | Para quê |
|---|---|
| Tesseract CLI (`tsrct`), a versão mais nova | montar, pré-visualizar e exportar (escrito na 0.3.1; a 0.6.0 exporta o mesmo vídeo, pixel a pixel) |
| whisper.cpp + modelo `large-v3-turbo-q5_0` | transcrição com tempo por palavra |
| ffmpeg e ffprobe | áudio, quadros, conferência |
| Node 20+ | scripts |
| `onnxruntime-node` (só a versão deste computador, em `08-FERRAMENTAS/rvm/peca`) e o modelo RVM (`rvm_mobilenetv3_fp32.onnx`) | máscara da pessoa (só se o vídeo usar texto atrás do corpo) |

**Tudo isso é instalado pela própria instalação da Fábrica**, sempre na versão mais nova:
`node _fabrica/core/ferramentas.js` (o `instalar.js` já chama; `--verificar` só compara o instalado com o mais novo).
Nenhum desses downloads pede login. Onde cada programa fica, no Windows e no Mac, só o `_fabrica/core/programas.js` sabe
(os scripts daqui pedem a ele): `tsrct` em `%LOCALAPPDATA%\Tesseract\bin\tsrct.cmd` no Windows e em
`~/Library/Application Support/Tesseract/bin/tsrct` no Mac; whisper em `08-FERRAMENTAS/whisper-cpp/` (no Mac ele é
compilado na própria máquina); ffmpeg do PATH no Windows (winget) e em `08-FERRAMENTAS/ffmpeg/bin/` no Mac; RVM em
`08-FERRAMENTAS/rvm/`. Binários e modelos ficam fora do git. As texturas dos modelos (`modelos/texturas/`) também ficam fora do git: o motor as gera
sozinho na primeira vez que um modelo pede uma.

## Peças desta pasta

| Arquivo | Papel |
|---|---|
| `preparar-material.js` | Estação de preparo, sem agente: silêncios, transcrição, cortes decididos, pré-edição, conferências, quadros de capa e relatório `material.md`. **Se houver ambiguidade, para e pergunta** (código de saída 3); nunca adivinha. |
| `exportar-em-pedacos.js` | Exporta em 3 ou 4 pedaços paralelos e junta sem emenda visível (medido: ~4x mais rápido que o export inteiro). O limite é memória, não CPU. |
| `conferir-reels.js` | Conferência por script do vídeo pronto: duração, áudio, loudness, pico, travessão, vocabulário vetado, CTA único (com o pedido de um modelo de edição no lugar da decupagem, a falta do cartão de chamada é só aviso), logo e conta só no cartão final, faixa do perfil. `--autoteste` calibra contra um caso feito para falhar. |
| `projetos/palavras.js` | Transcrição do whisper em lista de palavras com tempo; aplica as correções de grafia do contrato de marca. |
| `projetos/pre-edicao.js` | Corta pausas, corrige a cor, põe transição nas viradas de assunto e acelera a fala sem mudar o tom. |

## Fluxo

```
node preparar-material.js "<video>" --estado cru|pre-editado [--mascara] [--reels reelsNN]
   -> projetos/reelsNN/material.md  (para e pergunta se houver ambiguidade: rode de novo com --decisao chave=valor)
decupagem (plano de edição aprovado)  ->  montagem do projeto Tesseract
node exportar-em-pedacos.js --decupagem projetos/reelsNN/decupagem.json --pedacos auto
node conferir-reels.js <video.mp4> <decupagem.json>
```

Com o modelo do estilo da empresa, a montagem e o export são do `modelos/montar.js` (export inteiro, som já a -14 LUFS;
ver `modelos/README.md`). Um MP4 pronto, sem decupagem, vai a -14 LUFS com `node projetos/mixar-audio.js <video.mp4>`.

## Regras que valem sempre

- **Nunca adivinhar em silêncio.** Instrução falada no início, poses, tomada repetida e vídeo sem fala viram pergunta.
- **Uma única re-transcrição por vídeo**, só para termo técnico, data ou nome próprio. Palavra duvidosa vira clipe de 2 s para o responsável ouvir.
- **Conferência visual antes de entregar.** O script mede o que é medível; rosto coberto, legibilidade e ritmo exigem olhar quadro.
- **Pré-edição:** o áudio de vídeo gravado em celular pode começar depois do vídeo (`start_time`); sem `aresample=async=1:first_pts=0` os cortes desalinham o áudio. O script já trata isso, e a transcrição deve rodar sobre o vídeo editado, não sobre o bruto.
- **Memória no export:** feche navegador e qualquer `tsrct`/`ffmpeg` antes; cada pedaço usa ~1,1 a 1,4 GB. Nunca rode dois exports ao mesmo tempo.

## Armadilhas do Tesseract (aprendidas na 0.3.1; os scripts rodam igual na 0.6.0)

- **Na 0.6.0, exportar um intervalo que começa no meio do vídeo (`--start-frame`, `--start-ms`) é ~20x mais lento**
  que a partir do começo (medido: 214 s para os últimos 4,8 s de um vídeo que sai inteiro em 30 s). Por isso o modelo
  do estilo (`modelos/montar.js`) exporta inteiro; o `exportar-em-pedacos.js` monta um projeto por pedaço, cada um
  começando do zero, e não sofre disso.
- O mesmo id de recurso não entra duas vezes no projeto ("asset ID already exists"); o motor dos modelos importa cada
  vídeo uma vez só.
- Vídeo sem áudio no export: a camada de vídeo precisa de `volume: 1`.
- Camadas de imagem e de vídeo só entram pelo documento (`project commit`); ações servem para efeitos, presets e keyframes.
- Dois keyframes no mesmo instante da mesma propriedade derrubam o lote inteiro: deduplicar antes.
- O Tesseract renderiza texto cerca de 15% mais largo que o navegador; meça no render real antes de dimensionar caixa.
- Texto em fonte variável centralizado na vertical sai ~0,38 do corpo acima do centro; compense.
- Formas ignoram alfa fraco e opacidade fracionária; pré-misture a cor com o fundo.
- Retângulo criado por ação não aceita sombra; o que precisa de sombra entra como imagem.
- `animatorSetCornerRadius` só vale para mídia; em retângulo use `roundness`.
- Desde a 0.3.1 (e na 0.6), as camadas de vídeo e áudio pedem `playback` (janela "windowed") no lugar de `activeRange`.
- O recorte automático de pessoa da CLI pública devolve máscara vazia; por isso a máscara vem do RVM, como camada track matte em luma.
- Projeto `.tsrct` embute o vídeo inteiro: fica fora do git.
