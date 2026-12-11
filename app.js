'use strict';

/* ---------- Dados fixos ---------- */
const CATEGORIAS = {
  'Entradas': [],
  'Sopas': [],
  'Carne': ['Vaca', 'Porco', 'Frango', 'Peru', 'Borrego', 'Cabrito', 'Caça', 'Mista'],
  'Peixe': ['Bacalhau', 'Salmão', 'Atum', 'Peixe branco', 'Outro'],
  'Marisco': ['Camarão', 'Polvo', 'Lula', 'Bivalves', 'Outro'],
  'Massas e arroz': [],
  'Vegetariano': [],
  'Acompanhamentos': [],
  'Sobremesas': [],
  'Pão e massas': [],
  'Bebidas': [],
  'Por classificar': [],
};
const ICONE = {
  'Entradas': '🥗', 'Sopas': '🍲', 'Carne': '🥩', 'Peixe': '🐟', 'Marisco': '🦐', 'Massas e arroz': '🍝',
  'Vegetariano': '🥦', 'Acompanhamentos': '🍟', 'Sobremesas': '🍰', 'Pão e massas': '🥖', 'Bebidas': '🍹', 'Por classificar': '🍽',
};
const ESTADOS = { pendente: 'Por completar', rascunho: 'Rascunho', revista: 'Revista' };

/* ---------- Utilitários ---------- */
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  return el;
}
const $view = () => document.getElementById('view');
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const linhas = (t) => String(t || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return true; } catch (_) { /* tenta o método antigo */ }
  const ta = h('textarea', { style: 'position:fixed;opacity:0' });
  ta.value = texto;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
  ta.remove();
  return ok;
}

