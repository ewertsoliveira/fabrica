// A peça que recorta a pessoa do fundo do vídeo (onnxruntime-node), usada pela máscara do texto atrás do corpo.
// O pacote oficial traz a peça de todos os sistemas juntos (Windows, Mac e Linux, uns 93 MB para baixar e 258 MB abertos).
// Aqui a Fábrica baixa só a deste computador, de um pacote próprio por sistema (o endereço e a conferência de cada um
// estão em 08-FERRAMENTAS/rvm/recorte.json), e guarda em 08-FERRAMENTAS/rvm/peca.
// Se esse pacote não puder ser baixado (sem o pacote deste sistema, sem internet no endereço, conferência que não bate),
// baixa o pacote oficial inteiro do npm e guarda só a parte deste computador: o download fica maior, o espaço não.
// Instalação antiga (a peça em node_modules na raiz) continua funcionando: o lugar novo é procurado primeiro.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '..', '..');
const PASTA = (raiz = RAIZ) => path.join(raiz, '08-FERRAMENTAS', 'rvm', 'peca');
const ARQ_CONF = (raiz = RAIZ) => path.join(raiz, '08-FERRAMENTAS', 'rvm', 'recorte.json');

/** O recorte.json: { versao, endereco, pacotes: { "<sistema>-<processador>": { arquivo, sha256, bytes } } }. */
function lerConf(raiz = RAIZ) {
  try { return JSON.parse(fs.readFileSync(ARQ_CONF(raiz), 'utf8')); } catch { return { versao: null, endereco: null, pacotes: {} }; }
}
/** "win32-x64", "darwin-arm64"...: o sistema e o processador do Node que vai carregar a peça (num Mac de chip Apple com
 *  Node de Intel, é a x64). */
const chave = (plataforma = process.platform, arq = process.arch) => `${plataforma}-${arq}`;
/** Onde procurar a peça: a pasta própria primeiro, depois a raiz (instalação antiga, com a peça em node_modules). */
const lugares = (raiz = RAIZ) => [PASTA(raiz), raiz];
/** O caminho que o require usa para abrir a peça (lança erro se ela não estiver em nenhum lugar). */
const resolverPeca = (raiz = RAIZ) => require.resolve('onnxruntime-node', { paths: lugares(raiz) });

/**
 * A peça abre neste computador? Roda num processo à parte (abrir a peça no processo principal prende os arquivos dela no
 * Windows e impediria trocá-la). Devolve { ok, versao, onde, detalhe }. A pasta existir não basta: num Mac Intel a
 * versão errada não traz o programa.
 */
function conferirPeca(raiz = RAIZ, dirs = lugares(raiz)) {
  const codigo = [
    "const path = require('path');",
    "const r = require.resolve('onnxruntime-node', { paths: JSON.parse(process.argv[1]) });",
    'require(r);',
    "const pj = require(path.join(path.dirname(path.dirname(r)), 'package.json'));",
    'console.log(JSON.stringify({ versao: pj.version, onde: r }));',
  ].join('\n');
  const r = spawnSync(process.execPath, ['-e', codigo, JSON.stringify(dirs)], { cwd: os.tmpdir(), encoding: 'utf8', timeout: 120000 });
  if (r.status === 0) {
    try { const j = JSON.parse(String(r.stdout).trim().split(/\r?\n/).pop()); return { ok: true, versao: j.versao, onde: j.onde, detalhe: '' }; } catch { /* saída ilegível */ }
  }
  const msg = String(r.stderr || r.stdout || (r.error && r.error.message) || 'não abriu').split(/\r?\n/).find((l) => /Error|Cannot|não/.test(l)) || 'não abriu';
  return { ok: false, versao: null, onde: null, detalhe: /Cannot find module 'onnxruntime-node'/.test(msg) ? 'não instalada' : msg.trim().slice(0, 160) };
}

// ---------- montar a peça a partir do pacote oficial do npm (o caminho de reserva e o do empacotamento) ----------

