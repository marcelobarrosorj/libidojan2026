import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = 'C:\\libidojan2026';
const BRANCH_BOT = 'bot/sentinela-v9';
const INTERVALO_MIN = Number(process.env.SENTINELA_INTERVALO_MIN || 30);
const MODELO_IA = process.env.SENTINELA_MODEL || 'gemini-2.5-flash';
const PROD_URL = 'https://www.libidoapp.com.br';
const HEALTH_URL = 'https://www.libidoapp.com.br/api/health';
const MODO_UNICO = process.argv.includes('--once');
const LOG_FILE = path.join(ROOT, 'RELATORIO_SENTINELA_V9.log');
const MD_FILE = path.join(ROOT, 'RELATORIO_SENTINELA_V9.md');

const ARQUIVOS_PROTEGIDOS = [
  'backend/src/controllers/paymentController.ts',
  'backend/src/services/pagbank.ts',
  'src/services/auth.ts',
  'src/services/supabase.ts',
  'src/config/supabasePublic.ts',
  'package.json',
  'vercel.json',
  'vite.config.ts',
  'tsconfig.json'
];

function agoraStr() {
  return new Date().toLocaleString('pt-BR');
}

function log(msg) {
  const linha = `[${agoraStr()}] ${msg}`;
  console.log(linha);
  try { fs.appendFileSync(LOG_FILE, linha + '\n', 'utf8'); } catch {}
}

function runCmd(cmd, timeoutMs = 180000) {
  try {
    const out = execSync(cmd, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024
    });
    return { ok: true, out: out || '' };
  } catch (e) {
    const out = ((e.stdout || '') + '\n' + (e.stderr || '')).trim();
    return { ok: false, out };
  }
}

function lerChaveGemini() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  const arqKey = path.join(ROOT, 'tools', '.gemini-key');
  if (fs.existsSync(arqKey)) {
    return fs.readFileSync(arqKey, 'utf8').trim();
  }
  const arqEnv = path.join(ROOT, '.env');
  if (fs.existsSync(arqEnv)) {
    const m = fs.readFileSync(arqEnv, 'utf8').match(/^\s*GEMINI_API_KEY\s*=\s*(.+)$/m);
    if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
  }
  return '';
}

async function checarProducao() {
  const res = { siteOk: false, siteStatus: 0, apiOk: false, apiStatus: 0 };
  try {
    const r1 = await fetch(PROD_URL, { signal: AbortSignal.timeout(15000) });
    res.siteStatus = r1.status;
    res.siteOk = r1.ok;
  } catch {}
  try {
    const r2 = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(15000) });
    res.apiStatus = r2.status;
    if (r2.ok) {
      const j = await r2.json().catch(() => ({}));
      res.apiOk = Boolean(j && j.status === 'ok');
    }
  } catch {}
  return res;
}

