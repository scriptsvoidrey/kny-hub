import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ---------- Config ----------
const SUPABASE_URL = 'https://nzakwccvhmeqqaqhlnyh.supabase.co';
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im56YWt3Y2N2aG1lcXFhcWhsbnloIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwNDcwMDcsImV4cCI6MjExMzYyMzAwN30.7bULQ6O0lKP3jjtmTi2xofXRjitgoERJIhyXFphjyUE';
// AppLixir publisher API key. Replace with your key from https://client.applixir.com/
const APPLIXIR_API_KEY = 'YOUR_APPLIXIR_API_KEY';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON);

// ---------- State ----------
const state = {
  user: null,
  profile: null,
  isAdmin: false,
  route: 'home',
  params: {},
  scripts: [],
  currentScript: null,
};

// ---------- Helpers ----------
const $ = (q, root = document) => root.querySelector(q);
const $$ = (q, root = document) => [...root.querySelectorAll(q)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = (d) => { if(!d) return '-'; const dt = new Date(d); return dt.toLocaleDateString('es-ES', {day:'2-digit',month:'short',year:'numeric'}); };
const toast = (msg, ms = 3200) => {
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
  $('#toastRoot').appendChild(el);
  setTimeout(() => { el.style.opacity='0'; setTimeout(()=>el.remove(),300); }, ms);
};
const modal = (html) => {
  const root = $('#modalRoot'); root.classList.add('active');
  root.innerHTML = `<div class="modal-backdrop" data-close></div><div class="modal">${html}</div>`;
  root.querySelector('[data-close]').onclick = closeModal;
};
const closeModal = () => { const r = $('#modalRoot'); r.classList.remove('active'); r.innerHTML = ''; };

// ---------- Auth ----------
async function loadSession() {
  const { data } = await sb.auth.getSession();
  state.user = data.session?.user || null;
  if (state.user) await loadProfile();
  else { state.profile = null; state.isAdmin = false; }
  renderTopbar();
}
async function loadProfile() {
  if (!state.user) return;
  const { data } = await sb.from('profiles').select('*').eq('id', state.user.id).maybeSingle();
  state.profile = data;
  state.isAdmin = (data?.role === 'admin');
}
async function claimAdminIfNeeded() {
  if (!state.user) return;
  try { await sb.rpc('claim_admin'); await loadProfile(); } catch(e) {}
}
sb.auth.onAuthStateChange(() => loadSession());

function renderTopbar() {
  const box = $('#topbarActions');
  if (!box) return;
  if (!state.user) {
    box.innerHTML = `<button class="btn btn-ghost btn-sm" id="loginBtn">Iniciar sesión</button><button class="btn btn-primary btn-sm" id="signupBtn">Registrarse</button>`;
    $('#loginBtn').onclick = () => openAuth('login');
    $('#signupBtn').onclick = () => openAuth('signup');
  } else {
    const name = state.profile?.username || state.user.email;
    box.innerHTML = `
      <span style="color:var(--muted);font-size:13px">${esc(name)}</span>
      ${state.isAdmin ? '<a class="btn btn-ghost btn-sm" href="#/admin">Admin</a>' : ''}
      <button class="btn btn-ghost btn-sm" id="logoutBtn">Salir</button>`;
    $('#logoutBtn').onclick = async () => { await sb.auth.signOut(); toast('Sesión cerrada'); navigate('home'); };
  }
}

function openAuth(mode = 'login') {
  modal(`
    <div class="modal-title">${mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</div>
    <div class="field"><label>Email</label><input class="input" id="authEmail" type="email" /></div>
    <div class="field"><label>Contraseña</label><input class="input" id="authPass" type="password" /></div>
    <div class="field"><label>Usuario</label><input class="input" id="authUser" placeholder="Nombre de usuario" /></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-close>Cancelar</button>
      <button class="btn btn-primary" id="authSubmit">${mode === 'login' ? 'Entrar' : 'Registrarse'}</button>
    </div>
    <div style="margin-top:10px;font-size:13px;color:var(--muted);text-align:center">
      ${mode === 'login' ? '¿No tienes cuenta? <a href="#" id="switchAuth">Registrarse</a>' : '¿Ya tienes cuenta? <a href="#" id="switchAuth">Iniciar sesión</a>'}
    </div>
  `);
  $('#switchAuth').onclick = (e) => { e.preventDefault(); closeModal(); openAuth(mode === 'login' ? 'signup' : 'login'); };
  $('#modalRoot').querySelector('[data-close]').onclick = closeModal;
  $('#authSubmit').onclick = async () => {
    const email = $('#authEmail').value.trim();
    const pass = $('#authPass').value;
    const username = $('#authUser').value.trim();
    if (!email || !pass) { toast('Completa email y contraseña'); return; }
    if (mode === 'signup') {
      const { error } = await sb.auth.signUp({ email, password: pass, options: { data: { username: username || email.split('@')[0] } } });
      if (error) { toast(error.message); return; }
      toast('Cuenta creada. Revisa tu email si requiere confirmación.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password: pass });
      if (error) { toast(error.message); return; }
      toast('Bienvenido');
    }
    await claimAdminIfNeeded();
    closeModal();
    navigate(state.route, state.params);
  };
}

// ---------- Router ----------
function parseHash() {
  const h = (location.hash || '#/').replace(/^#/, '');
  const parts = h.split('/').filter(Boolean);
  if (parts.length === 0) return { route: 'home', params: {} };
  if (parts[0] === 'script' && parts[1]) return { route: 'detail', params: { slug: parts[1] } };
  if (parts[0] === 'admin') return { route: 'admin', params: { tab: parts[1] || 'scripts' } };
  return { route: parts[0], params: {} };
}
function navigate(route, params = {}) {
  if (route === 'home') location.hash = '#/';
  else if (route === 'detail') location.hash = '#/script/' + params.slug;
  else if (route === 'admin') location.hash = '#/admin/' + (params.tab || 'scripts');
  else location.hash = '#/' + route;
}
window.addEventListener('hashchange', () => render());
function updateNavActive() {
  const r = state.route;
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === r));
}

async function render() {
  closeModal();
  const { route, params } = parseHash();
  state.route = route; state.params = params;
  updateNavActive();
  const main = $('#main');
  main.innerHTML = '<div class="loading"><span class="spinner"></span></div>';
  try {
    switch (route) {
      case 'home': await viewHome(main); break;
      case 'scripts': await viewScripts(main); break;
      case 'detail': await viewDetail(main, params.slug); break;
      case 'updates': await viewUpdates(main); break;
      case 'ratings': await viewRatings(main); break;
      case 'comments': await viewComments(main); break;
      case 'info': await viewInfo(main); break;
      case 'admin': await viewAdmin(main, params.tab); break;
      default: await viewHome(main);
    }
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="empty">Error: ${esc(e.message)}</div>`;
  }
  // scroll reveal
  observeReveal();
}

// ---------- Data ----------
async function fetchScripts() {
  const { data, error } = await sb.from('scripts').select('*').eq('published', true).order('updated_at', { ascending: false });
  if (error) throw error;
  state.scripts = data || [];
  return state.scripts;
}
async function fetchScriptBySlug(slug) {
  const { data, error } = await sb.from('scripts').select('*').eq('slug', slug).maybeSingle();
  if (error) throw error;
  state.currentScript = data;
  return data;
}
async function fetchRatings(scriptId) {
  const { data } = await sb.from('script_ratings').select('*').eq('script_id', scriptId).maybeSingle();
  return data;
}
async function fetchMyRating(scriptId) {
  if (!state.user) return null;
  const { data } = await sb.from('ratings').select('*').eq('script_id', scriptId).eq('user_id', state.user.id).maybeSingle();
  return data;
}
async function fetchComments(scriptId) {
  const { data } = await sb.from('comments').select('*, profiles(username, avatar_url)').eq('script_id', scriptId).order('created_at', { ascending: false });
  return data || [];
}

// ---------- Views ----------
async function viewHome(main) {
  await fetchScripts();
  const top = state.scripts.slice(0,3);
  main.innerHTML = `
    <section class="hero reveal">
      <h1>KNY_HUB</h1>
      <p>Plataforma de publicación y distribución de scripts y herramientas para Roblox. Descubre, valora y desbloquea scripts de calidad con una experiencia moderna y segura.</p>
      <div class="hero-actions">
        <a class="btn btn-primary" href="#/scripts">Explorar scripts</a>
        <a class="btn btn-ghost" href="#/info">Saber más</a>
      </div>
    </section>
    <div class="section-title">Scripts destacados</div>
    <div class="grid grid-3" id="featured"></div>
  `;
  const featured = $('#featured');
  if (top.length === 0) featured.innerHTML = '<div class="empty">Aún no hay scripts publicados.</div>';
  else top.forEach(s => featured.appendChild(scriptCard(s)));
}

function scriptCard(s) {
  const el = document.createElement('div');
  el.className = 'card script-card card-glow reveal';
  el.innerHTML = `
    <div class="script-thumb">${s.thumbnail_url ? `<img src="${esc(s.thumbnail_url)}" alt="" loading="lazy" />` : '<span class="placeholder">Sin miniatura</span>'}</div>
    <div class="script-title">${esc(s.title)}</div>
    <div class="script-game">${esc(s.game_name)}</div>
    <div class="script-desc">${esc(s.description)}</div>
    <div class="script-meta">
      <span>v${esc(s.version)}</span>
      <span class="status ${esc(s.status)}">${esc(s.status)}</span>
      <span>★ <span class="avg-${s.id}">-</span></span>
    </div>
    <button class="btn btn-primary btn-sm">VER SCRIPT</button>
  `;
  el.onclick = () => navigate('detail', { slug: s.slug });
  // load rating async
  (async () => {
    const r = await fetchRatings(s.id);
    const avg = r?.average ?? 0; const votes = r?.votes ?? 0;
    const span = el.querySelector(`.avg-${s.id}`);
    if (span) span.textContent = `${Number(avg).toFixed(1)} (${votes})`;
  })();
  return el;
}

async function viewScripts(main) {
  await fetchScripts();
  main.innerHTML = `
    <div class="section-title">Catálogo de scripts</div>
    <div class="grid grid-3" id="catalog"></div>
  `;
  const cat = $('#catalog');
  if (state.scripts.length === 0) cat.innerHTML = '<div class="empty">No hay scripts publicados aún.</div>';
  else state.scripts.forEach(s => cat.appendChild(scriptCard(s)));
}

async function viewDetail(main, slug) {
  const s = await fetchScriptBySlug(slug);
  if (!s || !s.published) { main.innerHTML = '<div class="empty">Script no encontrado.</div>'; return; }
  const rating = await fetchRatings(s.id);
  const myRating = await fetchMyRating(s.id);
  const comments = await fetchComments(s.id);
  const unlocked = state.user ? await checkUnlocked(s.id) : false;
  main.innerHTML = `
    <div class="detail-hero">
      <div class="detail-thumb">${s.thumbnail_url ? `<img src="${esc(s.thumbnail_url)}" alt="" />` : '<span class="placeholder">Sin miniatura</span>'}</div>
      <div class="detail-info">
        <h1>${esc(s.title)}</h1>
        <div class="game">${esc(s.game_name)} · v${esc(s.version)}</div>
        <div class="script-meta" style="margin-bottom:12px">
          <span class="status ${esc(s.status)}">${esc(s.status)}</span>
          <span>Actualizado: ${fmtDate(s.updated_at)}</span>
        </div>
        <p style="color:#ddd;margin-bottom:14px">${esc(s.description)}</p>
        ${s.long_description ? `<p style="color:#cfcfcf;font-size:14px;margin-bottom:14px">${esc(s.long_description)}</p>` : ''}
        <div class="rating-widget" id="ratingWidget"></div>
        <div style="margin-top:10px;color:var(--muted);font-size:13px">Promedio: <strong style="color:#f1c40f">${Number(rating?.average||0).toFixed(1)}</strong> · ${rating?.votes||0} votos</div>
        <div style="margin-top:16px" id="unlockArea"></div>
      </div>
    </div>
    <div class="section-title">Comentarios</div>
    <div id="commentFormArea"></div>
    <div id="commentsList"></div>
  `;
  renderRatingWidget(s, myRating);
  renderUnlockArea(s, unlocked);
  renderCommentForm(s);
  renderCommentsList(comments);
}

async function checkUnlocked(scriptId) {
  const { data } = await sb.from('script_unlocks').select('script_id').eq('script_id', scriptId).eq('user_id', state.user.id).maybeSingle();
  return !!data;
}

function renderRatingWidget(s, myRating) {
  const w = $('#ratingWidget');
  let selected = myRating?.stars || 0;
  w.innerHTML = '';
  for (let i = 1; i <= 5; i++) {
    const b = document.createElement('span');
    b.className = 'star-btn' + (i <= selected ? ' active' : '');
    b.textContent = '★';
    b.onclick = async () => {
      if (!state.user) { toast('Inicia sesión para valorar'); return; }
      const { error } = await sb.from('ratings').upsert({ script_id: s.id, user_id: state.user.id, stars: i }, { onConflict: 'script_id,user_id' });
      if (error) { toast(error.message); return; }
      toast('Valoración guardada');
      navigate('detail', { slug: s.slug });
    };
    w.appendChild(b);
  }
}

function renderUnlockArea(s, unlocked) {
  const area = $('#unlockArea');
  if (unlocked) {
    area.innerHTML = `
      <button class="btn btn-primary" id="copyBtn">COPIAR LOADSTRING</button>
      <div class="code-box" id="codeBox" style="display:none"></div>
    `;
    $('#copyBtn').onclick = async () => {
      try {
        const { data, error } = await sb.rpc('get_script_code', { p_script_id: s.id });
        if (error) throw error;
        const code = data;
        const box = $('#codeBox'); box.style.display = 'block'; box.textContent = code;
        await navigator.clipboard.writeText(code).catch(()=>{});
        toast('Código copiado al portapapeles');
      } catch (e) {
        toast('Error: ' + e.message);
      }
    };
  } else {
    area.innerHTML = `
      <button class="btn btn-primary" id="unlockBtn">DESBLOQUEAR SCRIPT</button>
      <div style="color:var(--muted);font-size:12px;margin-top:6px">Requiere completar 3 anuncios.</div>
    `;
    $('#unlockBtn').onclick = () => openUnlock(s);
  }
}

function openUnlock(s) {
  if (!state.user) { toast('Inicia sesión para desbloquear'); openAuth('login'); return; }
  modal(`
    <div class="modal-title">DESBLOQUEA TU SCRIPT</div>
    <div class="unlock-box">
      <p style="color:var(--muted)">Para acceder al código, completa 3 anuncios.</p>
      <div class="unlock-counter" id="unlockCounter">0/3</div>
      <div class="unlock-progress" id="unlockDots"></div>
      <div id="adContainer"></div>
      <button class="btn btn-primary btn-block" id="watchAdBtn">VER ANUNCIO</button>
      <button class="btn btn-ghost btn-block" id="copyAfterBtn" style="display:none;margin-top:10px">COPIAR LOADSTRING</button>
    </div>
  `);
  const total = s.ads_required || 3;
  let verified = 0;
  const dots = $('#unlockDots');
  for (let i = 0; i < total; i++) {
    const d = document.createElement('div'); d.className = 'unlock-dot'; d.textContent = i+1; dots.appendChild(d);
  }
  const updateUI = () => {
    $('#unlockCounter').textContent = `${verified}/${total}`;
    $$('.unlock-dot').forEach((d, i) => d.classList.toggle('done', i < verified));
    if (verified >= total) {
      $('#watchAdBtn').style.display = 'none';
      $('#copyAfterBtn').style.display = 'block';
    }
  };
  // initial progress from backend
  (async () => {
    try {
      const { data } = await sb.rpc('ad_progress', { p_script_id: s.id });
      const row = Array.isArray(data) ? data[0] : data;
      if (row) { verified = row.verified || 0; updateUI(); if (row.unlocked) { verified = total; updateUI(); } }
    } catch(e) {}
  })();

  $('#watchAdBtn').onclick = async () => {
    $('#watchAdBtn').disabled = true;
    try {
      // start session
      const { data: sess, error: se } = await sb.rpc('start_ad_session', { p_script_id: s.id });
      if (se) throw se;
      const row = Array.isArray(sess) ? sess[0] : sess;
      const sessionId = row.session_id;
      const step = row.step; const tot = row.total;
      // show ad via AppLixir
      await showAd();
      // complete after ad finished
      const { data: comp, error: ce } = await sb.rpc('complete_ad', { p_session_id: sessionId });
      if (ce) throw ce;
      const crow = Array.isArray(comp) ? comp[0] : comp;
      verified = crow.step;
      toast(`Anuncio completado (${verified}/${tot})`);
      updateUI();
      if (verified >= tot) {
        await sb.rpc('issue_unlock', { p_script_id: s.id });
        toast('¡Código desbloqueado!');
        updateUI();
      }
    } catch (e) {
      toast(e.message || 'Error con el anuncio');
    } finally {
      $('#watchAdBtn').disabled = false;
    }
  };

  $('#copyAfterBtn').onclick = async () => {
    try {
      const { data, error } = await sb.rpc('get_script_code', { p_script_id: s.id });
      if (error) throw error;
      const code = data;
      const box = document.createElement('div'); box.className='code-box'; box.textContent = code;
      $('#unlockDots').after(box);
      await navigator.clipboard.writeText(code).catch(()=>{});
      toast('Código copiado');
      closeModal();
      navigate('detail', { slug: s.slug });
    } catch(e) { toast(e.message); }
  };
}

function showAd() {
  return new Promise((resolve, reject) => {
    if (typeof window.initializeAndOpenPlayer !== 'function') {
      // SDK not loaded; fail honestly
      reject(new Error('SDK de anuncios no disponible. Configura tu API key de AppLixir.'));
      return;
    }
    if (APPLIXIR_API_KEY === 'YOUR_APPLIXIR_API_KEY') {
      reject(new Error('Configura tu API key de AppLixir en js/app.js para mostrar anuncios reales.'));
      return;
    }
    const container = $('#adContainer') || document.body;
    let cid = container.id;
    if (!cid) { cid = 'applixir-ad-container'; container.id = cid; }
    try {
      window.initializeAndOpenPlayer({
        apiKey: APPLIXIR_API_KEY,
        injectionElementId: cid,
        userId: state.user?.id || 'anon',
        adStatusCallbackFn: (status) => {
          if (status && status.type === 'complete') resolve();
        },
        adErrorCallbackFn: (err) => {
          reject(new Error('Error de anuncio'));
        },
      });
    } catch (e) { reject(e); }
    // safety timeout
    setTimeout(() => reject(new Error('Tiempo de anuncio agotado')), 120000);
  });
}

function renderCommentForm(s) {
  const area = $('#commentFormArea');
  if (!state.user) {
    area.innerHTML = '<div class="card" style="margin-bottom:14px"><p style="color:var(--muted)">Inicia sesión para comentar.</p></div>';
    return;
  }
  area.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="field"><label>Tu comentario</label><textarea id="commentBody" placeholder="Escribe tu opinión..."></textarea></div>
      <div class="field"><label>Estrellas (opcional)</label>
        <select id="commentStars"><option value="">Sin calificación</option>${[1,2,3,4,5].map(n=>`<option value="${n}">${n} ★</option>`).join('')}</select>
      </div>
      <button class="btn btn-primary btn-sm" id="publishComment">PUBLICAR COMENTARIO</button>
    </div>
  `;
  $('#publishComment').onclick = async () => {
    const body = $('#commentBody').value.trim();
    if (!body) { toast('Escribe un comentario'); return; }
    const stars = $('#commentStars').value ? parseInt($('#commentStars').value) : null;
    const { error } = await sb.from('comments').insert({ script_id: s.id, user_id: state.user.id, body, stars });
    if (error) { toast(error.message); return; }
    toast('Comentario publicado');
    navigate('detail', { slug: s.slug });
  };
}

function renderCommentsList(comments) {
  const list = $('#commentsList');
  if (!comments.length) { list.innerHTML = '<div class="empty">Sin comentarios aún.</div>'; return; }
  list.innerHTML = '';
  comments.forEach(c => {
    const el = document.createElement('div');
    el.className = 'card comment';
    const name = c.profiles?.username || 'Usuario';
    const avatar = c.profiles?.avatar_url || '';
    el.innerHTML = `
      ${avatar ? `<img class="comment-avatar" src="${esc(avatar)}" />` : `<div class="comment-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:700">${esc(name[0]?.toUpperCase()||'U')}</div>`}
      <div class="comment-body">
        <div class="comment-head">
          <span class="comment-name">${esc(name)}</span>
          ${c.stars ? `<span class="stars">${'★'.repeat(c.stars)}<span class="empty">${'★'.repeat(5-c.stars)}</span></span>` : ''}
          <span class="comment-date">${fmtDate(c.created_at)}</span>
        </div>
        <div class="comment-text">${esc(c.body)}</div>
        <div class="comment-actions">
          <button data-report="${c.id}">Reportar</button>
        </div>
      </div>
    `;
    el.querySelector('[data-report]').onclick = async () => {
      const reason = prompt('Motivo del reporte:');
      if (!reason) return;
      const { error } = await sb.from('comment_reports').insert({ comment_id: c.id, user_id: state.user.id, reason });
      if (error) { toast(error.message); return; }
      toast('Reporte enviado');
    };
    list.appendChild(el);
  });
}

async function viewUpdates(main) {
  await fetchScripts();
  const sorted = [...state.scripts].sort((a,b) => new Date(b.updated_at) - new Date(a.updated_at));
  main.innerHTML = `<div class="section-title">Actualizaciones</div><div class="grid grid-1" id="updatesList"></div>`;
  const ul = $('#updatesList');
  sorted.forEach(s => {
    const el = document.createElement('div'); el.className = 'card reveal';
    el.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
        <div>
          <div class="script-title">${esc(s.title)}</div>
          <div class="script-game">${esc(s.game_name)} · v${esc(s.version)}</div>
        </div>
        <div style="color:var(--muted);font-size:13px">${fmtDate(s.updated_at)}</div>
      </div>
      <div class="script-desc" style="margin-top:8px">${esc(s.description)}</div>
    `;
    el.onclick = () => navigate('detail', { slug: s.slug });
    ul.appendChild(el);
  });
  if (!sorted.length) ul.innerHTML = '<div class="empty">Sin actualizaciones.</div>';
}

async function viewRatings(main) {
  await fetchScripts();
  main.innerHTML = `<div class="section-title">Valoraciones</div><div class="grid grid-3" id="ratingsGrid"></div>`;
  const g = $('#ratingsGrid');
  for (const s of state.scripts) {
    const r = await fetchRatings(s.id);
    const el = document.createElement('div'); el.className = 'card reveal';
    el.innerHTML = `
      <div class="script-title">${esc(s.title)}</div>
      <div class="script-game">${esc(s.game_name)}</div>
      <div class="stars" style="margin:8px 0">${'★'.repeat(Math.round(r?.average||0))}<span class="empty">${'★'.repeat(5-Math.round(r?.average||0))}</span></div>
      <div style="color:var(--muted);font-size:13px">Promedio: ${Number(r?.average||0).toFixed(1)} · ${r?.votes||0} votos</div>
      <button class="btn btn-ghost btn-sm" style="margin-top:10px">Ver script</button>
    `;
    el.querySelector('button').onclick = () => navigate('detail', { slug: s.slug });
    g.appendChild(el);
  }
  if (!state.scripts.length) g.innerHTML = '<div class="empty">Sin scripts.</div>';
}

async function viewComments(main) {
  await fetchScripts();
  main.innerHTML = `<div class="section-title">Comentarios recientes</div><div id="allComments"></div>`;
  const box = $('#allComments');
  let any = false;
  for (const s of state.scripts) {
    const cs = await fetchComments(s.id);
    if (cs.length) {
      any = true;
      const h = document.createElement('div'); h.className='section-title'; h.style.fontSize='16px'; h.textContent = s.title; box.appendChild(h);
      const list = document.createElement('div');
      cs.slice(0,5).forEach(c => {
        const el = document.createElement('div'); el.className='card comment';
        const name = c.profiles?.username || 'Usuario';
        el.innerHTML = `
          <div class="comment-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:700">${esc(name[0]?.toUpperCase()||'U')}</div>
          <div class="comment-body">
            <div class="comment-head"><span class="comment-name">${esc(name)}</span>${c.stars?`<span class="stars">${'★'.repeat(c.stars)}</span>`:''}<span class="comment-date">${fmtDate(c.created_at)}</span></div>
            <div class="comment-text">${esc(c.body)}</div>
          </div>
        `;
        list.appendChild(el);
      });
      box.appendChild(list);
    }
  }
  if (!any) box.innerHTML = '<div class="empty">Sin comentarios aún.</div>';
}

function viewInfo(main) {
  main.innerHTML = `
    <section class="hero reveal">
      <h1>Sobre KNY_HUB</h1>
      <p>KNY_HUB es una plataforma dedicada a compartir scripts y herramientas para Roblox. Ofrecemos un catálogo organizado, valoraciones de la comunidad, comentarios moderados y un sistema de desbloqueo mediante anuncios recompensados.</p>
    </section>
    <div class="grid grid-3" style="margin-top:24px">
      <div class="card reveal"><div class="section-title" style="margin:0 0 8px">Catálogo</div><p style="color:var(--muted);font-size:14px">Explora scripts organizados por juego, versión y estado.</p></div>
      <div class="card reveal"><div class="section-title" style="margin:0 0 8px">Comunidad</div><p style="color:var(--muted);font-size:14px">Valora y comenta cada script.</p></div>
      <div class="card reveal"><div class="section-title" style="margin:0 0 8px">Desbloqueo</div><p style="color:var(--muted);font-size:14px">Completa anuncios para obtener el código.</p></div>
    </div>
  `;
}

// ---------- Admin ----------
async function viewAdmin(main, tab) {
  if (!state.isAdmin) {
    main.innerHTML = '<div class="empty">Acceso restringido. Inicia sesión con una cuenta de administrador.</div>';
    // try claim
    if (state.user) { await claimAdminIfNeeded(); if (state.isAdmin) return viewAdmin(main, tab); }
    return;
  }
  main.innerHTML = `
    <div class="section-title">Panel de administrador</div>
    <div class="admin-grid">
      <div class="admin-sidebar" id="adminSidebar">
        <button data-tab="scripts" class="${tab==='scripts'?'active':''}">Scripts</button>
        <button data-tab="new" class="${tab==='new'?'active':''}">Nuevo script</button>
        <button data-tab="stats" class="${tab==='stats'?'active':''}">Estadísticas</button>
        <button data-tab="comments" class="${tab==='comments'?'active':''}">Comentarios</button>
      </div>
      <div id="adminContent"></div>
    </div>
  `;
  $$('#adminSidebar button').forEach(b => b.onclick = () => navigate('admin', { tab: b.dataset.tab }));
  const content = $('#adminContent');
  if (tab === 'scripts') await adminScripts(content);
  else if (tab === 'new') await adminNew(content);
  else if (tab === 'stats') await adminStats(content);
  else if (tab === 'comments') await adminComments(content);
}

async function adminScripts(content) {
  const { data } = await sb.from('scripts').select('*').order('created_at', { ascending: false });
  content.innerHTML = `<table class="table"><thead><tr><th>Título</th><th>Juego</th><th>Versión</th><th>Estado</th><th>Publicado</th><th>Acciones</th></tr></thead><tbody id="adminScriptsBody"></tbody></table>`;
  const body = $('#adminScriptsBody');
  (data||[]).forEach(s => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${esc(s.title)}</td>
      <td>${esc(s.game_name)}</td>
      <td>${esc(s.version)}</td>
      <td>${esc(s.status)}</td>
      <td>${s.published ? 'Sí' : 'No'}</td>
      <td>
        <button class="btn btn-ghost btn-sm" data-edit="${s.id}">Editar</button>
        <button class="btn btn-ghost btn-sm" data-code="${s.id}">Código</button>
        <button class="btn btn-ghost btn-sm" data-del="${s.id}">Eliminar</button>
      </td>
    `;
    tr.querySelector('[data-edit]').onclick = () => adminEdit(s, content);
    tr.querySelector('[data-code]').onclick = () => adminCode(s);
    tr.querySelector('[data-del]').onclick = async () => {
      if (!confirm('¿Eliminar este script?')) return;
      await sb.from('scripts').delete().eq('id', s.id);
      toast('Eliminado');
      adminScripts(content);
    };
    body.appendChild(tr);
  });
}

async function adminNew(content) { adminForm(content, null); }
async function adminEdit(s, content) { adminForm(content, s); }

function adminForm(content, s) {
  content.innerHTML = `
    <div class="card">
      <div class="field"><label>Slug (único)</label><input class="input" id="fSlug" value="${esc(s?.slug||'')}" ${s?'disabled':''} /></div>
      <div class="field"><label>Título</label><input class="input" id="fTitle" value="${esc(s?.title||'')}" /></div>
      <div class="field"><label>Juego</label><input class="input" id="fGame" value="${esc(s?.game_name||'')}" /></div>
      <div class="field"><label>Descripción</label><textarea id="fDesc">${esc(s?.description||'')}</textarea></div>
      <div class="field"><label>Descripción larga</label><textarea id="fLong">${esc(s?.long_description||'')}</textarea></div>
      <div class="field"><label>Versión</label><input class="input" id="fVer" value="${esc(s?.version||'1.0.0')}" /></div>
      <div class="field"><label>Estado</label>
        <select id="fStatus">
          <option ${s?.status==='FUNCIONAL'?'selected':''}>FUNCIONAL</option>
          <option ${s?.status==='EN ACTUALIZACIÓN'?'selected':''}>EN ACTUALIZACIÓN</option>
          <option ${s?.status==='EXPERIMENTAL'?'selected':''}>EXPERIMENTAL</option>
        </select>
      </div>
      <div class="field"><label>URL miniatura</label><input class="input" id="fThumb" value="${esc(s?.thumbnail_url||'')}" /></div>
      <div class="field"><label>URL galería</label><input class="input" id="fGal" value="${esc(s?.gallery_url||'')}" /></div>
      <div class="field"><label>URL Roblox</label><input class="input" id="fRob" value="${esc(s?.roblox_url||'')}" /></div>
      <div class="field"><label>Anuncios requeridos</label><input class="input" id="fAds" type="number" value="${s?.ads_required ?? 3}" /></div>
      <div class="field"><label><input type="checkbox" id="fPub" ${s?.published!==false?'checked':''} /> Publicado</label></div>
      <div class="modal-actions" style="justify-content:flex-start">
        <button class="btn btn-primary" id="saveScript">${s?'Guardar cambios':'Publicar script'}</button>
      </div>
    </div>
  `;
  $('#saveScript').onclick = async () => {
    const payload = {
      slug: $('#fSlug').value.trim(),
      title: $('#fTitle').value.trim(),
      game_name: $('#fGame').value.trim(),
      description: $('#fDesc').value.trim(),
      long_description: $('#fLong').value.trim() || null,
      version: $('#fVer').value.trim(),
      status: $('#fStatus').value,
      thumbnail_url: $('#fThumb').value.trim() || null,
      gallery_url: $('#fGal').value.trim() || null,
      roblox_url: $('#fRob').value.trim() || null,
      ads_required: parseInt($('#fAds').value) || 3,
      published: $('#fPub').checked,
    };
    if (s) {
      const { error } = await sb.from('scripts').update(payload).eq('id', s.id);
      if (error) { toast(error.message); return; }
      toast('Actualizado');
    } else {
      const { error } = await sb.from('scripts').insert(payload);
      if (error) { toast(error.message); return; }
      toast('Script publicado');
    }
    navigate('admin', { tab: 'scripts' });
  };
}

function adminCode(s) {
  modal(`
    <div class="modal-title">Código de ${esc(s.title)}</div>
    <div class="field"><label>Loadstring / código</label><textarea id="codeText" rows="6">${esc('')}</textarea></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" data-close>Cancelar</button>
      <button class="btn btn-primary" id="saveCode">Guardar</button>
    </div>
  `);
  // load existing
  (async () => {
    const { data } = await sb.rpc('admin_get_script_code', { p_script_id: s.id });
    $('#codeText').value = data || '';
  })();
  $('#modalRoot').querySelector('[data-close]').onclick = closeModal;
  $('#saveCode').onclick = async () => {
    const code = $('#codeText').value;
    const { error } = await sb.rpc('admin_set_script_code', { p_script_id: s.id, p_code: code });
    if (error) { toast(error.message); return; }
    toast('Código guardado');
    closeModal();
  };
}

async function adminStats(content) {
  const { data } = await sb.from('admin_script_stats').select('*');
  content.innerHTML = `<div class="grid grid-3" id="statsGrid"></div>`;
  const g = $('#statsGrid');
  (data||[]).forEach(r => {
    const el = document.createElement('div'); el.className = 'stat-card';
    el.innerHTML = `
      <div class="lbl">${esc(r.title)}</div>
      <div class="num">${r.unlock_count}</div>
      <div style="color:var(--muted);font-size:12px;margin-top:6px">Desbloqueos</div>
      <div style="color:var(--muted);font-size:12px">Votos: ${r.votes} · Prom: ${Number(r.average||0).toFixed(1)}</div>
      <div style="color:var(--muted);font-size:12px">Comentarios: ${r.comments} · Anuncios vistos: ${r.ads_seen}</div>
    `;
    g.appendChild(el);
  });
  if (!(data||[]).length) g.innerHTML = '<div class="empty">Sin datos.</div>';
}

async function adminComments(content) {
  const { data } = await sb.from('comments').select('*, profiles(username), scripts(title)').order('created_at', { ascending: false }).limit(100);
  content.innerHTML = `<div id="adminCommentsList"></div>`;
  const box = $('#adminCommentsList');
  (data||[]).forEach(c => {
    const el = document.createElement('div'); el.className = 'card comment';
    el.innerHTML = `
      <div class="comment-avatar" style="display:flex;align-items:center;justify-content:center;font-weight:700">${esc((c.profiles?.username||'U')[0].toUpperCase())}</div>
      <div class="comment-body">
        <div class="comment-head"><span class="comment-name">${esc(c.profiles?.username||'Usuario')}</span><span class="chip">${esc(c.scripts?.title||'')}</span><span class="comment-date">${fmtDate(c.created_at)}</span><span class="chip ${c.status==='hidden'?'red':''}">${esc(c.status)}</span></div>
        <div class="comment-text">${esc(c.body)}</div>
        <div class="comment-actions">
          <button data-hide="${c.id}">${c.status==='hidden'?'Mostrar':'Ocultar'}</button>
          <button data-del="${c.id}">Eliminar</button>
        </div>
      </div>
    `;
    el.querySelector('[data-hide]').onclick = async () => {
      const newStatus = c.status === 'hidden' ? 'visible' : 'hidden';
      await sb.from('comments').update({ status: newStatus }).eq('id', c.id);
      toast('Actualizado');
      adminComments(content);
    };
    el.querySelector('[data-del]').onclick = async () => {
      if (!confirm('¿Eliminar?')) return;
      await sb.from('comments').delete().eq('id', c.id);
      toast('Eliminado');
      adminComments(content);
    };
    box.appendChild(el);
  });
  if (!(data||[]).length) box.innerHTML = '<div class="empty">Sin comentarios.</div>';
}

// ---------- Welcome particles ----------
function initWelcome() {
  const canvas = $('#particles');
  const ctx = canvas.getContext('2d');
  let w, h, particles = [];
  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  resize(); window.addEventListener('resize', resize);
  for (let i = 0; i < 90; i++) {
    particles.push({ x: Math.random()*w, y: Math.random()*h, r: Math.random()*1.6+0.4, vx: (Math.random()-0.5)*0.3, vy: (Math.random()-0.5)*0.3, a: Math.random() });
  }
  function draw() {
    ctx.clearRect(0,0,w,h);
    particles.forEach(p => {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0) p.x = w; if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h; if (p.y > h) p.y = 0;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
      ctx.fillStyle = `rgba(229,9,20,${0.15 + p.a*0.35})`;
      ctx.fill();
    });
    requestAnimationFrame(draw);
  }
  draw();
  // title letter animation
  const title = $('#welcomeTitle');
  const text = title.textContent;
  title.textContent = '';
  [...text].forEach((ch, i) => {
    const span = document.createElement('span');
    span.textContent = ch === ' ' ? '\u00A0' : ch;
    span.style.display = 'inline-block';
    span.style.opacity = '0';
    span.style.transform = 'translateY(20px)';
    span.style.transition = `opacity .5s ease ${0.1*i}s, transform .5s ease ${0.1*i}s`;
    title.appendChild(span);
    requestAnimationFrame(() => { span.style.opacity = '1'; span.style.transform = 'none'; });
  });
  $('#enterBtn').onclick = () => {
    const w = $('#welcome');
    w.classList.add('fade-out');
    setTimeout(() => { w.style.display = 'none'; $('#app').classList.remove('hidden'); }, 800);
  };
}

// ---------- Reveal on scroll ----------
function observeReveal() {
  const els = $$('.reveal');
  const io = new IntersectionObserver((entries) => {
    entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.1 });
  els.forEach(el => io.observe(el));
}

// ---------- Mobile nav ----------
function setupMobileNav() {
  const t = $('#navToggle');
  const nav = $('#nav');
  t.onclick = () => nav.classList.toggle('open');
  nav.addEventListener('click', e => { if (e.target.tagName === 'A') nav.classList.remove('open'); });
}

// ---------- Init ----------
async function init() {
  initWelcome();
  setupMobileNav();
  await loadSession();
  await claimAdminIfNeeded();
  render();
}
init();