/** O tar do sistema: no Windows, o que vem com ele (o do Git Bash entende "C:" como endereço de rede). */
const tarDoSistema = () => (process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar');
function rodar(cmd, args, cwd, shell = false) {
  const r = shell
    ? spawnSync([cmd, ...args].join(' '), { cwd, encoding: 'utf8', shell: true, timeout: 20 * 60 * 1000, maxBuffer: 1 << 26 })
    : spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 20 * 60 * 1000, maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${path.basename(cmd)} falhou: ${String(r.stderr || r.stdout || (r.error && r.error.message) || '').trim().split(/\r?\n/).slice(-2).join(' | ')}`);
  return String(r.stdout || '');
}

/**
 * Baixa do npm o pacote oficial (onnxruntime-node e onnxruntime-common da `versao`) para `tmp` e monta em
 * `destino/node_modules` só o que a peça usa neste sistema: o package.json, o dist/ e bin/napi-v6/<sistema>/<processador>.
 */
function montarDoNpm({ versao, plataforma = process.platform, arq = process.arch, destino, tmp }) {
  if (!versao) throw new Error('não sei qual versão da peça baixar (falta 08-FERRAMENTAS/rvm/recorte.json)');
  const baixados = path.join(tmp, 'npm');
  fs.mkdirSync(baixados, { recursive: true });
  // o empacotamento monta vários sistemas seguidos: o que já foi baixado nesta pasta não baixa de novo
  let tgz = fs.readdirSync(baixados).filter((n) => /\.tgz$/.test(n));
  if (tgz.length < 2) {
    // o npm do Windows é um .cmd: vai pelo shell
    const saida = rodar('npm', ['pack', `onnxruntime-node@${versao}`, `onnxruntime-common@${versao}`, '--silent'], baixados, true);
    tgz = saida.split(/\r?\n/).map((l) => l.trim()).filter((l) => /\.tgz$/.test(l));
  }
  const achar = (nome) => tgz.find((t) => t.startsWith(nome + '-' + versao));
  const doNode = achar('onnxruntime-node');
  const doCommon = achar('onnxruntime-common');
  if (!doNode || !doCommon) throw new Error('o npm não entregou os dois pacotes da peça: ' + tgz.join(', '));
  const binario = `package/bin/napi-v6/${plataforma}/${arq}`;
  const montar = (arquivo, nome, partes) => {
    const aberto = path.join(baixados, nome + '-' + chave(plataforma, arq));
    fs.rmSync(aberto, { recursive: true, force: true });
    fs.mkdirSync(aberto, { recursive: true });
    // caminhos relativos e cwd na pasta: nenhum tar se confunde com a letra do disco
    rodar(tarDoSistema(), ['-xzf', path.join('..', arquivo), ...partes], aberto);
    const alvo = path.join(destino, 'node_modules', nome);
    fs.mkdirSync(path.dirname(alvo), { recursive: true });
    fs.cpSync(path.join(aberto, 'package'), alvo, { recursive: true });
    return alvo;
  };
  const alvoNode = montar(doNode, 'onnxruntime-node', ['package/package.json', 'package/dist', binario]);
  if (!fs.existsSync(path.join(alvoNode, 'bin', 'napi-v6', plataforma, arq))) throw new Error(`o pacote oficial ${versao} não traz a peça para ${chave(plataforma, arq)}`);
  montar(doCommon, 'onnxruntime-common', ['package/package.json', 'package/dist']);
  // sem os mapas de depuração e as descrições de tipos (só servem para quem programa a peça)
  const enxugar = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) enxugar(p);
      else if (/\.(map|d\.ts)$/.test(e.name)) fs.rmSync(p, { force: true });
    }
  };
  enxugar(path.join(destino, 'node_modules'));
}

// ---------- instalar ----------

/** Põe a pasta montada no lugar da peça. Pasta temporária noutro disco não pode ser só renomeada (EXDEV): copia. */
function porNoLugar(montada, destino) {
  fs.rmSync(destino, { recursive: true, force: true, maxRetries: 3 });
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  try { fs.renameSync(montada, destino); } catch (e) {
    if (e.code !== 'EXDEV' && e.code !== 'EPERM') throw e;
    fs.cpSync(montada, destino, { recursive: true });
  }
}

/**
 * Instala a peça deste computador em 08-FERRAMENTAS/rvm/peca. Tenta o pacote só deste sistema; se não der, monta a
 * partir do pacote oficial do npm. Só troca a peça em uso depois de a nova abrir neste computador.
 * `dep` troca as partes de fora nos testes: baixarConferido, descompactar, montarDoNpm, conferirPeca, log.
 * Devolve { origem: 'pacote' | 'npm', versao, aviso }.
 */
async function instalarPeca({ raiz = RAIZ, plataforma = process.platform, arq = process.arch, conf = lerConf(raiz), dep = {} } = {}) {
  const d = {
    baixarConferido: (...a) => require('./rede').baixarConferido(...a),
    descompactar: (...a) => require('./ferramentas').descompactar(...a),
    montarDoNpm,
    conferirPeca,
    log: console.log,
    ...dep,
  };
  const k = chave(plataforma, arq);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fabrica-recorte-'));
  try {
    const montada = path.join(tmp, 'peca');
    let origem = null, aviso = '';
    const pac = (conf.pacotes || {})[k];
    if (pac && pac.arquivo && pac.sha256 && conf.endereco) {
      try {
        const zip = path.join(tmp, pac.arquivo);
        await d.baixarConferido(conf.endereco.replace(/\/?$/, '/') + pac.arquivo, zip, pac.sha256, 'peça de recorte deste computador');
        d.descompactar(zip, montada);
        fs.rmSync(zip, { force: true });
        if (!fs.existsSync(path.join(montada, 'node_modules', 'onnxruntime-node', 'package.json'))) throw new Error('o pacote veio sem a peça');
        origem = 'pacote';
      } catch (e) {
        aviso = `não consegui o pacote só deste computador (${e.message}); baixei o pacote completo e guardei só a parte deste computador`;
        fs.rmSync(montada, { recursive: true, force: true });
      }
    } else {
      aviso = `não há pacote só para ${k}; baixei o pacote completo e guardei só a parte deste computador`;
    }
    if (!origem) {
      d.montarDoNpm({ versao: conf.versao, plataforma, arq, destino: montada, tmp });
      origem = 'npm';
    }
    fs.writeFileSync(path.join(montada, 'versao.json'), JSON.stringify({ versao: conf.versao, sistema: k, origem, instaladaEm: new Date().toISOString() }, null, 2));
    const c = d.conferirPeca(raiz, [montada]);
    if (!c.ok) throw new Error('a peça baixada não abriu neste computador: ' + c.detalhe);
    porNoLugar(montada, PASTA(raiz));
    return { origem, versao: conf.versao, aviso };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

module.exports = { PASTA, ARQ_CONF, lerConf, chave, lugares, resolverPeca, conferirPeca, montarDoNpm, instalarPeca, porNoLugar, tarDoSistema };