function listarCodigoSrc(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      if (['node_modules', 'dist', 'tests', 'backups'].includes(item.name)) continue;
      listarCodigoSrc(full, acc);
    } else if (/\.(ts|tsx|js|jsx)$/.test(item.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function auditoriaEstatica() {
  const achados = [];
  const arquivos = listarCodigoSrc(path.join(ROOT, 'src'));
  for (const full of arquivos) {
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    const txt = fs.readFileSync(full, 'utf8');

    if (/Ãƒ|Ã¢â‚¬|Ã‚Â/.test(txt)) {
      achados.push({ arquivo: rel, tipo: 'MOJIBAKE', detalhe: 'Texto com acentuacao corrompida (encoding).' });
    }
    if (rel !== 'src/services/supabase.ts' && /createClient\s*\(/.test(txt)) {
      achados.push({ arquivo: rel, tipo: 'SUPABASE_AVULSO', detalhe: 'Uso de createClient fora de src/services/supabase.ts.' });
    }
    if (/window\.prompt\s*\(/.test(txt)) {
      achados.push({ arquivo: rel, tipo: 'UX_PROMPT', detalhe: 'Uso de window.prompt() nativo (ruim no celular/PWA).' });
    }
  }
  return achados;
}

function rodarPorteiras() {
  const tsc = runCmd('npx tsc --noEmit');
  const errosTsc = tsc.out
    .split(/\r?\n/)
    .filter((l) => /^(src|backend)[/\\].*error TS/.test(l));

  const vitest = runCmd('npm test');
  const build = runCmd('npm run build');

  return {
    tscOk: errosTsc.length === 0,
    errosTsc,
    vitestOk: vitest.ok,
    vitestOut: vitest.out.slice(-1500),
    buildOk: build.ok,
    buildOut: build.out.slice(-1500)
  };
}

function arquivoProtegido(relPath) {
  const norm = relPath.replace(/\\/g, '/');
  if (norm.startsWith('tools/') || norm.startsWith('.env') || norm.startsWith('sql/')) return true;
  return ARQUIVOS_PROTEGIDOS.includes(norm);
}

async function pedirCorrecaoIA(apiKey, relPath, conteudoAtual, descricaoErro) {
  const prompt = [
    'Voce e um engenheiro senior TypeScript/React corrigindo UM problema especifico.',
    'REGRAS ESTRITAS:',
    '1. Faca a menor alteracao possivel para corrigir APENAS o problema relatado.',
    '2. NAO apague funcionalidades existentes, NAO mude layout fora do necessario.',
    '3. Mantenha acentuacao UTF-8 limpa em portugues (sem Mojibake).',
    '4. Retorne APENAS o codigo completo do arquivo corrigido dentro de um unico bloco ```tsx ou ```ts, sem texto extra.',
    '',
    `ARQUIVO: ${relPath}`,
    `PROBLEMA DETECTADO: ${descricaoErro}`,
    '',
    'CODIGO ATUAL:',
    '```',
    conteudoAtual,
    '```'
  ].join('\n');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_IA}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1 }
    }),
    signal: AbortSignal.timeout(90000)
  });

  if (!resp.ok) {
    throw new Error(`API Gemini retornou HTTP ${resp.status}`);
  }
  const data = await resp.json();
  const texto = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const m = texto.match(/```[a-zA-Z]*\r?\n([\s\S]*?)```/);
  if (!m) throw new Error('Resposta da IA nao trouxe bloco de codigo valido.');
  return m[1];
}

function validarDiffSeguro(antigo, novo) {
  if (!novo || novo.trim().length < 50) return 'Arquivo retornado muito curto ou vazio.';
  if (/Ãƒ|Ã¢â‚¬|Ã‚Â/.test(novo)) return 'Codigo proposto contem Mojibake.';
  const lAnt = antigo.split(/\r?\n/);
  const lNov = novo.split(/\r?\n/);
  if (lNov.length < lAnt.length * 0.7) return 'IA removeu mais de 30% das linhas do arquivo.';

  let alteradas = 0;
  const max = Math.max(lAnt.length, lNov.length);
  for (let i = 0; i < max; i++) {
    if ((lAnt[i] || '') !== (lNov[i] || '')) alteradas++;
  }
  if (alteradas === 0) return 'Nenhuma alteracao real produzida.';
  if (lAnt.length > 40 && alteradas / lAnt.length > 0.35) {
    return `Alteracao grande demais (${alteradas}/${lAnt.length} linhas) - bloqueado por seguranca.`;
  }
  return null;
}

