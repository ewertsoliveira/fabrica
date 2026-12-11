#!/usr/bin/env node
// Confere o que a Fábrica precisa neste computador. SÓ LÊ: não instala nem altera nada.
//
//   node _fabrica/core/ambiente.js [--json] [--raiz <pasta>]
//
// Três grupos:
//   obrigatorio  Node 20+, git, npm e as dependências da Fábrica (npm install). Sem isso nada roda.
//   imagens      navegador para montar carrossel, posts e capas (o navegador sem tela do Playwright, Chrome ou Edge).
//   video        o que o Reels precisa (ffmpeg, ffprobe, Tesseract, whisper), no Windows e no Mac. No Mac também confere o
//                macOS (o Tesseract exige o 14 ou mais novo) e as ferramentas da Apple (montam a transcrição).
// Saída: 0 = o obrigatório está completo; 1 = falta algo obrigatório. O que falta de imagens e vídeo é só informado.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { caminho, sistema } = require('./programas');
const { conferirPeca } = require('./recorte');

const args = process.argv.slice(2);
const opc = (n, d = null) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const RAIZ = path.resolve(opc('raiz', path.join(__dirname, '..', '..')));

function versaoDe(texto) {
  const m = String(texto || '').match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}
const maiorOuIgual = (v, min) => !!v && [0, 1, 2].reduce((r, i) => (r !== 0 ? r : Math.sign(v[i] - (min[i] || 0))), 0) >= 0;

function roda(cmd, a = []) {
  // o npm no Windows é um .cmd e precisa do shell; os outros programas rodam direto
  const r = cmd === 'npm' ? spawnSync('npm ' + a.join(" "), { encoding: 'utf8', shell: true, timeout: 15000 }) : spawnSync(cmd, a, { encoding: 'utf8', timeout: 15000 });
  return r.status === 0 ? String(r.stdout || r.stderr || "").trim() : null;
}
const existe = (...p) => fs.existsSync(path.join(...p));
const tamanho = (...p) => { try { return fs.statSync(path.join(...p)).size; } catch { return null; } };

function achaNavegador() {
  if (process.env.FABRICA_CHROMIUM && fs.existsSync(process.env.FABRICA_CHROMIUM)) return 'FABRICA_CHROMIUM';
  if (cascaSemTela()) return 'navegador sem tela do Playwright';
  try {
    const { chromium } = require(require.resolve('playwright', { paths: [RAIZ] }));
    const exe = chromium.executablePath();
    if (exe && fs.existsSync(exe)) return 'Chromium do Playwright';
  } catch { /* sem playwright: cai para o navegador do sistema */ }
  const candidatos = process.platform === 'win32'
    ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap((b) => [path.join(b, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(b, 'Microsoft', 'Edge', 'Application', 'msedge.exe')])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const achou = candidatos.find((c) => fs.existsSync(c));
  return achou ? 'navegador do sistema (defina FABRICA_CHROMIUM com este caminho: ' + achou + ')' : null;
}

/**
 * A pasta do navegador sem tela do Playwright (o que a Fábrica abre para desenhar), ou null. A instalação baixa só ele
 * (`npx playwright install --only-shell chromium`): o Chromium completo, com janela, a Fábrica nunca usa.
 * A versão esperada vem do browsers.json do Playwright instalado; a pasta, de onde o Playwright guarda os navegadores.
 */
function cascaSemTela(raiz = RAIZ, { env = process.env, plataforma = process.platform, home = os.homedir() } = {}) {
  let dirCore, rev;
  try {
    dirCore = path.dirname(require.resolve('playwright-core/package.json', { paths: [raiz] }));
    const lista = JSON.parse(fs.readFileSync(path.join(dirCore, 'browsers.json'), 'utf8')).browsers || [];
    rev = (lista.find((b) => b.name === 'chromium-headless-shell') || {}).revision;
  } catch { return null; }
  if (!rev) return null;
  const pedido = env.PLAYWRIGHT_BROWSERS_PATH;
  const base = pedido === '0' ? path.join(dirCore, '.local-browsers')
    : pedido ? pedido
      : plataforma === 'win32' ? path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'ms-playwright')
        : plataforma === 'darwin' ? path.join(home, 'Library', 'Caches', 'ms-playwright')
          : path.join(env.XDG_CACHE_HOME || path.join(home, '.cache'), 'ms-playwright');
  const pasta = path.join(base, 'chromium_headless_shell-' + rev);
  return fs.existsSync(path.join(pasta, 'INSTALLATION_COMPLETE')) ? pasta : null;
}