/* ---------- Armazenamento (IndexedDB, funciona offline) ---------- */
const DB = (() => {
  let db;
  const abrir = () => new Promise((res, rej) => {
    const r = indexedDB.open('receitas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('receitas', { keyPath: 'id' });
    r.onsuccess = () => { db = r.result; res(); };
    r.onerror = () => rej(r.error);
  });
  const tx = (modo, fn) => new Promise((res, rej) => {
    const t = db.transaction('receitas', modo);
    const req = fn(t.objectStore('receitas'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
  return {
    abrir,
    todas: () => tx('readonly', (s) => s.getAll()),
    gravar: (r) => tx('readwrite', (s) => s.put(r)),
    apagar: (id) => tx('readwrite', (s) => s.delete(id)),
  };
})();

let receitas = [];
const porId = (id) => receitas.find((r) => r.id === id);
async function recarregar() { receitas = await DB.todas(); }

function novaReceita(extra) {
  const agora = new Date().toISOString();
  return Object.assign({
    id: uid(), titulo: '', resumo: '', categoria: 'Por classificar', subcategoria: '', etiquetas: [],
    porcoes: '', tempo: '', ingredientes: [], passos: [], notas: '', imagem: '',
    fonte: { plataforma: '', url: '', legenda: '' },
    estado: 'pendente', favorita: false, criadoEm: agora, atualizadoEm: agora,
  }, extra || {});
}

// Aceita uma receita vinda de ficheiro ou de JSON colado e devolve um registo válido.
function sanear(o) {
  const lista = (v) => (Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : linhas(v));
  const cat = Object.prototype.hasOwnProperty.call(CATEGORIAS, o.categoria) ? o.categoria : 'Por classificar';
  const fonte = o.fonte && typeof o.fonte === 'object' ? o.fonte : {};
  const url = String(fonte.url || o.url || '');
  const r = novaReceita({
    id: typeof o.id === 'string' && o.id ? o.id : uid(),
    titulo: String(o.titulo || ''), resumo: String(o.resumo || '').slice(0, 200),
    categoria: cat, subcategoria: CATEGORIAS[cat].includes(o.subcategoria) ? o.subcategoria : '',
    etiquetas: Array.isArray(o.etiquetas) ? o.etiquetas.map(String) : [],
    porcoes: String(o.porcoes || ''), tempo: String(o.tempo || ''),
    ingredientes: lista(o.ingredientes), passos: lista(o.passos), notas: String(o.notas || ''),
    imagem: typeof o.imagem === 'string' && o.imagem.startsWith('data:image/') ? o.imagem : '',
    fonte: { plataforma: plataforma(url) || String(fonte.plataforma || ''), url, legenda: String(fonte.legenda || '') },
    estado: ESTADOS[o.estado] ? o.estado : 'rascunho', favorita: !!o.favorita,
  });
  if (!r.ingredientes.length && !r.passos.length) r.estado = 'pendente';
  return r;
}

/* ---------- Ligações e vídeo incorporado ---------- */
const HOSTS = { 'instagram.com': 'Instagram', 'tiktok.com': 'TikTok', 'facebook.com': 'Facebook', 'fb.watch': 'Facebook', 'fb.com': 'Facebook', 'fb.me': 'Facebook', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube' };
function plataforma(url) {
  try {
    const host = new URL(url).hostname.replace(/^(www|m|vm|vt|web)\./, '');
    const k = Object.keys(HOSTS).find((d) => host === d || host.endsWith('.' + d));
    return k ? HOSTS[k] : '';
  } catch (_) { return ''; }
}
function canonico(url) {
  try {
    const u = new URL(url);
    const p = plataforma(url);
    if (p === 'Instagram' || p === 'TikTok') return (u.origin + u.pathname).replace(/\/+$/, '');
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|igsh|si$)/.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch (_) { return url; }
}
function extrairLinks(texto) {
  const achados = String(texto).match(/https?:\/\/[^\s"'<>\\]+/g) || [];
  const vistos = new Set();
  for (let l of achados) {
    l = l.replace(/[),.;\]}]+$/, '');
    if (plataforma(l)) vistos.add(canonico(l));
  }
  return [...vistos];
}
function incorporar(url) {
  try {
    const u = new URL(url);
    const p = plataforma(url);
    if (p === 'Instagram') {
      const m = u.pathname.match(/\/(p|reel|reels|tv)\/([\w-]+)/);
      if (m) return { src: `https://www.instagram.com/${m[1] === 'reels' ? 'reel' : m[1]}/${m[2]}/embed`, forma: 'portrait' };
    } else if (p === 'TikTok') {
      const m = u.pathname.match(/\/video\/(\d+)/);
      if (m) return { src: `https://www.tiktok.com/embed/v2/${m[1]}`, forma: 'portrait' };
    } else if (p === 'Facebook') {
      return { src: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`, forma: 'landscape' };
    } else if (p === 'YouTube') {
      const id = u.searchParams.get('v') || (u.hostname === 'youtu.be' ? u.pathname.slice(1) : (u.pathname.match(/\/shorts\/([\w-]+)/) || [])[1]);
      if (id) return { src: `https://www.youtube.com/embed/${id}`, forma: u.pathname.includes('/shorts/') ? 'portrait' : 'landscape' };
    }
  } catch (_) { /* sem incorporação */ }
  return null;
}

/* ---------- Componentes ---------- */
function cartao(r) {
  const thumb = r.imagem ? h('img', { src: r.imagem, alt: '', loading: 'lazy' }) : h('div', { class: 'ph' }, ICONE[r.categoria] || '🍽');
  return h('a', { class: 'card', href: '#/receita/' + r.id },
    h('div', { class: 'thumb' }, thumb,
      r.estado === 'pendente' ? h('span', { class: 'badge' }, 'Por completar') : null,
      r.favorita ? h('span', { class: 'fav' }, '★') : null),
    h('div', { class: 'meta' },
      h('div', { class: 't' }, r.titulo || 'Sem título'),
      h('div', { class: 's' }, r.resumo || [r.categoria, r.subcategoria].filter(Boolean).join(' · '))));
}
function selectCategorias(valor, comTodas) {
  const s = h('select', {}, comTodas ? h('option', { value: '' }, 'Todas as categorias') : null,
    Object.keys(CATEGORIAS).map((c) => h('option', { value: c }, c)));
  s.value = valor || '';
  return s;
}
function cabecalho(titulo, ...acoes) {
  return h('div', { class: 'btns', style: 'justify-content:space-between;align-items:center' }, h('h1', { style: 'margin:0' }, titulo), h('div', { class: 'btns', style: 'margin:0' }, acoes));
}
function vazio(msg) {
  return h('div', { class: 'empty' }, h('p', {}, msg),
    h('div', { class: 'btns', style: 'justify-content:center' },
      h('a', { class: 'btn primary', href: '#/importar' }, 'Importar links'),
      h('a', { class: 'btn', href: '#/editar/novo' }, 'Nova receita')));
}

/* ---------- Ecrãs ---------- */
function vInicio(v) {
  v.append(h('h1', {}, 'As minhas receitas'));
  if (!receitas.length) { v.append(vazio('Ainda não tens receitas. Importa links dos teus vídeos ou cria uma receita à mão.')); return; }
  const fila = (titulo, lista, link) => {
    if (!lista.length) return;
    v.append(h('section', { class: 'row-wrap' },
      h('h2', {}, link ? h('a', { href: link }, titulo + ' ›') : titulo), h('div', { class: 'row' }, lista.map(cartao))));
  };
  const porData = [...receitas].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  fila('Recentes', porData.slice(0, 12));
  fila('Favoritas', receitas.filter((r) => r.favorita));
  fila('Por completar', receitas.filter((r) => r.estado === 'pendente').slice(0, 12), '#/pendentes');
  for (const c of Object.keys(CATEGORIAS)) {
    const l = receitas.filter((r) => r.categoria === c).sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt'));
    fila(c, l, '#/explorar?c=' + encodeURIComponent(c));
  }
}

const filtros = { q: '', c: '', e: '', modo: 'grelha' };
function vExplorar(v, params) {
  if (params.has('c')) { filtros.c = params.get('c'); filtros.e = ''; }
  const q = h('input', { type: 'search', placeholder: 'Pesquisar por título, ingrediente ou etiqueta', value: filtros.q });
  const c = selectCategorias(filtros.c, true);
  const e = h('select', {}, h('option', { value: '' }, 'Todos os estados'), Object.entries(ESTADOS).map(([k, t]) => h('option', { value: k }, t)));
  e.value = filtros.e;
  const modo = h('button', { class: 'btn', type: 'button' }, filtros.modo === 'grelha' ? 'Ver lista' : 'Ver grelha');
  const out = h('div');
  const desenhar = () => {
    const t = norm(filtros.q);
    const l = receitas.filter((r) =>
      (!filtros.c || r.categoria === filtros.c) && (!filtros.e || r.estado === filtros.e) &&
      (!t || norm([r.titulo, r.resumo, r.subcategoria, r.etiquetas.join(' '), r.ingredientes.join(' ')].join(' ')).includes(t)))
      .sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt'));
    out.replaceChildren(l.length
      ? h('div', { class: filtros.modo === 'grelha' ? 'grid' : 'list' }, l.map(cartao))
      : h('div', { class: 'empty' }, receitas.length ? 'Nenhuma receita corresponde aos filtros.' : 'Ainda não há receitas.'));
    modo.textContent = filtros.modo === 'grelha' ? 'Ver lista' : 'Ver grelha';
  };
  q.addEventListener('input', () => { filtros.q = q.value; desenhar(); });
  c.addEventListener('change', () => { filtros.c = c.value; desenhar(); });
  e.addEventListener('change', () => { filtros.e = e.value; desenhar(); });
  modo.addEventListener('click', () => { filtros.modo = filtros.modo === 'grelha' ? 'lista' : 'grelha'; desenhar(); });
  v.append(h('h1', {}, 'Explorar'), h('div', { class: 'filters' }, q, c, e, modo), out);
  desenhar();
}

function vPendentes(v) {
  const l = receitas.filter((r) => r.estado === 'pendente').sort((a, b) => a.categoria.localeCompare(b.categoria, 'pt'));
  v.append(h('h1', {}, 'Por completar'),
    h('p', { class: 'muted' }, 'Vídeos importados que ainda não têm receita. Abre um, vê o vídeo e preenche os ingredientes e os passos.'),
    l.length ? h('div', { class: 'list' }, l.map(cartao)) : h('div', { class: 'empty' }, 'Não há receitas por completar.'));
}

function vReceita(v, id) {
  const r = porId(id);
  if (!r) { v.append(h('div', { class: 'empty' }, 'Receita não encontrada.', h('div', { class: 'btns', style: 'justify-content:center' }, h('a', { class: 'btn', href: '#/' }, 'Voltar ao início')))); return; }
  const emb = r.fonte.url ? incorporar(r.fonte.url) : null;
  const media = h('div', { class: 'media' },
    emb ? h('div', { class: 'video ' + emb.forma }, h('iframe', { src: emb.src, title: 'Vídeo da receita', loading: 'lazy', allowfullscreen: true, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerpolicy: 'strict-origin-when-cross-origin' }))
      : (r.imagem ? h('img', { class: 'cover', src: r.imagem, alt: r.titulo }) : null),
    h('div', { class: 'offline-note' }, 'Sem ligação à internet: o vídeo não carrega, mas a receita está disponível.'),
    h('div', { class: 'btns' },
      r.fonte.url ? h('a', { class: 'btn small', href: r.fonte.url, target: '_blank', rel: 'noopener' }, 'Abrir no ' + (r.fonte.plataforma || 'original')) : null));
  if (r.fonte.url && !emb) media.insertBefore(h('p', { class: 'muted' }, 'Este link não permite ver o vídeo dentro da app. Usa o botão para o abrir no original.'), media.querySelector('.offline-note'));

  const irmas = receitas.filter((x) => x.categoria === r.categoria).sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt'));
  const i = irmas.findIndex((x) => x.id === r.id);
  const ant = irmas[(i - 1 + irmas.length) % irmas.length];
  const seg = irmas[(i + 1) % irmas.length];

  const info = h('div', { class: 'info' },
    h('h1', {}, r.titulo || 'Sem título'),
    r.resumo ? h('p', { class: 'muted' }, r.resumo) : null,
    h('div', { class: 'chips' },
      h('span', { class: 'chip' }, [r.categoria, r.subcategoria].filter(Boolean).join(' · ')),
      r.porcoes ? h('span', { class: 'chip' }, r.porcoes + ' porções') : null,
      r.tempo ? h('span', { class: 'chip' }, r.tempo + ' min') : null,
      r.fonte.plataforma ? h('span', { class: 'chip' }, r.fonte.plataforma) : null,
      r.etiquetas.map((t) => h('span', { class: 'chip' }, '#' + t))),
    h('div', { class: 'btns' },
      h('button', { class: 'btn small', type: 'button', onclick: async () => { r.favorita = !r.favorita; await DB.gravar(r); route(); } }, r.favorita ? '★ Favorita' : '☆ Favorita'),
      h('a', { class: 'btn small', href: '#/editar/' + r.id }, 'Editar'),
      r.passos.length ? h('a', { class: 'btn small primary', href: '#/cozinha/' + r.id }, 'Modo cozinha') : null),
    r.estado === 'pendente' ? h('div', { class: 'panel' }, 'Esta receita ainda não tem ingredientes nem passos. Vê o vídeo e carrega em Editar para a completar.') : null,
    r.ingredientes.length ? [h('h2', {}, 'Ingredientes'), h('ul', { class: 'ing' }, r.ingredientes.map((t) => h('li', {}, h('input', { type: 'checkbox', 'aria-label': 'Marcar ' + t }), h('span', {}, t))))] : null,
    r.passos.length ? [h('h2', {}, 'Passos'), h('ol', { class: 'steps' }, r.passos.map((t) => h('li', {}, t)))] : null,
    r.notas ? [h('h2', {}, 'Notas'), h('p', { class: 'notes' }, r.notas)] : null,
    irmas.length > 1 ? h('div', { class: 'pager' },
      h('a', { class: 'btn small', href: '#/receita/' + ant.id }, '‹ ' + (ant.titulo || 'Anterior').slice(0, 28)),
      h('a', { class: 'btn small', href: '#/receita/' + seg.id }, (seg.titulo || 'Seguinte').slice(0, 28) + ' ›')) : null);
  v.append(h('div', { class: 'detail' }, media, info));
}

let bloqueio;
async function pedirEcraLigado() { try { if (navigator.wakeLock) bloqueio = await navigator.wakeLock.request('screen'); } catch (_) { /* opcional */ } }
function libertarEcra() { if (bloqueio) { bloqueio.release().catch(() => {}); bloqueio = null; } }

function vCozinha(v, id) {
  const r = porId(id);
  if (!r || !r.passos.length) { location.hash = '#/receita/' + id; return; }
  let i = 0;
  const passo = h('div', { class: 'step' });
  const cont = h('span');
  const ant = h('button', { class: 'btn', type: 'button' }, '‹ Anterior');
  const seg = h('button', { class: 'btn primary', type: 'button' }, 'Seguinte ›');
  const desenhar = () => {
    passo.textContent = r.passos[i];
    cont.textContent = `Passo ${i + 1} de ${r.passos.length}`;
    ant.disabled = i === 0;
    seg.disabled = i === r.passos.length - 1;
  };
  ant.addEventListener('click', () => { i = Math.max(0, i - 1); desenhar(); });
  seg.addEventListener('click', () => { i = Math.min(r.passos.length - 1, i + 1); desenhar(); });
  const teclas = (e) => { if (e.key === 'ArrowRight') seg.click(); if (e.key === 'ArrowLeft') ant.click(); };
  document.addEventListener('keydown', teclas);
  window.addEventListener('hashchange', () => { document.removeEventListener('keydown', teclas); libertarEcra(); }, { once: true });
  pedirEcraLigado();
  v.append(h('div', { class: 'cook' },
    h('div', { class: 'top' }, h('strong', {}, r.titulo), cont, h('a', { class: 'btn small', href: '#/receita/' + r.id }, 'Sair')),
    r.ingredientes.length ? h('details', {}, h('summary', {}, 'Ingredientes'), h('ul', {}, r.ingredientes.map((t) => h('li', {}, t)))) : null,
    passo, h('div', { class: 'nav2' }, ant, seg)));
  desenhar();
}

function vEditor(v, id) {
  const existente = id !== 'novo' ? porId(id) : null;
  if (id !== 'novo' && !existente) { location.hash = '#/'; return; }
  const r = existente ? structuredClone(existente) : novaReceita();
  let imagem = r.imagem;

  const campo = (rot, el) => h('div', {}, h('label', {}, rot), el);
  const titulo = h('input', { type: 'text', value: r.titulo });
  const resumo = h('input', { type: 'text', maxlength: 140, value: r.resumo, placeholder: 'Uma linha para o cartão' });
  const url = h('input', { type: 'url', value: r.fonte.url, placeholder: 'https://www.instagram.com/reel/...' });
  const cat = selectCategorias(r.categoria, false);
  const sub = h('select');
  const refazerSub = () => {
    sub.replaceChildren(h('option', { value: '' }, '(nenhuma)'), ...CATEGORIAS[cat.value].map((s) => h('option', { value: s }, s)));
    sub.value = CATEGORIAS[cat.value].includes(r.subcategoria) ? r.subcategoria : '';
  };
  cat.addEventListener('change', () => { r.subcategoria = ''; refazerSub(); });
  refazerSub();
  const etiq = h('input', { type: 'text', value: r.etiquetas.join(', '), placeholder: 'forno, airfryer, festa' });
  const porc = h('input', { type: 'text', value: r.porcoes });
  const tempo = h('input', { type: 'number', min: 0, value: r.tempo });
  const ing = h('textarea', { placeholder: 'Um ingrediente por linha' }); ing.value = r.ingredientes.join('\n');
  const pas = h('textarea', { placeholder: 'Um passo por linha', style: 'min-height:160px' }); pas.value = r.passos.join('\n');
  const notas = h('textarea'); notas.value = r.notas;
  const leg = h('textarea', { placeholder: 'Cola aqui a legenda ou a descrição do vídeo' }); leg.value = r.fonte.legenda;
  const est = h('select', {}, Object.entries(ESTADOS).map(([k, t]) => h('option', { value: k }, t))); est.value = r.estado;
  const fav = h('input', { type: 'checkbox', checked: r.favorita });
  const prev = h('img', { class: 'preview', alt: 'Imagem do prato', style: imagem ? '' : 'display:none', src: imagem || '' });
  const ficheiro = h('input', { type: 'file', accept: 'image/*', onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { imagem = await lerImagem(f); prev.src = imagem; prev.style.display = ''; } catch (_) { toast('Não foi possível ler a imagem.'); }
  } });
  const json = h('textarea', { placeholder: 'Cola aqui o JSON da receita devolvido pelo Claude' });

  const pedido = () => `Converte a legenda ou a transcrição abaixo numa receita em português europeu. Responde apenas com JSON neste formato: {"titulo":"","resumo":"até 140 caracteres","categoria":"uma de: ${Object.keys(CATEGORIAS).join(', ')}","subcategoria":"","etiquetas":[],"porcoes":"","tempo":"minutos totais","ingredientes":["quantidade unidade ingrediente"],"passos":["..."],"notas":""}. Escreve "(estimado)" depois de qualquer quantidade que não conste do texto. Não inventes ingredientes nem passos.\n\nLegenda:\n${leg.value || '(sem legenda)'}`;

  const preencher = () => {
    let o;
    try { o = JSON.parse(json.value.replace(/^```(?:json)?|```$/gm, '').trim()); } catch (_) { toast('O JSON não é válido.'); return; }
    if (Array.isArray(o)) o = o[0];
    const s = sanear(o || {});
    titulo.value = s.titulo || titulo.value; resumo.value = s.resumo || resumo.value;
    cat.value = s.categoria; r.subcategoria = s.subcategoria; refazerSub();
    if (s.etiquetas.length) etiq.value = s.etiquetas.join(', ');
    porc.value = s.porcoes || porc.value; tempo.value = s.tempo || tempo.value;
    if (s.ingredientes.length) ing.value = s.ingredientes.join('\n');
    if (s.passos.length) pas.value = s.passos.join('\n');
    notas.value = s.notas || notas.value;
    if (est.value === 'pendente') est.value = 'rascunho';
    toast('Campos preenchidos. Revê antes de guardar.');
  };

  const guardar = async (e) => {
    e.preventDefault();
    r.titulo = titulo.value.trim(); r.resumo = resumo.value.trim();
    r.categoria = cat.value; r.subcategoria = sub.value;
    r.etiquetas = etiq.value.split(',').map((s) => s.trim()).filter(Boolean);
    r.porcoes = porc.value.trim(); r.tempo = tempo.value;
    r.ingredientes = linhas(ing.value); r.passos = linhas(pas.value); r.notas = notas.value.trim();
    r.imagem = imagem; r.favorita = fav.checked;
    const u = url.value.trim();
    r.fonte = { plataforma: plataforma(u), url: u ? canonico(u) : '', legenda: leg.value.trim() };
    r.estado = (!r.ingredientes.length && !r.passos.length) ? 'pendente' : (est.value === 'pendente' ? 'rascunho' : est.value);
    if (!r.titulo) r.titulo = r.fonte.plataforma ? 'Receita do ' + r.fonte.plataforma : 'Receita sem título';
    r.atualizadoEm = new Date().toISOString();
    await DB.gravar(r); await recarregar();
    toast('Receita guardada.');
    location.hash = '#/receita/' + r.id;
  };

  v.append(h('h1', {}, existente ? 'Editar receita' : 'Nova receita'),
    h('form', { class: 'form', onsubmit: guardar },
      campo('Link do vídeo', url), campo('Título', titulo), campo('Resumo (até 140 caracteres)', resumo),
      h('div', { class: 'two' }, campo('Categoria', cat), campo('Subcategoria', sub)),
      campo('Etiquetas (separadas por vírgulas)', etiq),
      h('div', { class: 'two' }, campo('Porções', porc), campo('Tempo total (minutos)', tempo)),
      campo('Ingredientes', ing), campo('Passos', pas), campo('Notas', notas),
      campo('Imagem do prato', h('div', {}, ficheiro, prev)),
      campo('Estado', est),
      h('label', { class: 'check' }, fav, 'Favorita'),
      h('div', { class: 'panel', style: 'margin-top:16px' },
        h('h2', {}, 'Extrair a receita com o Claude'),
        h('p', { class: 'muted' }, 'Cola a legenda, copia o pedido, envia-o ao Claude e cola aqui o JSON que ele devolver.'),
        campo('Legenda original', leg),
        h('div', { class: 'btns' }, h('button', { class: 'btn small', type: 'button', onclick: async () => toast(await copiar(pedido()) ? 'Pedido copiado.' : 'Não foi possível copiar.') }, 'Copiar pedido')),
        campo('JSON devolvido', json),
        h('div', { class: 'btns' }, h('button', { class: 'btn small', type: 'button', onclick: preencher }, 'Preencher campos'))),
      h('div', { class: 'btns' },
        h('button', { class: 'btn primary', type: 'submit' }, 'Guardar'),
        h('a', { class: 'btn', href: existente ? '#/receita/' + r.id : '#/' }, 'Cancelar'),
        existente ? h('button', { class: 'btn danger', type: 'button', onclick: async () => {
          if (!confirm('Apagar esta receita? Esta ação não pode ser desfeita.')) return;
          await DB.apagar(r.id); await recarregar(); toast('Receita apagada.'); location.hash = '#/';
        } }, 'Apagar') : null)));
}

function lerImagem(file, max = 640) {
  return new Promise((res, rej) => {
    const img = new Image();
    const u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(u);
      res(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error('imagem')); };
    img.src = u;
  });
}

/* ---------- Importar e exportar ---------- */
async function adicionarLinks(links) {
  const existentes = new Set(receitas.map((r) => r.fonte.url && canonico(r.fonte.url)));
  let novas = 0, repetidas = 0;
  for (const l of links) {
    if (existentes.has(l)) { repetidas++; continue; }
    await DB.gravar(novaReceita({ fonte: { plataforma: plataforma(l), url: l, legenda: '' } }));
    existentes.add(l); novas++;
  }
  await recarregar();
  return { novas, repetidas };
}

function vImportar(v) {
  const resultado = h('p', { class: 'muted', role: 'status' });
  const avisar = (msg) => { resultado.textContent = msg; toast(msg); };
  const dizer = ({ novas, repetidas }) => {
    if (novas) {
      toast(`${novas} receita(s) adicionada(s) em Por completar.` + (repetidas ? ` ${repetidas} já existiam.` : ''));
      location.hash = '#/pendentes';
    } else avisar(`Nada de novo: ${repetidas} link(s) já estavam guardados.`);
  };
  const area = h('textarea', { placeholder: 'Um link por linha (Instagram, TikTok, Facebook ou YouTube)', style: 'min-height:140px' });
  const ficheiroExp = h('input', { type: 'file', accept: '.json,.html,.htm,.txt,.csv', multiple: true, onchange: async (e) => {
    const todos = new Set();
    for (const f of e.target.files) extrairLinks(await f.text()).forEach((l) => todos.add(l));
    if (!todos.size) { avisar('Não encontrei links de Instagram, TikTok, Facebook ou YouTube nesses ficheiros.'); return; }
    dizer(await adicionarLinks([...todos]));
  } });
  const ficheiroCopia = h('input', { type: 'file', accept: '.json', onchange: async (e) => {
    try {
      const o = JSON.parse(await e.target.files[0].text());
      const lista = Array.isArray(o) ? o : o.receitas;
      if (!Array.isArray(lista)) throw new Error('formato');
      const porUrl = new Map(receitas.filter((r) => r.fonte.url).map((r) => [canonico(r.fonte.url), r.id]));
      let n = 0;
      for (const item of lista) {
        const s = sanear(item);
        const dup = s.fonte.url && porUrl.get(canonico(s.fonte.url));
        if (dup && dup !== s.id) continue;
        await DB.gravar(s); n++;
      }
      await recarregar();
      avisar(`${n} receita(s) restaurada(s) ou atualizada(s).`);
    } catch (_) { avisar('O ficheiro não é uma cópia de segurança válida.'); }
  } });
  v.append(h('h1', {}, 'Importar'),
    h('div', { class: 'panel' }, h('h2', {}, 'Colar links'),
      area,
      resultado,
      h('div', { class: 'btns' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => {
        const l = extrairLinks(area.value);
        if (!l.length) { avisar('Não encontrei links reconhecidos. Aceito Instagram, TikTok, Facebook e YouTube.'); return; }
        area.value = ''; dizer(await adicionarLinks(l));
      } }, 'Importar links'))),
    h('div', { class: 'panel' }, h('h2', {}, 'Ficheiros de exportação das plataformas'),
      h('p', { class: 'muted' }, 'Pede a exportação dos teus dados no Instagram, Facebook e TikTok (formato JSON) e escolhe aqui os ficheiros. A app procura os links dos vídeos e cria uma receita por completar para cada um. Não distingue guardados de outros links: revê a lista no fim.'),
      ficheiroExp),
    h('div', { class: 'panel' }, h('h2', {}, 'Partilhar a partir de outras apps'),
      h('p', { class: 'muted' }, 'Depois de instalares a app no Android, carrega em Partilhar num vídeo do Instagram ou do TikTok e escolhe "Receitas". A receita aparece em Por completar.')),
    h('div', { class: 'panel' }, h('h2', {}, 'Cópia de segurança'),
      h('div', { class: 'btns' },
        h('button', { class: 'btn', type: 'button', onclick: () => {
          const blob = new Blob([JSON.stringify({ versao: 1, exportadoEm: new Date().toISOString(), receitas }, null, 1)], { type: 'application/json' });
          const a = h('a', { href: URL.createObjectURL(blob), download: 'receitas-' + new Date().toISOString().slice(0, 10) + '.json' });
          document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        } }, 'Exportar receitas (JSON)')),
      h('label', {}, 'Restaurar a partir de uma cópia'), ficheiroCopia));
}

/* ---------- Navegação ---------- */
function atualizarContador() {
  const n = receitas.filter((r) => r.estado === 'pendente').length;
  const a = document.querySelector('#nav a[data-route="pendentes"]');
  if (!a) return;
  a.classList.toggle('has-pend', n > 0);
  a.querySelector('.lbl').textContent = n ? `Por completar (${n})` : 'Por completar';
}

async function route() {
  libertarEcra();
  atualizarContador();
  const [caminho, query] = location.hash.replace(/^#/, '').split('?');
  const partes = caminho.split('/').filter(Boolean);
  const params = new URLSearchParams(query || '');
  const v = $view();
  v.replaceChildren();
  const rota = partes[0] || 'inicio';
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.route === (rota === 'receita' ? 'explorar' : rota === 'editar' && partes[1] === 'novo' ? 'novo' : rota)));
  document.body.classList.toggle('is-offline', !navigator.onLine);
  try {
    if (rota === 'inicio') vInicio(v);
    else if (rota === 'explorar') vExplorar(v, params);
    else if (rota === 'pendentes') vPendentes(v);
    else if (rota === 'receita') vReceita(v, partes[1]);
    else if (rota === 'cozinha') vCozinha(v, partes[1]);
    else if (rota === 'editar') vEditor(v, partes[1] || 'novo');
    else if (rota === 'importar') vImportar(v);
    else vInicio(v);
  } catch (err) {
    console.error(err);
    v.replaceChildren(h('div', { class: 'empty' }, 'Ocorreu um erro ao mostrar este ecrã.'));
  }
  if (rota !== 'cozinha') window.scrollTo(0, 0);
}

// Partilha recebida de outra app: cria uma receita por completar e abre o editor.
async function tratarPartilha() {
  const p = new URLSearchParams(location.search);
  if (!p.has('url') && !p.has('text') && !p.has('title')) return false;
  const links = extrairLinks([p.get('url'), p.get('text')].filter(Boolean).join(' '));
  history.replaceState(null, '', location.pathname);
  if (!links.length) { toast('A partilha não trazia um link reconhecido.'); return false; }
  const ja = receitas.find((r) => r.fonte.url && canonico(r.fonte.url) === links[0]);
  if (ja) { toast('Esta receita já estava guardada.'); location.hash = '#/receita/' + ja.id; return true; }
  const r = novaReceita({ titulo: (p.get('title') || '').slice(0, 120), fonte: { plataforma: plataforma(links[0]), url: links[0], legenda: p.get('text') && !extrairLinks(p.get('text')).length ? p.get('text') : '' } });
  await DB.gravar(r); await recarregar();
  toast('Guardada em Por completar.');
  location.hash = '#/editar/' + r.id;
  return true;
}

async function iniciar() {
  try { await DB.abrir(); await recarregar(); } catch (err) { console.error(err); $view().textContent = 'Este navegador não permite guardar dados. Abre a app no Chrome.'; return; }
  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => document.body.classList.remove('is-offline'));
  window.addEventListener('offline', () => document.body.classList.add('is-offline'));
  const partilhada = await tratarPartilha();
  if (!partilhada) route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
iniciar();