async function tentarCorrecaoSegura(alvo, apiKey) {
  if (!apiKey) return { aplicada: false, motivo: 'Sem chave Gemini (modo somente auditoria).' };
  if (arquivoProtegido(alvo.arquivo)) return { aplicada: false, motivo: `Arquivo protegido: ${alvo.arquivo}` };

  const branchAtual = runCmd('git rev-parse --abbrev-ref HEAD').out.trim();
  if (branchAtual !== 'main') {
    return { aplicada: false, motivo: `Repositorio esta na branch ${branchAtual} (nao na main). Pulando edicao.` };
  }
  const statusLimpo = runCmd('git status --porcelain').out.trim() === '';
  if (!statusLimpo) {
    return { aplicada: false, motivo: 'Existem alteracoes locais nao salvas. Pulando edicao para nao interferir.' };
  }

  const fullPath = path.join(ROOT, alvo.arquivo);
  if (!fs.existsSync(fullPath)) return { aplicada: false, motivo: 'Arquivo nao encontrado.' };

  const original = fs.readFileSync(fullPath, 'utf8');
  let proposto = '';
  try {
    log(`Consultando IA para corrigir ${alvo.arquivo} (${alvo.tipo})...`);
    proposto = await pedirCorrecaoIA(apiKey, alvo.arquivo, original, alvo.detalhe);
  } catch (e) {
    return { aplicada: false, motivo: 'Falha na IA: ' + e.message };
  }

  const motivoRejeicao = validarDiffSeguro(original, proposto);
  if (motivoRejeicao) {
    return { aplicada: false, motivo: 'Trava de seguranca: ' + motivoRejeicao };
  }

  const existeBranch = runCmd(`git show-ref --verify --quiet refs/heads/${BRANCH_BOT}`).ok;
  const entrou = existeBranch
    ? runCmd(`git checkout ${BRANCH_BOT}`)
    : runCmd(`git checkout -b ${BRANCH_BOT}`);

  if (!entrou.ok) {
    return { aplicada: false, motivo: 'Nao foi possivel abrir a branch isolada.' };
  }

  try {
    if (existeBranch) {
      const m = runCmd('git merge main --no-edit');
      if (!m.ok) {
        runCmd('git merge --abort');
        return { aplicada: false, motivo: 'Conflito ao sincronizar branch do robo com main.' };
      }
    }

    fs.writeFileSync(fullPath, proposto, 'utf8');
    log('Validando correcao nas 3 porteiras (TSC + Vitest + Build)...');
    const gate = rodarPorteiras();

    if (!gate.tscOk || !gate.vitestOk || !gate.buildOk) {
      runCmd('git checkout -- .');
      return {
        aplicada: false,
        motivo: `Rollback automatico: TSC=${gate.tscOk} Vitest=${gate.vitestOk} Build=${gate.buildOk}`
      };
    }

    runCmd(`git add -- "${alvo.arquivo}"`);
    const msgCommit = `bot(sentinela-v9): corrige ${alvo.tipo.toLowerCase()} em ${path.basename(alvo.arquivo)}`;
    const cm = runCmd(`git commit -m "${msgCommit}"`);
    if (!cm.ok) {
      runCmd('git checkout -- .');
      return { aplicada: false, motivo: 'Falha ao commitar na branch do robo.' };
    }

    return { aplicada: true, motivo: `Salvo com seguranca na branch ${BRANCH_BOT} (${msgCommit})` };
  } finally {
    runCmd('git checkout main');
  }
}