/** `opc.sistema` e `opc.home` trocam o sistema e a pasta pessoal conferidos (só para teste). */
function conferir(raiz = RAIZ, opc = {}) {
  const sis = opc.sistema || sistema();
  const doSistema = { raiz, plataforma: sis.plataforma };
  const itens = [];
  const add = (grupo, id, nome, ok, detalhe, comoResolver) => itens.push({ grupo, id, nome, ok: !!ok, detalhe: detalhe || '', comoResolver: ok ? '' : comoResolver });

  const node = versaoDe(process.version);
  add('obrigatorio', 'node', 'Node.js 20 ou mais novo', maiorOuIgual(node, [20]), process.version, 'Instalar o Node.js (versão LTS) em https://nodejs.org');
  const git = roda('git', ['--version']);
  add('obrigatorio', 'git', 'Git', git, git || '', 'Instalar o Git em https://git-scm.com/downloads');
  const npm = roda('npm', ['--version']);
  add('obrigatorio', 'npm', 'npm (vem com o Node.js)', npm, npm ? 'versão ' + npm : '', 'Reinstalar o Node.js: o npm vem junto');
  // a peça de recorte não vem mais pelo npm: é das ferramentas de vídeo (só a versão deste computador)
  const deps = ['playwright', 'pngjs'].filter((d) => !existe(raiz, 'node_modules', d));
  add('obrigatorio', 'dependencias', 'Dependências da Fábrica (npm install)', deps.length === 0, deps.length ? 'faltam: ' + deps.join(', ') : '', 'Rodar, na pasta da Fábrica: npm install');

  const nav = achaNavegador();
  add('imagens', 'navegador', 'Navegador para montar carrossel e posts', nav, nav || '', 'Rodar: npx playwright install --only-shell chromium');

  // o whisper do Windows não abre arquivo em pasta com acento; no Mac isso não acontece
  if (sis.plataforma === 'win32') add('video', 'caminho', 'Pasta da Fábrica sem acento no nome (o vídeo precisa)', /^[ -~]*$/.test(raiz), '', 'Mover a Fábrica para uma pasta sem acento, por exemplo C:\\Fabrica-de-Conteudo');
  if (sis.plataforma === 'darwin') {
    const versaoMac = sis.macos ? sis.macos.join('.') : 'desconhecida';
    // o Tesseract exige o macOS 14 e o navegador dos carrosséis (Playwright) também pede o 14
    add('video', 'macos', 'macOS 14 ou mais novo (os vídeos exigem; os carrosséis também pedem)', !!sis.macos && maiorOuIgual(sis.macos, [14]), 'este Mac: macOS ' + versaoMac,
      `Este Mac está no macOS ${versaoMac}. Para fazer vídeos e desenhar carrosséis, atualize para o macOS 14 ou mais novo (menu da maçã, Ajustes do Sistema, Geral, Atualização de Software).`);
    const apple = spawnSync('xcode-select', ['-p'], { encoding: 'utf8', timeout: 15000 }).status === 0;
    add('video', 'apple', 'Ferramentas da Apple (para montar a transcrição)', apple, '', 'Rodar: xcode-select --install (o Mac abre uma janela; clique em Instalar)');
  }
  const ffmpeg = roda(caminho('ffmpeg', doSistema), ['-version']);
  add('video', 'ffmpeg', 'ffmpeg', ffmpeg, ffmpeg ? ffmpeg.split(/\r?\n/)[0] : '', 'Rodar: node _fabrica/core/ferramentas.js (instala o ffmpeg: no Windows pelo winget, no Mac na pasta da Fábrica)');
  const ffprobe = roda(caminho('ffprobe', doSistema), ['-version']);
  add('video', 'ffprobe', 'ffprobe (vem com o ffmpeg)', ffprobe, '', 'Vem junto com o ffmpeg');
  const caminhoTsrct = caminho('tsrct', { plataforma: sis.plataforma, ...(opc.home ? { home: opc.home } : {}) });
  const tsrct = fs.existsSync(caminhoTsrct);
  add('video', 'tesseract', 'Tesseract (montagem de vídeo)', tsrct, tsrct ? '' : 'não achei em ' + caminhoTsrct, 'Rodar: node _fabrica/core/ferramentas.js (instala o Tesseract na versão mais nova)');
  // os modelos são arquivos grandes: um download que parou no meio deixa o arquivo com o nome certo e pela metade, então
  // vale o tamanho mínimo (o mesmo do ferramentas.js), não só existir
  const exeWhisper = fs.existsSync(caminho('whisper', doSistema));
  const mWhisper = tamanho(raiz, '08-FERRAMENTAS', 'whisper-cpp', 'modelos', 'ggml-large-v3-turbo-q5_0.bin');
  const whisper = exeWhisper && mWhisper >= 500e6;
  add('video', 'whisper', 'whisper (transcrição da fala)', whisper,
    !exeWhisper ? 'falta o programa' : mWhisper === null ? 'falta o modelo' : mWhisper < 500e6 ? `modelo incompleto (${Math.round(mWhisper / 1e6)} MB de ~570 MB)` : '',
    'Rodar: node _fabrica/core/ferramentas.js (instala o whisper.cpp e o modelo na versão mais nova)');
  const mRvm = tamanho(raiz, '08-FERRAMENTAS', 'rvm', 'rvm_mobilenetv3_fp32.onnx');
  add('video', 'rvm', 'Modelo da máscara da pessoa (RVM; só para texto atrás do corpo)', mRvm !== null && mRvm >= 10e6,
    mRvm !== null && mRvm < 10e6 ? `incompleto (${(mRvm / 1e6).toFixed(1)} MB de ~15 MB)` : '', 'Rodar: node _fabrica/core/ferramentas.js');
  // a máscara roda o modelo pela peça de recorte (onnxruntime-node): em 08-FERRAMENTAS/rvm/peca, só a versão deste
  // computador, ou em node_modules numa instalação antiga. A pasta existir não basta: ela precisa abrir.
  const onnx = conferirPeca(raiz);
  add('video', 'onnxruntime', 'Peça que recorta a pessoa do fundo (onnxruntime-node, roda o modelo da máscara)', onnx.ok, onnx.ok ? 'versão ' + onnx.versao : onnx.detalhe, 'Rodar: node _fabrica/core/ferramentas.js --so recorte');
  return itens;
}

module.exports = { conferir, versaoDe, maiorOuIgual, cascaSemTela };

if (require.main === module) {
  const itens = conferir();
  const faltaObrig = itens.filter((i) => i.grupo === 'obrigatorio' && !i.ok);
  if (args.includes('--json')) {
    console.log(JSON.stringify({ ok: faltaObrig.length === 0, sistema: process.platform, itens }, null, 2));
  } else {
    const nomes = { obrigatorio: 'Obrigatório', imagens: 'Para carrossel, posts e capas', video: 'Para Reels (vídeo)' };
    for (const g of Object.keys(nomes)) {
      console.log('\n' + nomes[g]);
      for (const i of itens.filter((x) => x.grupo === g)) console.log(`  ${i.ok ? 'OK    ' : 'FALTA '} ${i.nome}${i.detalhe ? ' (' + i.detalhe + ')' : ''}${i.ok ? '' : '  -> ' + i.comoResolver}`);
    }
    console.log(faltaObrig.length ? '\nRESULTADO: falta algo obrigatório.' : '\nRESULTADO: o obrigatório está completo.');
  }
  process.exit(faltaObrig.length ? 1 : 0);
}