function gravarRelatorio(dados) {
  const linhas = [
    '# Relatorio Sentinela v9 Seguro',
    '',
    `- **Ultima execucao:** ${agoraStr()}`,
    `- **Site Producao (${PROD_URL}):** ${dados.prod.siteOk ? 'ONLINE (HTTP ' + dados.prod.siteStatus + ')' : 'ALERTA (HTTP ' + dados.prod.siteStatus + ')'}`,
    `- **API Health (${HEALTH_URL}):** ${dados.prod.apiOk ? 'OK (HTTP ' + dados.prod.apiStatus + ')' : 'ALERTA (HTTP ' + dados.prod.apiStatus + ')'}`,
    `- **TypeScript (tsc):** ${dados.gates.tscOk ? 'OK (0 erros)' : 'ERRO (' + dados.gates.errosTsc.length + ' erros)'}`,
    `- **Testes (Vitest):** ${dados.gates.vitestOk ? 'OK' : 'FALHOU'}`,
    `- **Build (Vite + Server):** ${dados.gates.buildOk ? 'OK' : 'FALHOU'}`,
    `- **Achados de auditoria:** ${dados.achados.length}`,
    `- **Acao de correcao:** ${dados.correcao.motivo}`,
    ''
  ];

  if (dados.gates.errosTsc.length > 0) {
    linhas.push('## Erros de TypeScript');
    for (const e of dados.gates.errosTsc.slice(0, 15)) linhas.push('- `' + e + '`');
    linhas.push('');
  }

  if (dados.achados.length > 0) {
    linhas.push('## Itens encontrados na auditoria estatica');
    for (const a of dados.achados.slice(0, 20)) {
      linhas.push(`- **${a.tipo}** em \`${a.arquivo}\`: ${a.detalhe}`);
    }
    linhas.push('');
  }

  const commitsPendentes = runCmd(`git log main..${BRANCH_BOT} --oneline`).out.trim();
  linhas.push('## Melhorias prontas aguardando sua aprovacao');
  if (commitsPendentes) {
    for (const c of commitsPendentes.split(/\r?\n/)) linhas.push('- ' + c);
    linhas.push('', 'Para revisar e publicar na Vercel, rode: `powershell -ExecutionPolicy Bypass -File C:\\libidojan2026\\tools\\aprovar-melhorias-v9.ps1`');
  } else {
    linhas.push('- Nenhuma correcao pendente na branch `' + BRANCH_BOT + '`.');
  }

  fs.writeFileSync(MD_FILE, linhas.join('\n') + '\n', 'utf8');
}

async function executarCiclo() {
  log('--- Iniciando ciclo de auditoria e testes ---');
  const prod = await checarProducao();
  log(`Producao: site=${prod.siteOk ? 'OK' : 'ERRO'} (${prod.siteStatus}) | api=${prod.apiOk ? 'OK' : 'ERRO'} (${prod.apiStatus})`);

  const gates = rodarPorteiras();
  log(`Porteiras: TSC=${gates.tscOk ? 'OK' : 'ERRO'} | Vitest=${gates.vitestOk ? 'OK' : 'ERRO'} | Build=${gates.buildOk ? 'OK' : 'ERRO'}`);

  const achados = auditoriaEstatica();
  log(`Auditoria estatica: ${achados.length} item(ns) encontrado(s).`);

  let alvo = null;
  if (!gates.tscOk && gates.errosTsc.length > 0) {
    const m = gates.errosTsc[0].match(/^((?:src|backend)[/\\][^(]+)\(/);
    if (m) {
      alvo = {
        arquivo: m[1].replace(/\\/g, '/'),
        tipo: 'TYPESCRIPT',
        detalhe: gates.errosTsc.slice(0, 5).join('\n')
      };
    }
  } else if (achados.length > 0) {
    alvo = achados.find((a) => !arquivoProtegido(a.arquivo)) || null;
  }

  let correcao = { aplicada: false, motivo: 'Tudo limpo ou nenhuma acao automatica necessaria.' };
  if (alvo) {
    const apiKey = lerChaveGemini();
    correcao = await tentarCorrecaoSegura(alvo, apiKey);
    log(`Correcao: ${correcao.motivo}`);
  }

  gravarRelatorio({ prod, gates, achados, correcao });
  log(`Relatorio atualizado em ${MD_FILE}`);
}

async function main() {
  log('=== SENTINELA v9 SEGURO INICIADO ===');
  if (MODO_UNICO) {
    await executarCiclo();
    return;
  }
  while (true) {
    try {
      await executarCiclo();
    } catch (e) {
      log('ERRO inesperado no ciclo: ' + (e?.message || e));
    }
    log(`Aguardando ${INTERVALO_MIN} minutos para o proximo ciclo...`);
    await new Promise((r) => setTimeout(r, INTERVALO_MIN * 60 * 1000));
  }
}

void main();