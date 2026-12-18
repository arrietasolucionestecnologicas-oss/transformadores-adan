'use strict';

/* ============================================================
   Transformadores eléctricos · Adán Hernández — adam.js
   Lo que esta app agrega sobre la base heredada (app.js), siguiendo la dirección «Bitácora de campo»:
     · Inicio orientado a la orden de trabajo activa        · Pruebas (bitácora de la orden)
     · Informes (revisión antes de emitir + vista previa)    · Ofertas en 4 pasos (Cliente, Alcance, Precios, Resumen)
     · Datos de la empresa (solo Administrador)
   Se carga DESPUÉS de app.js y se engancha a él envolviendo showView / renderDetail y reemplazando los puntos de
   navegación por rol, de modo que los formularios de prueba, el borrador local y la certificación siguen siendo los mismos.
   Convenciones heredadas: nunca parseFloat directo sobre un campo (coma decimal), caché y luego red, avisos con
   showToast_, lo «sin acceso» no se agrega al DOM, y jamás se muestran tokens ni respuestas crudas en pantalla.
   ============================================================ */

var adam = {
  orders: [], ordersState: 'idle', ordersError: '', ordersLoadedAt: 0, activeOrderId: null, showClosed: false, pendingNewOrder: false,
  ofertas: [], ofertasState: 'idle', ofertasError: '', of: null, ofStep: 1, ofTransformers: [], ofSaveTimer: null,
  empresa: null
};

var ADAM_VIEWS_ = ['home', 'pruebas', 'informes', 'ofertas', 'empresa'];
var ADAM_TESTS_ = [
  { type: 'TTR', view: 'ttr-form', label: 'Relación de transformación', corto: 'TTR', ofertado: 'ttr_ofertado' },
  { type: 'RESISTENCIA_DEVANADOS', view: 'winding-form', label: 'Resistencia de devanados', corto: 'Devanados', ofertado: 'resistencia_devanados_ofertado' },
  { type: 'AISLAMIENTO', view: 'insulation-form', label: 'Resistencia de aislamiento', corto: 'Aislamiento', ofertado: 'aislamiento_ofertado' },
  { type: 'ACEITE_DIELECTRICO', view: 'oil-form', label: 'Aceite dieléctrico', corto: 'Aceite', ofertado: null },
  { type: 'SECADO', view: 'drying-form', label: 'Curva de secado', corto: 'Secado', ofertado: null }
];
var ADAM_ICO_ = {
  pruebas: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg>',
  informes: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  ofertas: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>',
  clientes: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3"/></svg>',
  empresa: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/></svg>',
  chevron: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  reloj: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  check: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/></svg>',
  atras: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>'
};

// ───────────────────────── Utilidades ─────────────────────────
function adamEsc_(s) { return escapeHtml_(s === null || s === undefined ? '' : String(s)); }
function adamCanOfertas_() { return state.role === 'Supervisor' || state.role === 'Administrador'; }
function adamCanCertify_() { return state.role === 'Supervisor' || state.role === 'Administrador'; }
function adamNumFmt_(n, dec) { return Number(n).toLocaleString('es-CO', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec === undefined ? 2 : dec }); }
function adamKva_(v) { var n = parseDecimal_(v); return isNaN(n) || !n ? '' : adamNumFmt_(n) + ' kVA'; }
function adamVolt_(v) { var n = parseDecimal_(v); if (isNaN(n) || !n) return ''; return n >= 1000 ? adamNumFmt_(n / 1000) + ' kV' : adamNumFmt_(n) + ' V'; }
/** Línea de placa con lo que REALMENTE esté registrado; si no hay nada, se dice que está por confirmar. */
function adamPlaca_(t) {
  if (!t) return '';
  var v = [adamVolt_(t.hv_nominal_voltage), adamVolt_(t.lv_nominal_voltage)].filter(Boolean).join(' / ');
  var partes = [adamKva_(t.rated_power_kva), v].filter(Boolean);
  return partes.length ? partes.join(' · ') : 'Datos de placa por confirmar';
}
function adamTestMeta_(type) { return ADAM_TESTS_.filter(function (m) { return m.type === type; })[0] || { type: type, label: type, corto: type, view: null }; }
/** Texto digitado → número. Vacío = null (pendiente, NO cero). Formato inválido = NaN. Acepta coma o punto decimal. */
function adamNum_(v) {
  var t = String(v === null || v === undefined ? '' : v).trim().replace(/\s/g, '');
  if (t === '') return null;
  if (!/^\d+([.,]\d+)?$/.test(t)) return NaN;
  return parseFloat(t.replace(',', '.'));
}
function adamMoney_(n, moneda) {
  var usd = moneda === 'USD';
  return (usd ? 'US$ ' : '$ ') + Number(n || 0).toLocaleString('es-CO', { minimumFractionDigits: usd ? 2 : 0, maximumFractionDigits: usd ? 2 : 0 });
}
function adamEtapaPill_(etapa) {
  var cls = { 'En captura': 'warn', 'Sin pruebas': 'warn', 'Dictamen revisado': 'ok', 'Cerrada': 'neutral' }[etapa] || 'neutral';
  return '<span class="state-pill ' + cls + '">' + adamEsc_(etapa) + '</span>';
}
function adamTestEstado_(t) {
  if (t.estado_certificacion === 'Borrador') return '<span class="state-pill warn">' + (t.verdict === 'PENDIENTE' ? 'En captura · datos pendientes' : 'Pendiente de dictamen') + '</span>';
  if (t.estado_certificacion === 'Rechazada') return '<span class="state-pill bad">Rechazada</span>';
  return '<span class="state-pill ok">Dictamen: ' + adamEsc_(t.verdict || 'registrado') + '</span>';
}
function adamItem_(o) {   // fila tocable (icono, título, apoyo, extremo)
  return '<button type="button" class="access-item' + (o.plain ? ' plain' : '') + '" onclick="' + o.onclick + '">' +
    (o.icon ? '<span class="ai-ico">' + o.icon + '</span>' : '') +
    '<span class="ai-body"><span class="ai-title">' + o.title + '</span>' + (o.sub ? '<br><span class="ai-sub">' + o.sub + '</span>' : '') + '</span>' +
    '<span class="ai-end">' + (o.end || '') + ADAM_ICO_.chevron + '</span></button>';
}

// Ventana modal genérica (misma clase visual que las de la base; se cierra tocando fuera o con la ✕)
function adamModalOpen_(title, bodyHtml, wide) {
  var m = document.getElementById('adamModal');
  if (!m) {
    var bd = document.createElement('div'); bd.className = 'modal-backdrop'; bd.id = 'adamModalBackdrop'; bd.addEventListener('click', adamModalClose_);
    m = document.createElement('div'); m.className = 'modal'; m.id = 'adamModal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = '<div class="modal-head"><h3 id="adamModalTitle"></h3><button type="button" class="modal-close" aria-label="Cerrar" onclick="adamModalClose_()">&times;</button></div><div class="modal-body" id="adamModalBody"></div>';
    document.body.appendChild(bd); document.body.appendChild(m);
  }
  m.classList.toggle('modal-wide', !!wide);
  document.getElementById('adamModalTitle').textContent = title;
  document.getElementById('adamModalBody').innerHTML = bodyHtml;
  m.classList.add('open'); document.getElementById('adamModalBackdrop').classList.add('open');
}
function adamModalClose_() {
  var m = document.getElementById('adamModal'); if (!m) return;
  m.classList.remove('open'); document.getElementById('adamModalBackdrop').classList.remove('open');
}
function adamBusy_(texto) { return '<div class="busy-line"><span class="spinner"></span><span>' + adamEsc_(texto) + '</span></div>'; }
/** Un PDF recibido en base64 se entrega con un enlace que el usuario toca (en el celular una ventana abierta sola se bloquea). */
function adamShowPdf_(titulo, base64, nombre, nota) {
  var bytes = atob(base64), arr = new Uint8Array(bytes.length);
  for (var i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
  var url = URL.createObjectURL(new Blob([arr], { type: 'application/pdf' }));
  adamModalOpen_(titulo,
    (nota ? '<p class="field-note" style="font-size:13.5px;">' + nota + '</p>' : '') +
    '<iframe class="pdf-frame" src="' + url + '" title="Vista previa del PDF"></iframe>' +
    '<a class="btn primary block" href="' + url + '" target="_blank" rel="noopener">Abrir PDF</a>' +
    '<a class="btn block" href="' + url + '" download="' + adamEsc_(nombre) + '">Descargar</a>', true);
}

// ───────────────────────── Arranque y navegación ─────────────────────────
/** La llama app.js al iniciar sesión o al restaurarla: la app abre en Inicio (Trabajo de campo). */
function startApp_() {
  var cached = loadDraft_('ah_cache_sites');
  if (cached) { state.sites = cached; renderSites(); }
  try { adam.activeOrderId = localStorage.getItem('ah_active_order') || null; } catch (e) { adam.activeOrderId = null; }
  showView('home');
  callApi('listSites', 'GET', {}).then(function (sites) { state.sites = sites || []; saveDraft_('ah_cache_sites', state.sites); renderSites(); })
    .catch(function () { /* la lista de clientes se vuelve a pedir al abrir Clientes */ });
  if (adamCanOfertas_() || state.role === 'Administrador') adamLoadEmpresa_();
  return Promise.resolve();
}

/** Las vistas nuevas se crean la primera vez que hacen falta (app.js puede restaurar la sesión antes de que este archivo reciba DOMContentLoaded). */
function adamEnsureViews_() {
  if (document.getElementById('view-home')) return;
  var main = document.querySelector('main');
  ['informes', 'pruebas', 'home'].forEach(function (v) {
    var s = document.createElement('section'); s.id = 'view-' + v; s.hidden = true; s.innerHTML = '<div class="view adam-view" id="' + v + 'Body"></div>';
    main.insertBefore(s, main.firstChild);
  });
}

var adamBaseShowView_ = showView;
showView = function (name) {
  adamEnsureViews_();
  if (name === 'adam-new-order') { adamNewOrderStep_(); return; }
  var contextoPendiente = (viewNeedsSite_(name) && !state.currentSiteId) || (viewNeedsTransformer_(name) && !state.currentTransformer);
  if (name === 'detail' && !state.currentTransformer) { adamBaseShowView_('informes'); name = 'informes'; showToast_('Elige una orden para abrir su expediente', 'warning'); }
  else adamBaseShowView_(name);
  if (contextoPendiente) return;                       // la base abrió la ventana para pedir cliente/equipo; nada cambió de vista
  adamMeasureHeader_();
  var formTest = ADAM_TESTS_.filter(function (m) { return m.view === name; })[0];
  if (formTest && state.editingDraftTestId) {
    var propio = (state.currentTests || []).some(function (t) { return t.id === state.editingDraftTestId && t.test_type === formTest.type && t.transformer_id === state.currentTransformerId; });
    if (!propio) { state.editingDraftTestId = null; state.editingTestType = null; }
  }
  // Al entrar a un formulario de prueba desde otra pantalla no debe quedar a la vista el mensaje del guardado anterior.
  if (adam.lastView !== name) ['ttrSubmitStatus', 'wrSubmitStatus', 'insulationSubmitStatus', 'oilSubmitStatus', 'dryingSubmitStatus'].forEach(function (id) { var st = document.getElementById(id); if (st) st.hidden = true; });
  adam.lastView = name;
  ADAM_VIEWS_.forEach(function (v) { var el = document.getElementById('view-' + v); if (el) el.hidden = (name !== v); });
  if (name === 'login') { adam.orders = []; adam.ordersState = 'idle'; adam.ordersLoadedAt = 0; adam.ofertasState = 'idle'; adam.ofertas = []; adam.of = null; adam.empresa = null; return; }
  if (name === 'home') adamRenderHome_();
  if (name === 'pruebas') adamRenderPruebas_();
  if (name === 'informes') adamRenderInformes_();
  if (name === 'ofertas') adamRenderOfertas_();
  if (name === 'empresa') adamRenderEmpresa_();
  if (name === 'home' || name === 'pruebas' || name === 'informes') adamLoadOrders_();
  if (name === 'detail') adamRenderReportReview_();
  adamRenderExpStrip_(name);
};

var adamBaseViewNeedsTransformer_ = viewNeedsTransformer_;
viewNeedsTransformer_ = function (name) { return name === 'adam-new-order' || adamBaseViewNeedsTransformer_(name); };

var adamBaseRenderDetail_ = renderDetail;
renderDetail = function () { adamBaseRenderDetail_(); adamRenderReportReview_(); };

/** Navegación por rol: lo que un rol no puede usar NO se agrega al DOM (el servidor lo vuelve a comprobar). */
renderRestrictedModuleNav_ = function () {
  var main = document.querySelector('main');
  function nav(view, icono, texto, anchorId, id) {
    if (document.getElementById(id)) return;
    var el = document.createElement('div'); el.className = 'nav-item'; el.id = id; el.dataset.view = view;
    el.innerHTML = icono.replace('width="22" height="22"', 'width="17" height="17"') + texto;
    el.addEventListener('click', function () { showView(view); });
    document.getElementById(anchorId).insertAdjacentElement('afterend', el);
  }
  function sheet(view, icono, texto, id) {
    if (document.getElementById(id)) return;
    var el = document.createElement('button'); el.type = 'button'; el.className = 'action-sheet-item'; el.id = id; el.dataset.view = view;
    el.innerHTML = icono + texto; el.addEventListener('click', function () { showView(view); });
    document.getElementById('moreSheetDocumentsItem').insertAdjacentElement('afterend', el);
  }
  function section(view) {
    if (document.getElementById('view-' + view)) return;
    var s = document.createElement('section'); s.id = 'view-' + view; s.hidden = true; s.innerHTML = '<div class="view adam-view" id="' + view + 'Body"></div>'; main.appendChild(s);
  }
  if (adamCanOfertas_()) {
    nav('ofertas', ADAM_ICO_.ofertas, 'Ofertas', 'navItemInformes', 'navItemOfertas');
    if (!document.getElementById('bottomNavOfertas')) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'bottom-nav-item'; b.id = 'bottomNavOfertas'; b.dataset.view = 'ofertas';
      b.innerHTML = '<span class="bn-ico">' + ADAM_ICO_.ofertas + '</span><span>Ofertas</span>';
      b.addEventListener('click', function () { showView('ofertas'); });
      document.getElementById('bottomNav').appendChild(b);
    }
    section('ofertas');
  }
  if (state.role === 'Administrador') {
    nav('empresa', ADAM_ICO_.empresa, 'Datos de la empresa', 'navItemDocuments', 'navItemEmpresa');
    sheet('empresa', ADAM_ICO_.empresa, 'Datos de la empresa', 'moreSheetEmpresa');
    section('empresa');
  }
};
removeRestrictedModuleNav_ = function () {
  ['navItemOfertas', 'bottomNavOfertas', 'view-ofertas', 'navItemEmpresa', 'moreSheetEmpresa', 'view-empresa'].forEach(function (id) { var el = document.getElementById(id); if (el) el.remove(); });
};

/** Alto real del encabezado móvil: lo usa la franja del expediente para quedar pegada justo debajo. */
function adamMeasureHeader_() {
  var h = document.getElementById('appHeader');
  if (h && h.offsetHeight) document.documentElement.style.setProperty('--app-header-h', h.offsetHeight + 'px');
}
window.addEventListener('resize', adamMeasureHeader_);

document.addEventListener('DOMContentLoaded', function () {
  adamEnsureViews_();
  if (!API_WEBHOOK_URL) {
    var err = document.getElementById('loginError');
    if (err) setStatus_(err, 'Falta configurar la dirección del servidor en config.js. La app todavía no está conectada.', false, true);
  }
});

// Expediente a la vista mientras se captura una prueba
function adamRenderExpStrip_(name) {
  document.querySelectorAll('.exp-strip').forEach(function (el) { el.remove(); });
  var meta = ADAM_TESTS_.filter(function (m) { return m.view === name; })[0];
  if (!meta || !state.currentTransformer) return;
  var t = state.currentTransformer, o = adamOrderForTransformer_(t.id);
  var el = document.createElement('div'); el.className = 'exp-strip';
  el.innerHTML = '<div class="es-main"><span class="es-ot">' + (o ? adamEsc_(o.numero) : 'Orden nueva') + '</span> · <span class="es-eq">Transformador ' + adamEsc_(t.serial_number) +
    '</span><br><span class="es-eq">' + adamEsc_(adamPlaca_(t)) + '</span></div><button type="button" onclick="showView(\'pruebas\')">Bitácora</button>';
  var section = document.getElementById('view-' + name);
  section.insertBefore(el, section.firstChild);
}

// ───────────────────────── Órdenes de trabajo ─────────────────────────
function adamLoadOrders_(force) {
  if (!state.token) return Promise.resolve();
  if (!force && adam.ordersState === 'loading') return Promise.resolve();
  if (!force && Date.now() - adam.ordersLoadedAt < 4000) return Promise.resolve();
  if (!adam.orders.length) { var cached = loadDraft_('ah_cache_orders'); if (cached) { adam.orders = cached; adam.ordersState = 'cache'; adamRerenderOrders_(); } }
  var antes = adam.ordersState; adam.ordersState = adam.orders.length ? antes : 'loading';
  if (adam.ordersState === 'loading') adamRerenderOrders_();
  return callApi('listOrders', 'GET', {}).then(function (orders) {
    adam.orders = orders || []; adam.ordersState = 'ok'; adam.ordersError = ''; adam.ordersLoadedAt = Date.now();
    saveDraft_('ah_cache_orders', adam.orders); adamRerenderOrders_();
  }).catch(function (err) {
    if (err.status === 402 || err.status === 403) return;
    adam.ordersState = adam.orders.length ? 'cache-error' : 'error'; adam.ordersError = formatNetworkAwareError_(err); adamRerenderOrders_();
  });
}
function adamRerenderOrders_() {
  ['home', 'pruebas', 'informes'].forEach(function (v) {
    var el = document.getElementById('view-' + v);
    if (el && !el.hidden) ({ home: adamRenderHome_, pruebas: adamRenderPruebas_, informes: adamRenderInformes_ })[v]();
  });
  var det = document.getElementById('view-detail'); if (det && !det.hidden) adamRenderReportReview_();
}
function adamOpenOrders_() { return adam.orders.filter(function (o) { return o.estado !== 'Cerrada'; }); }
function adamOrderById_(id) { return adam.orders.filter(function (o) { return o.id === id; })[0] || null; }
function adamOrderForTransformer_(transformerId) { return adamOpenOrders_().filter(function (o) { return o.transformer.id === transformerId; })[0] || null; }
/** Orden activa: la que el usuario eligió; si no hay, la abierta más reciente que esté en captura (o la más reciente). */
function adamActiveOrder_() {
  var open = adamOpenOrders_(), o = adam.activeOrderId ? open.filter(function (x) { return x.id === adam.activeOrderId; })[0] : null;
  if (o) return o;
  return open.filter(function (x) { return x.etapa !== 'Dictamen revisado'; })[0] || open[0] || null;
}
function adamSetActiveOrder_(id) {
  adam.activeOrderId = id || null;
  try { if (id) localStorage.setItem('ah_active_order', id); else localStorage.removeItem('ah_active_order'); } catch (e) { /* sin almacenamiento */ }
}
function adamSyncNote_() {
  if (adam.ordersState === 'loading') return adamBusy_('Cargando órdenes…');
  if (adam.ordersState === 'error') return '<div class="notice warn"><h3>No se pudo cargar</h3><p>' + adamEsc_(adam.ordersError) + '</p></div><button class="btn block" onclick="adamLoadOrders_(true)">Reintentar</button>';
  if (adam.ordersState === 'cache-error') return '<p class="sync-note warn">Mostrando lo guardado en este dispositivo. ' + adamEsc_(adam.ordersError) + ' <button type="button" onclick="adamLoadOrders_(true)">Reintentar</button></p>';
  if (adam.ordersState === 'cache') return '<p class="sync-note">Mostrando lo guardado en este dispositivo; actualizando…</p>';
  return '';
}
function adamOrderResumen_(o) {
  var n = o.tests.length, pend = o.tests.filter(function (t) { return t.estado_certificacion === 'Borrador'; }).length;
  if (!n) return 'Sin pruebas registradas';
  return n + (n === 1 ? ' prueba' : ' pruebas') + (pend ? ' · ' + pend + ' pendiente' + (pend === 1 ? '' : 's') + ' de dictamen' : ' · dictamen registrado');
}

/** Deja listo el equipo de una orden (placa + pruebas completas) sin sacar al usuario de donde está. */
function adamSelectEquipment_(transformerId) {
  return Promise.all([callApi('getTransformer', 'GET', { id: transformerId }), callApi('listTests', 'GET', { transformer_id: transformerId })]).then(function (r) {
    state.currentTransformerId = transformerId; state.currentTransformer = r[0]; state.currentTests = r[1] || [];
    state.currentSiteId = r[0].site_id; state.currentSite = state.sites.filter(function (s) { return s.id === r[0].site_id; })[0] || state.currentSite;
    saveDraft_('ah_cache_transformer_' + transformerId, state.currentTransformer); saveDraft_('ah_cache_tests_' + transformerId, state.currentTests);
    renderDetail(); resetTtrStateFromTransformer(); resetMatrixStateFromTransformer(); resetWindingStateFromTransformer(); resetOilStateFromTransformer(); resetInsulationStateFromTransformer();
    refreshElectricalReportStatus_();
  });
}
function adamWithOrder_(orderId, btn, fn) {
  var o = adamOrderById_(orderId); if (!o) return;
  adamSetActiveOrder_(o.id);
  if (btn) { btn.disabled = true; btn.dataset.txt = btn.textContent; btn.textContent = 'Abriendo…'; }
  adamSelectEquipment_(o.transformer.id).then(function () { fn(o); }).catch(function (err) {
    if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000);
  }).then(function () { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = btn.dataset.txt; } });
}
/** «Continuar pruebas»: abre la última prueba pendiente de la orden; si no hay, la bitácora para registrar la siguiente. */
function adamContinueOrder_(orderId, btn) {
  adamWithOrder_(orderId, btn, function (o) {
    var pend = state.currentTests.filter(function (t) { return t.order_id === o.id && t.estado_certificacion === 'Borrador'; })
      .sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); })[0];
    if (pend) handleEditTestDraft_(pend.id); else showView('pruebas');
  });
}
function adamOpenExpediente_(orderId, btn) { adamWithOrder_(orderId, btn, function () { showView('detail'); }); }
function adamOpenTest_(orderId, testId, btn) {
  adamWithOrder_(orderId, btn, function () {
    var t = state.currentTests.filter(function (x) { return x.id === testId; })[0]; if (!t) return;
    if (t.estado_certificacion === 'Borrador') handleEditTestDraft_(testId); else openTestDetail_(testId);
  });
}
/** Registrar una prueba: si la orden ya tiene un borrador de ese tipo se continúa ESE (guardar por partes no crea duplicados). */
function adamStartTest_(orderId, view, btn) {
  adamWithOrder_(orderId, btn, function (o) {
    var m = ADAM_TESTS_.filter(function (x) { return x.view === view; })[0];
    var borr = state.currentTests.filter(function (t) { return t.order_id === o.id && t.test_type === m.type && t.estado_certificacion === 'Borrador'; })[0];
    if (borr) { handleEditTestDraft_(borr.id); return; }
    state.editingDraftTestId = null; state.editingTestType = null;
    showView(view);
  });
}

/** Nueva orden: se elige (o se crea) cliente y equipo con la misma ventana de contexto de la base y se abre la OT. */
function adamNewOrder_() {
  state.currentTransformer = null; state.currentTransformerId = null; state.currentSiteId = null; state.currentSite = null;
  adam.pendingNewOrder = true;
  showView('adam-new-order');
}
function adamNewOrderStep_() {
  if (!state.currentTransformer) { openContextModal_(state.currentSiteId ? 'equipment' : 'site', 'adam-new-order'); return; }
  if (!adam.pendingNewOrder) { showView('pruebas'); return; }
  adam.pendingNewOrder = false;
  var id = state.currentTransformer.id;
  callApi('createOrder', 'POST', { transformer_id: id }).then(function (r) { showToast_('Orden ' + r.numero + ' abierta', 'success'); }, function (err) {
    if (err.status !== 409) throw err;                  // 409 = el equipo ya tenía una orden abierta: se usa esa
    showToast_(err.message, 'warning', 5000);
  }).then(function () { return adamLoadOrders_(true); }).then(function () {
    var o = adamOrderForTransformer_(id); if (o) adamSetActiveOrder_(o.id);
    showView('pruebas');
  }).catch(function (err) {
    if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000);
    showView('home');
  });
}
function adamCloseOrder_(orderId) {
  var o = adamOrderById_(orderId); if (!o) return;
  adamModalOpen_('Cerrar la orden ' + o.numero, '<p>La orden deja de aparecer como trabajo activo. Sus pruebas, informes y ofertas se conservan y se puede reabrir.</p>' +
    '<button class="btn primary block" id="adamCloseOrderBtn">Cerrar orden</button><button class="btn block" onclick="adamModalClose_()">Cancelar</button>');
  document.getElementById('adamCloseOrderBtn').addEventListener('click', function () {
    this.disabled = true;
    callApi('closeOrder', 'POST', { id: orderId }).then(function () { adamModalClose_(); showToast_('Orden ' + o.numero + ' cerrada', 'success'); if (adam.activeOrderId === orderId) adamSetActiveOrder_(null); return adamLoadOrders_(true); })
      .catch(function (err) { adamModalClose_(); if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000); });
  });
}
function adamReopenOrder_(orderId) {
  callApi('reopenOrder', 'POST', { id: orderId }).then(function () { showToast_('Orden reabierta', 'success'); return adamLoadOrders_(true); })
    .catch(function (err) { if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000); });
}

// ───────────────────────── Inicio: Trabajo de campo ─────────────────────────
function adamRenderHome_() {
  var body = document.getElementById('homeBody'); if (!body) return;
  var o = adamActiveOrder_(), html = '<h1 class="page-title">Trabajo de campo</h1>' + adamSyncNote_();
  if (o) {
    var accion = o.etapa === 'Dictamen revisado' ? { txt: 'Ver informe', fn: 'adamOpenExpediente_' } : (o.tests.length ? { txt: 'Continuar pruebas', fn: 'adamContinueOrder_' } : { txt: 'Iniciar pruebas', fn: 'adamContinueOrder_' });
    html += '<div class="ot-card"><div class="ot-top"><span class="ot-num">' + adamEsc_(o.numero) + '</span>' + adamEtapaPill_(o.etapa) + '</div>' +
      '<div class="ot-title">Transformador ' + adamEsc_(o.transformer.serial_number) + '</div>' +
      '<div class="ot-meta">' + adamEsc_(adamPlaca_(o.transformer)) + '</div>' +
      '<div class="ot-client">' + adamEsc_([o.site.client_name, o.site.project_name].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="ot-progress">' + adamEsc_(adamOrderResumen_(o)) + '</div>' +
      '<button type="button" class="btn gold block" onclick="' + accion.fn + '(\'' + o.id + '\', this)">' + accion.txt + '</button></div>';
  } else if (adam.ordersState === 'ok' || adam.ordersState === 'cache') {
    html += '<div class="empty-card"><h3>No hay órdenes abiertas</h3><p>Abre una orden de trabajo para el equipo que entra al taller y registra sus pruebas.</p>' +
      '<button type="button" class="btn primary block" onclick="adamNewOrder_()">Abrir orden de trabajo</button></div>';
  }
  html += '<h2 class="sec-title">Accesos</h2><div class="access-list">' +
    adamItem_({ icon: ADAM_ICO_.pruebas, title: 'Pruebas registradas', sub: 'Abrir bitácora del equipo', onclick: "showView('pruebas')" }) +
    adamItem_({ icon: ADAM_ICO_.informes, title: 'Dictamen e informes', sub: 'Ver resultados y borradores', onclick: "showView('informes')" }) +
    (adamCanOfertas_() ? adamItem_({ icon: ADAM_ICO_.ofertas, title: 'Ofertas', sub: 'Crear o continuar una oferta', onclick: "showView('ofertas')" }) : '') +
    adamItem_({ icon: ADAM_ICO_.clientes, title: 'Clientes y equipos', sub: 'Consultar o registrar', onclick: "showView('sites')" }) + '</div>';
  var otras = adamOpenOrders_().filter(function (x) { return !o || x.id !== o.id; });
  if (otras.length) {
    html += '<h2 class="sec-title">Otras órdenes abiertas</h2><div class="access-list">' + otras.map(function (x) {
      return adamItem_({ plain: true, title: adamEsc_(x.numero) + ' · ' + adamEsc_(x.transformer.serial_number), sub: adamEsc_(x.site.client_name) + ' · ' + adamEsc_(adamOrderResumen_(x)),
        end: adamEtapaPill_(x.etapa), onclick: "adamSetActiveOrder_('" + x.id + "'); adamRenderHome_(); window.scrollTo(0, 0);" });
    }).join('') + '</div>';
  }
  if (o) html += '<div class="foot-actions"><button type="button" class="btn block" onclick="adamNewOrder_()">Abrir otra orden de trabajo</button></div>';
  body.innerHTML = html;
}

// ───────────────────────── Pruebas: bitácora de la orden ─────────────────────────
function adamRenderPruebas_() {
  var body = document.getElementById('pruebasBody'); if (!body) return;
  var o = adamActiveOrder_(), html = '<h1 class="page-title">Pruebas</h1>' + adamSyncNote_();
  if (!o) {
    if (adam.ordersState === 'ok' || adam.ordersState === 'cache') html += '<div class="empty-card"><h3>No hay una orden activa</h3><p>Las pruebas se registran dentro de una orden de trabajo.</p><button type="button" class="btn primary block" onclick="adamNewOrder_()">Abrir orden de trabajo</button></div>';
    body.innerHTML = html; return;
  }
  html += '<div class="exp-card"><div class="ec-top"><span class="ec-ot">' + adamEsc_(o.numero) + ' · ' + adamEsc_(o.site.client_name) + '</span>' + adamEtapaPill_(o.etapa) + '</div>' +
    '<div class="ec-title">Transformador ' + adamEsc_(o.transformer.serial_number) + '</div><div class="ec-meta">' + adamEsc_(adamPlaca_(o.transformer)) + '</div></div>';
  html += '<h2 class="sec-title">Pruebas de esta orden</h2>';
  if (!o.tests.length) html += '<div class="empty-card"><p style="margin:0;">Todavía no hay pruebas registradas en esta orden.</p></div>';
  else html += '<div class="access-list">' + o.tests.slice().reverse().map(function (t) {
    var m = adamTestMeta_(t.test_type);
    return adamItem_({ plain: true, icon: ADAM_ICO_.pruebas, title: adamEsc_(m.label), sub: fmtDate_(t.created_at) + (t.operador_nombre ? ' · ' + adamEsc_(t.operador_nombre) : '') + '<br>' + adamTestEstado_(t),
      end: '<span style="font-weight:700;font-size:13px;color:var(--brand);">' + (t.estado_certificacion === 'Borrador' ? 'Continuar' : 'Ver') + '</span>', onclick: "adamOpenTest_('" + o.id + "', '" + t.id + "', this)" });
  }).join('') + '</div>';
  html += '<h2 class="sec-title">Registrar prueba</h2><div class="access-list">' + ADAM_TESTS_.map(function (m) {
    return adamItem_({ title: adamEsc_(m.label), sub: m.corto !== m.label ? adamEsc_(m.corto) : '', onclick: "adamStartTest_('" + o.id + "', '" + m.view + "', this)" });
  }).join('') + '</div>';
  var hayPend = o.tests.some(function (t) { return t.estado_certificacion === 'Borrador'; });
  html += '<div class="foot-actions">' +
    (hayPend ? '<button type="button" class="btn primary block" onclick="adamContinueOrder_(\'' + o.id + '\', this)">Continuar pruebas</button>' : '') +
    '<button type="button" class="btn block" onclick="adamOpenExpediente_(\'' + o.id + '\', this)">Revisar dictamen e informe</button>' +
    (adamOpenOrders_().length > 1 ? '<button type="button" class="btn block" onclick="showView(\'home\')">Cambiar de orden</button>' : '') + '</div>';
  body.innerHTML = html;
}

// ───────────────────────── Informes: órdenes y su estado de revisión ─────────────────────────
function adamRenderInformes_() {
  var body = document.getElementById('informesBody'); if (!body) return;
  var html = '<h1 class="page-title">Informes</h1><p class="page-sub">Revisa el dictamen de cada orden y genera su informe.</p>' + adamSyncNote_();
  var lista = adam.orders.filter(function (o) { return adam.showClosed ? true : o.estado !== 'Cerrada'; });
  if (!lista.length && (adam.ordersState === 'ok' || adam.ordersState === 'cache')) html += '<div class="empty-card"><h3>Sin órdenes para revisar</h3><p>Cuando registres pruebas en una orden, aparecerá aquí con su estado de revisión.</p><button type="button" class="btn primary block" onclick="adamNewOrder_()">Abrir orden de trabajo</button></div>';
  html += '<div class="access-list">' + lista.map(function (o) {
    return adamItem_({ plain: true, icon: ADAM_ICO_.informes, title: adamEsc_(o.numero) + ' · Transformador ' + adamEsc_(o.transformer.serial_number),
      sub: adamEsc_(o.site.client_name) + '<br>' + adamEsc_(adamOrderResumen_(o)) + (o.transformer.report_url ? ' · informe emitido' : '') + '<br>' + adamEtapaPill_(o.etapa),
      onclick: "adamOpenExpediente_('" + o.id + "', this)" });
  }).join('') + '</div>';
  if (adam.orders.some(function (o) { return o.estado === 'Cerrada'; })) html += '<div class="foot-actions"><button type="button" class="btn block" onclick="adam.showClosed = !adam.showClosed; adamRenderInformes_();">' + (adam.showClosed ? 'Ocultar órdenes cerradas' : 'Ver también las órdenes cerradas') + '</button></div>';
  body.innerHTML = html;
}

/** Criterios que aplica el servidor (mismas constantes que usa la vista previa de cada formulario). */
function adamCriterios_() {
  return ['TTR: error de relación ≤ ' + String(TOLERANCE_PERCENT).replace('.', ',') + ' % respecto de la relación esperada.',
    'Resistencia de devanados: desbalance ≤ ' + UNBALANCE_OBSERVE_THRESHOLD + ' % aceptable; hasta ' + UNBALANCE_THRESHOLD + ' % observado; mayor, rechazado.',
    'Resistencia de aislamiento: clasificación de DAR e IP de cada combinación.',
    'Aceite: número ácido ≤ ' + String(OIL_ACIDEZ_MAX).replace('.', ',') + ' mg KOH/g; tensión interfacial ≥ ' + OIL_TENSION_INTERFACIAL_MIN + ' dinas/cm; rigidez ≥ ' + OIL_RIGIDEZ_MIN + ' kV; agua ≤ ' + OIL_HUMEDAD_MAX + ' ppm; PCB < ' + OIL_PCB_LIMITE_PPM + ' ppm.'];
}

/** «Revisión del informe» dentro del expediente del equipo: qué falta antes de emitir, con una acción concreta por punto. */
function adamRenderReportReview_() {
  var host = document.getElementById('reportReviewPanel'), t = state.currentTransformer;
  if (!host || !t) return;
  var o = adamOrderForTransformer_(t.id), tests = (state.currentTests || []).filter(function (x) { return !o || x.order_id === o.id; });
  var items = [], pendientes = 0, primeraAccion = null;
  function add(done, titulo, sub, btnTxt, onclick) {
    if (!done) { pendientes++; if (!primeraAccion && onclick) primeraAccion = { txt: btnTxt, onclick: onclick }; }
    items.push('<div class="check-item' + (done ? ' done' : '') + '"><span class="ci-ico">' + (done ? ADAM_ICO_.check : ADAM_ICO_.reloj) + '</span><span class="ci-body"><span class="ci-title">' + titulo + '</span><br><span class="ci-sub">' + sub + '</span></span>' +
      (!done && onclick ? '<button type="button" class="btn" onclick="' + onclick + '">' + btnTxt + '</button>' : '') + '</div>');
  }
  ADAM_TESTS_.forEach(function (m) {
    if (!m.ofertado) return;                              // el aceite tiene informe propio; no condiciona el informe eléctrico
    if (t[m.ofertado] === false) return;                  // prueba fuera del alcance de este equipo
    var deTipo = tests.filter(function (x) { return x.test_type === m.type; }).sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
    var cert = deTipo.filter(function (x) { return x.estado_certificacion === 'Certificada'; })[0], borr = deTipo.filter(function (x) { return x.estado_certificacion === 'Borrador'; })[0];
    if (cert) add(true, 'Lecturas ' + m.corto, 'Dictamen registrado: ' + adamEsc_(cert.verdict || '—') + (cert.revisado_por ? ' · revisó ' + adamEsc_(cert.revisado_por) : ''));
    else if (borr && borr.verdict === 'PENDIENTE') {
      var cr = borr.calculated_results || {}, np = cr.pendingReadings || 0;
      add(false, 'Lecturas ' + m.corto, np ? (np === 1 ? '1 lectura pendiente' : np + ' lecturas pendientes') : 'Relación esperada por confirmar: completa la placa y guarda la prueba de nuevo.', 'Completar', "handleEditTestDraft_('" + borr.id + "')");
    }
    else if (borr) add(false, 'Lecturas ' + m.corto, adamCanCertify_() ? 'Capturadas. Falta tu dictamen (certificar o rechazar).' : 'Capturadas. Falta el dictamen de un Supervisor.',
      adamCanCertify_() ? 'Revisar' : 'Editar', adamCanCertify_() ? "openTestDetail_('" + borr.id + "')" : "handleEditTestDraft_('" + borr.id + "')");
    else add(false, 'Lecturas ' + m.corto, deTipo.length ? 'La última fue rechazada. Hay que registrarla de nuevo.' : 'Sin registrar', 'Registrar', "showView('" + m.view + "')");
  });
  // Curva de secado (opcional): no condiciona el informe; si está certificada entra resumida en el informe unificado
  var secados = tests.filter(function (x) { return x.test_type === 'SECADO' && x.estado_certificacion !== 'Rechazada'; }).sort(function (a, b) { return String(b.created_at).localeCompare(String(a.created_at)); });
  var secCert = secados.filter(function (x) { return x.estado_certificacion === 'Certificada'; })[0], secBorr = secados.filter(function (x) { return x.estado_certificacion === 'Borrador'; })[0];
  if (secCert) add(true, 'Curva de secado', 'Incluida, resumida, en el informe unificado (' + ((secCert.calculated_results || {}).total || '—') + ' registros).');
  else if (secBorr) add(true, 'Curva de secado', 'En captura (' + ((secBorr.calculated_results || {}).total || 0) + ' registros). Entra al informe cuando se certifique.');
  var placaOk = !!(parseDecimal_(t.hv_nominal_voltage) > 0 && parseDecimal_(t.lv_nominal_voltage) > 0 && t.vector_group);
  add(placaOk, 'Placa y conexión', placaOk ? adamEsc_(adamPlaca_(t)) + ' · ' + adamEsc_(t.vector_group) : 'Por confirmar: tensiones nominales y grupo de conexión (definen la relación esperada).', 'Completar', 'openEditTransformerModal_()');
  var responsables = tests.map(function (x) { return x.operador_nombre || x.tested_by; }).filter(function (v, i, a) { return v && a.indexOf(v) === i; });
  add(responsables.length > 0, 'Responsable', responsables.length ? adamEsc_(responsables.join(', ')) : 'Por asignar: se toma de quien registra las pruebas.');
  var firmante = adam.empresa && adam.empresa.firma_nombre;
  if (adam.empresa) add(!!firmante, 'Firmante del informe', firmante ? adamEsc_(firmante) + (adam.empresa.firma_cargo ? ' · ' + adamEsc_(adam.empresa.firma_cargo) : '') : 'Por configurar en Datos de la empresa.',
    state.role === 'Administrador' ? 'Configurar' : '', state.role === 'Administrador' ? "showView('empresa')" : '');

  var listo = pendientes === 0;
  var html = '<div class="review-panel"><h2>Revisión del informe</h2><p class="rp-sub">' + (o ? adamEsc_(o.numero) + ' · ' : '') + 'Transformador ' + adamEsc_(t.serial_number) + '</p>' +
    (listo ? '<div class="notice ok"><h3>Listo para generar el informe</h3><p>El dictamen técnico ya fue registrado.</p></div>'
           : '<div class="notice warn"><h3>Pendiente de dictamen</h3><p>Faltan datos para completar la evaluación.</p></div>') +
    '<h4>Antes de emitir</h4><div class="check-list">' + items.join('') + '</div>' +
    '<h4>Criterio aplicado</h4><div class="criteria-box"><ul style="margin:0;padding-left:18px;">' + adamCriterios_().map(function (c) { return '<li>' + adamEsc_(c) + '</li>'; }).join('') + '</ul></div>' +
    '<div class="rp-actions">';
  if (listo && adamCanCertify_()) html += '<button type="button" class="btn primary block" onclick="handleCertifyElectricalReport_()">Generar PDF del informe</button>';
  else if (!listo && primeraAccion) html += '<button type="button" class="btn primary block" onclick="' + primeraAccion.onclick + '">Completar captura</button>';
  html += '<button type="button" class="btn block" onclick="adamPreviewReport_(this)">Vista previa PDF' + (listo ? '' : ' · Borrador') + '</button>';
  if (adamCanOfertas_()) html += '<button type="button" class="btn block" onclick="adamOfNew_({ site_id: \'' + t.site_id + '\', transformer_id: \'' + t.id + '\', order_id: \'' + (o ? o.id : '') + '\' })">Crear oferta para este equipo</button>';
  if (o && adamCanCertify_()) html += '<button type="button" class="btn ghost block" onclick="adamCloseOrder_(\'' + o.id + '\')">Cerrar la orden ' + adamEsc_(o.numero) + '</button>';
  html += '</div></div>';
  // El aviso de avance de la base (generación del informe) se muestra junto al botón que lo dispara, no arriba de la pantalla.
  var st = document.getElementById('certifyElectricalStatus');
  if (st && st.parentNode) st.parentNode.removeChild(st);
  host.innerHTML = html;
  if (st) { var acts = host.querySelector('.rp-actions'); acts.insertBefore(st, acts.firstChild); st.style.margin = '0'; st.classList.toggle('adam-oculto', !listo); }
}

/** Detalle de una prueba: además de las lecturas, deja registrar el dictamen ahí mismo (o dice por qué todavía no se puede). */
var adamBaseOpenTestDetail_ = openTestDetail_;
openTestDetail_ = function (testId) {
  adamBaseOpenTestDetail_(testId);
  var t = state.currentTests.filter(function (x) { return x.id === testId; })[0], body = document.getElementById('testDetailModalBody');
  if (!t || !body) return;
  var obs = t.raw_readings && t.raw_readings.observaciones;
  if (obs) body.insertAdjacentHTML('beforeend', '<div class="criteria-box"><strong>Observaciones:</strong> ' + adamEsc_(obs) + '</div>');
  if (t.estado_certificacion !== 'Borrador') return;
  var editar = '<button type="button" class="btn block" onclick="closeTestDetailModal_(); handleEditTestDraft_(\'' + t.id + '\')">' + (t.verdict === 'PENDIENTE' ? 'Completar captura' : 'Editar lecturas') + '</button>';
  if (t.verdict === 'PENDIENTE') body.insertAdjacentHTML('beforeend', '<div class="notice warn"><h3 style="font-size:16px;">Tiene datos pendientes</h3><p>Todavía no admite dictamen: faltan lecturas o la relación esperada.</p></div>' + editar);
  else if (!adamCanCertify_()) body.insertAdjacentHTML('beforeend', '<div class="notice warn"><h3 style="font-size:16px;">Pendiente de dictamen</h3><p>Lo registra un Supervisor o Administrador.</p></div>' + editar);
  else body.insertAdjacentHTML('beforeend', '<div class="notice info"><h3 style="font-size:16px;">Registrar dictamen</h3><p>Resultado preliminar: ' + adamEsc_(t.verdict || '—') + '. Al registrarlo, la prueba queda definitiva.</p></div>' +
    '<button type="button" class="btn primary block" onclick="adamDictamen_(\'' + t.id + '\', \'certificar\', this)">Certificar prueba</button>' +
    '<button type="button" class="btn block" onclick="adamDictamen_(\'' + t.id + '\', \'rechazar\', this)">Rechazar prueba</button>' + editar);
};
function adamDictamen_(testId, accion, btn) {
  if (accion === 'rechazar' && btn.dataset.confirmado !== '1') { btn.dataset.confirmado = '1'; btn.textContent = 'Confirmar rechazo (queda registrado)'; btn.style.color = 'var(--danger)'; return; }
  btn.disabled = true;
  callApi(accion === 'certificar' ? 'certifyTest' : 'rejectTest', 'POST', { id: testId }).then(function () {
    return callApi('listTests', 'GET', { transformer_id: state.currentTransformerId });
  }).then(function (tests) {
    state.currentTests = tests || []; saveDraft_('ah_cache_tests_' + state.currentTransformerId, state.currentTests);
    closeTestDetailModal_(); renderDetail(); showToast_(accion === 'certificar' ? 'Dictamen registrado: prueba certificada' : 'Prueba rechazada', 'success'); adamLoadOrders_(true);
  }).catch(function (err) {
    btn.disabled = false;
    if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 7000);
  });
}
function adamPreviewReport_(btn) {
  var t = state.currentTransformer; if (!t) return;
  var o = adamOrderForTransformer_(t.id);
  btn.disabled = true; var txt = btn.textContent; btn.innerHTML = '<span class="spinner"></span>&nbsp; Generando vista previa…';
  callApi('previewReportDraft', 'POST', { transformer_id: t.id, order_id: o ? o.id : '' }).then(function (r) {
    adamShowPdf_('Vista previa del informe', r.pdf_base64, 'Borrador informe ' + t.serial_number + '.pdf',
      'Documento de revisión rotulado <strong>BORRADOR</strong>: no es el informe emitido ni consume número de informe.' + (r.pendientes && r.pendientes.length ? '<br>Pendiente: ' + adamEsc_(r.pendientes.join(' · ')) : ''));
  }).catch(function (err) { if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 7000); })
    .then(function () { btn.disabled = false; btn.textContent = txt; });
}

// ───────────────────────── Datos de la empresa ─────────────────────────
function adamLoadEmpresa_() {
  return callApi('getEmpresaConfig', 'GET', {}).then(function (c) { adam.empresa = c || {}; var det = document.getElementById('view-detail'); if (det && !det.hidden) adamRenderReportReview_(); return adam.empresa; })
    .catch(function () { return adam.empresa; });
}
function adamRenderEmpresa_() {
  var body = document.getElementById('empresaBody'); if (!body) return;
  var c = adam.empresa || {};
  function campo(k, label, nota, attrs) { return '<div class="field"><label for="emp_' + k + '">' + label + '</label><input id="emp_' + k + '" value="' + adamEsc_(c[k]) + '" ' + (attrs || '') + '>' + (nota ? '<div class="field-note">' + nota + '</div>' : '') + '</div>'; }
  body.innerHTML = '<h1 class="page-title">Datos de la empresa</h1><p class="page-sub">Aparecen en las ofertas y en los informes. Lo que dejes vacío no se imprime.</p>' +
    '<form class="of-form" id="empresaForm">' +
    campo('nit', 'RIF') + campo('telefono', 'Teléfono', '', 'inputmode="tel"') + campo('correo', 'Correo', '', 'inputmode="email"') + campo('direccion', 'Dirección') + campo('ciudad', 'Ciudad') +
    '<h2 class="sec-title" style="margin:8px 0 0;">Firma</h2>' + campo('firma_nombre', 'Nombre de quien firma', 'Sale como firmante de los informes y, si la oferta lo pide, de las ofertas.') + campo('firma_cargo', 'Cargo') +
    '<h2 class="sec-title" style="margin:8px 0 0;">Valores con los que arranca una oferta</h2>' +
    '<div class="field"><label for="emp_moneda">Moneda</label><select id="emp_moneda"><option value="">Sin definir</option><option value="COP"' + (c.moneda === 'COP' ? ' selected' : '') + '>COP · peso colombiano</option><option value="USD"' + (c.moneda === 'USD' ? ' selected' : '') + '>USD · dólar</option></select></div>' +
    '<div class="of-row2">' + campo('iva_pct', 'IVA (%)', '', 'type="text" inputmode="decimal"') + campo('descuento_pct', 'Descuento (%)', '', 'type="text" inputmode="decimal"') + '</div>' +
    '<div class="of-row2">' + campo('vigencia_dias', 'Vigencia (días)', '', 'type="text" inputmode="numeric"') + campo('prefijo_oferta', 'Prefijo del número', 'Ejemplo: OF → OF-0001') + '</div>' +
    '<div class="field"><label for="emp_forma_pago">Forma de pago habitual</label><textarea id="emp_forma_pago">' + adamEsc_(c.forma_pago) + '</textarea></div>' +
    '<div class="field"><label for="emp_garantia">Garantía habitual</label><textarea id="emp_garantia">' + adamEsc_(c.garantia) + '</textarea></div>' +
    '<span class="status-line" id="empresaStatus" hidden></span>' +
    '<div class="foot-actions"><button class="btn primary block" type="submit" id="empresaSaveBtn">Guardar datos</button></div></form>';
  document.getElementById('empresaForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var cfg = {}, st = document.getElementById('empresaStatus'), btn = document.getElementById('empresaSaveBtn');
    ['nit', 'telefono', 'correo', 'direccion', 'ciudad', 'firma_nombre', 'firma_cargo', 'iva_pct', 'descuento_pct', 'moneda', 'vigencia_dias', 'prefijo_oferta', 'forma_pago', 'garantia'].forEach(function (k) { cfg[k] = document.getElementById('emp_' + k).value.trim(); });
    btn.disabled = true; setStatus_(st, 'Guardando…', false);
    callApi('saveEmpresaConfig', 'POST', { config: cfg }).then(function (c2) { adam.empresa = c2; setStatus_(st, '', false); showToast_('Datos guardados', 'success'); })
      .catch(function (err) { if (err.status !== 402 && err.status !== 403) setStatus_(st, formatNetworkAwareError_(err), false, true); })
      .then(function () { btn.disabled = false; });
  });
  if (!adam.empresa) adamLoadEmpresa_().then(function (c3) { if (c3 && !document.getElementById('view-empresa').hidden) adamRenderEmpresa_(); });
}

// ───────────────────────── Ofertas ─────────────────────────
var ADAM_OF_STEPS_ = ['Cliente', 'Alcance', 'Precios', 'Resumen'];
var ADAM_OF_LISTAS_ = ['actividades', 'pruebas', 'materiales', 'entregables', 'exclusiones'];

function adamOfBlank_(link) {
  var c = adam.empresa || {};
  return { id: '', codigo: '', estado: 'Borrador', site_id: (link && link.site_id) || '', transformer_id: (link && link.transformer_id) || '', order_id: (link && link.order_id) || '', titulo: '',
    data: { atencion: '', ubicacion: '', resumen: '', objetivo: '', actividades: '', pruebas: '', materiales: '', entregables: '', exclusiones: '', items: [],
      moneda: c.moneda || '', iva_pct: c.iva_pct === '' || c.iva_pct === undefined ? '' : String(c.iva_pct).replace('.', ','), descuento_pct: c.descuento_pct === '' || c.descuento_pct === undefined ? '' : String(c.descuento_pct).replace('.', ','),
      vigencia_dias: c.vigencia_dias === '' || c.vigencia_dias === undefined ? '' : String(c.vigencia_dias), plazo: '', forma_pago: c.forma_pago || '', garantia: c.garantia || '', notas: '', incluir_firma: true },
    sync: 'nuevo', syncMsg: '' };
}
/** Del servidor (listas como arreglos, números como números) al formulario (texto, una línea por elemento, coma decimal). */
function adamOfFromServer_(o) {
  var d = o.data || {}, of = adamOfBlank_();
  function txt(n) { return n === '' || n === null || n === undefined ? '' : String(n).replace('.', ','); }
  of.id = o.id; of.codigo = o.codigo || ''; of.estado = o.estado; of.site_id = o.site_id || ''; of.transformer_id = o.transformer_id || ''; of.order_id = o.order_id || ''; of.titulo = o.titulo || '';
  ['atencion', 'ubicacion', 'resumen', 'objetivo', 'plazo', 'forma_pago', 'garantia', 'notas'].forEach(function (k) { of.data[k] = d[k] || ''; });
  ADAM_OF_LISTAS_.forEach(function (k) { of.data[k] = (d[k] || []).join('\n'); });
  of.data.items = (d.items || []).map(function (it) { return { descripcion: it.descripcion || '', unidad: it.unidad || 'UN', cantidad: txt(it.cantidad), unitario: txt(it.unitario) }; });
  of.data.moneda = d.moneda || ''; of.data.iva_pct = txt(d.iva_pct); of.data.descuento_pct = txt(d.descuento_pct); of.data.vigencia_dias = txt(d.vigencia_dias); of.data.incluir_firma = d.incluir_firma !== false;
  of.sync = 'sincronizado'; of.pdf_url = o.pdf_url || ''; of.version = o.version || 0;
  return of;
}
function adamOfPayload_(of) {
  var d = of.data, out = { id: of.id, site_id: of.site_id, transformer_id: of.transformer_id, order_id: of.order_id, titulo: of.titulo, data: {} };
  ['atencion', 'ubicacion', 'resumen', 'objetivo', 'plazo', 'forma_pago', 'garantia', 'notas', 'moneda'].forEach(function (k) { out.data[k] = d[k]; });
  ADAM_OF_LISTAS_.forEach(function (k) { out.data[k] = String(d[k] || '').split(/\r?\n/).map(function (x) { return x.trim(); }).filter(Boolean); });
  // Los números viajan como texto con punto decimal: se conserva la precisión digitada y el vacío sigue siendo vacío.
  function n(v) { var x = adamNum_(v); return x === null || isNaN(x) ? '' : String(v).trim().replace(',', '.'); }
  out.data.items = d.items.map(function (it) { return { descripcion: it.descripcion, unidad: it.unidad, cantidad: n(it.cantidad), unitario: n(it.unitario) }; });
  out.data.iva_pct = n(d.iva_pct); out.data.descuento_pct = n(d.descuento_pct); out.data.vigencia_dias = n(d.vigencia_dias); out.data.incluir_firma = d.incluir_firma;
  return out;
}
/**
 * Totales en vivo. RÉPLICA de AdamDocs.calcPresupuesto (el servidor manda; si se cambia una, se cambia la otra):
 *   partida = cantidad × unitario · subtotal = Σ · descuento = subtotal × % · base = subtotal − descuento · IVA = base × % · total = base + IVA
 * Cada valor se redondea a la precisión de la moneda (COP entero, USD centavos).
 * Caso conocido: 2 × 1.250.000 + 1 × 480.000, descuento 5 %, IVA 19 % → subtotal 2.980.000, descuento 149.000, IVA 537.890, total 3.368.890.
 */
function adamOfCalc_(d) {
  var f = Math.pow(10, d.moneda === 'USD' ? 2 : 0), rd = function (v) { return Math.round(v * f) / f; }, subtotal = 0, completas = d.items.length > 0;
  d.items.forEach(function (it) {
    var c = adamNum_(it.cantidad), u = adamNum_(it.unitario);
    if (c === null || isNaN(c) || !(c > 0) || u === null || isNaN(u) || u < 0) { completas = false; return; }
    subtotal = rd(subtotal + rd(c * u));
  });
  var iva = adamNum_(d.iva_pct), desc = adamNum_(d.descuento_pct), descuento = rd(subtotal * (desc && !isNaN(desc) ? desc : 0) / 100), base = rd(subtotal - descuento), vIva = rd(base * (iva && !isNaN(iva) ? iva : 0) / 100);
  return { completas: completas, definido: completas && iva !== null && !isNaN(iva), subtotal: subtotal, descuento: descuento, base: base, iva: vIva, total: rd(base + vIva), ivaPct: iva, descPct: desc };
}
/** Qué falta para emitir (misma lista que faltantesOferta_ del servidor, que es quien decide al emitir). */
function adamOfFaltantes_(of) {
  var d = of.data, f = [], calc = adamOfCalc_(d);
  if (!of.site_id) f.push({ paso: 1, campo: 'of_site', m: 'Selecciona el cliente' });
  if (!of.titulo.trim()) f.push({ paso: 1, campo: 'of_titulo', m: 'Escribe el título del servicio' });
  if (!d.objetivo.trim() && !d.actividades.trim()) f.push({ paso: 2, campo: 'of_objetivo', m: 'Describe el alcance: el objetivo o al menos una actividad' });
  if (!d.items.length) f.push({ paso: 3, campo: 'of_add_item', m: 'Agrega al menos una partida' });
  d.items.forEach(function (it, i) {
    var c = adamNum_(it.cantidad), u = adamNum_(it.unitario), n = 'Partida ' + (i + 1) + ': ';
    if (!it.descripcion.trim()) f.push({ paso: 3, item: i, m: n + 'falta la descripción' });
    if (c === null || isNaN(c) || !(c > 0)) f.push({ paso: 3, item: i, m: n + 'falta la cantidad' });
    if (u === null) f.push({ paso: 3, item: i, m: n + 'falta el precio unitario' }); else if (isNaN(u)) f.push({ paso: 3, item: i, m: n + 'el precio no es un número válido' });
  });
  if (!d.moneda) f.push({ paso: 3, campo: 'of_moneda', m: 'Selecciona la moneda' });
  var iva = adamNum_(d.iva_pct), desc = adamNum_(d.descuento_pct), vig = adamNum_(d.vigencia_dias);
  if (iva === null) f.push({ paso: 3, campo: 'of_iva', m: 'Indica el IVA (puede ser 0 %)' }); else if (isNaN(iva) || iva > 100) f.push({ paso: 3, campo: 'of_iva', m: 'El IVA debe ser un número entre 0 y 100' });
  if (desc !== null && (isNaN(desc) || desc > 100)) f.push({ paso: 3, campo: 'of_desc', m: 'El descuento debe ser un número entre 0 y 100' });
  if (vig === null || isNaN(vig) || vig < 1 || vig > 365 || vig % 1 !== 0) f.push({ paso: 4, campo: 'of_vigencia', m: 'Indica la vigencia en días (1 a 365)' });
  if (d.items.length && !f.some(function (x) { return x.paso === 3; }) && !(calc.total > 0)) f.push({ paso: 3, campo: 'of_add_item', m: 'El total de la oferta es cero' });
  return f;
}

function adamLoadOfertas_() {
  var cached = loadDraft_('ah_cache_ofertas');
  if (cached && !adam.ofertas.length) { adam.ofertas = cached; adam.ofertasState = 'cache'; }
  else if (!adam.ofertas.length) adam.ofertasState = 'loading';
  return callApi('listOfertas', 'GET', {}).then(function (l) { adam.ofertas = l || []; adam.ofertasState = 'ok'; saveDraft_('ah_cache_ofertas', adam.ofertas); })
    .catch(function (err) { if (err.status === 402 || err.status === 403) return; adam.ofertasState = adam.ofertas.length ? 'cache-error' : 'error'; adam.ofertasError = formatNetworkAwareError_(err); })
    .then(function () { if (!adam.of && document.getElementById('view-ofertas') && !document.getElementById('view-ofertas').hidden) adamRenderOfertasList_(); });
}
function adamRenderOfertas_() {
  if (!document.getElementById('ofertasBody')) return;
  if (!adam.empresa) adamLoadEmpresa_();
  if (adam.of) { adamRenderOfEditor_(); return; }
  adamRenderOfertasList_(); adamLoadOfertas_();
}
function adamOfEstadoPill_(e) {
  var cls = { Borrador: 'warn', Emitida: 'info', Aceptada: 'ok', Rechazada: 'bad', Anulada: 'neutral' }[e] || 'neutral';
  return '<span class="state-pill ' + cls + '">' + adamEsc_(e) + '</span>';
}
function adamRenderOfertasList_() {
  var body = document.getElementById('ofertasBody'); if (!body) return;
  var html = '<h1 class="page-title">Ofertas</h1><p class="page-sub">Prepara, revisa y genera las ofertas en PDF.</p>';
  var local = loadDraft_('ah_oferta_local');
  if (local && local.sync !== 'sincronizado') html += '<div class="notice info"><h3 style="font-size:16px;">Hay una oferta guardada en este dispositivo</h3><p>' + adamEsc_(local.titulo || 'Sin título') + ' · sin sincronizar</p></div><button type="button" class="btn block" style="margin:8px 0 14px;" onclick="adamOfResumeLocal_()">Continuar esa oferta</button>';
  if (adam.ofertasState === 'loading') html += adamBusy_('Cargando ofertas…');
  if (adam.ofertasState === 'error') html += '<div class="notice warn"><h3>No se pudo cargar</h3><p>' + adamEsc_(adam.ofertasError) + '</p></div><button class="btn block" onclick="adamRenderOfertas_()">Reintentar</button>';
  if (adam.ofertasState === 'cache-error') html += '<p class="sync-note warn">Mostrando lo guardado en este dispositivo. ' + adamEsc_(adam.ofertasError) + '</p>';
  if (!adam.ofertas.length && adam.ofertasState === 'ok') html += '<div class="empty-card"><h3>Todavía no hay ofertas</h3><p>Crea la primera desde aquí o desde el expediente de un equipo.</p></div>';
  html += '<div class="access-list">' + adam.ofertas.map(function (o) {
    return adamItem_({ plain: true, icon: ADAM_ICO_.ofertas, title: adamEsc_(o.codigo || 'Sin número') + ' · ' + adamEsc_(o.titulo || 'Sin título'),
      sub: adamEsc_(o.cliente_nombre || 'Cliente por definir') + ' · ' + (o.total > 0 ? adamMoney_(o.total, o.moneda) : 'Total por calcular') + '<br>' + adamOfEstadoPill_(o.estado) + ' <span style="font-size:12.5px;">' + fmtDate_(o.updated_at) + '</span>',
      onclick: "adamOfOpen_('" + o.id + "', this)" });
  }).join('') + '</div><div class="foot-actions sticky"><button type="button" class="btn primary block" onclick="adamOfNew_()">Nueva oferta</button></div>';
  body.innerHTML = html;
}
function adamOfNew_(link) {
  if (!adamCanOfertas_()) return;
  var arrancar = function () { adam.of = adamOfBlank_(link); adam.ofStep = 1; adam.ofTransformers = []; showView('ofertas'); if (adam.of.site_id) adamOfLoadTransformers_(); };
  if (adam.empresa) arrancar(); else adamLoadEmpresa_().then(arrancar);
}
function adamOfResumeLocal_() { var l = loadDraft_('ah_oferta_local'); if (!l) return; adam.of = l; adam.ofStep = 1; adam.ofTransformers = []; adamRenderOfEditor_(); if (l.site_id) adamOfLoadTransformers_(); }
function adamOfOpen_(id, btn) {
  if (btn) btn.disabled = true;
  callApi('getOferta', 'GET', { id: id }).then(function (o) {
    if (o.estado === 'Borrador') { adam.of = adamOfFromServer_(o); adam.ofStep = 1; adam.ofTransformers = []; adamRenderOfEditor_(); if (o.site_id) adamOfLoadTransformers_(); }
    else adamOfActions_(o);
  }).catch(function (err) { if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000); })
    .then(function () { if (btn && btn.isConnected) btn.disabled = false; });
}
/** Oferta ya emitida: abrir el PDF y registrar su estado comercial (separado del informe técnico). */
function adamOfActions_(o) {
  var h = '<div class="of-summary"><div class="os-row"><span>Cliente</span><span>' + adamEsc_(o.cliente_nombre) + '</span></div><div class="os-row"><span>Total</span><span>' + adamMoney_(o.total, o.moneda) + '</span></div>' +
    '<div class="os-row"><span>Estado</span><span>' + adamOfEstadoPill_(o.estado) + '</span></div>' + (o.vigencia_hasta ? '<div class="os-row"><span>Vigente hasta</span><span>' + fmtDate_(o.vigencia_hasta) + '</span></div>' : '') +
    (o.version > 1 ? '<div class="os-row"><span>Versión</span><span>' + o.version + '</span></div>' : '') + '</div>';
  if (o.pdf_url) h += '<a class="btn primary block" href="' + adamEsc_(o.pdf_url) + '" target="_blank" rel="noopener">Abrir PDF</a><button type="button" class="btn block" onclick="adamCopy_(\'' + adamEsc_(o.pdf_url) + '\')">Copiar enlace del PDF</button>';
  if (o.estado === 'Emitida') h += '<button type="button" class="btn block" onclick="adamOfEstado_(\'' + o.id + '\', \'aceptar\')">Marcar como aceptada</button><button type="button" class="btn block" onclick="adamOfEstado_(\'' + o.id + '\', \'rechazar\')">Marcar como rechazada</button>';
  if (o.estado === 'Emitida' || o.estado === 'Rechazada') h += '<button type="button" class="btn block" onclick="adamOfEstado_(\'' + o.id + '\', \'nueva_version\')">Nueva versión (editar y volver a emitir)</button>';
  if (state.role === 'Administrador' && o.estado !== 'Anulada') h += '<div class="field"><label for="adamAnularMotivo">Motivo de la anulación</label><input id="adamAnularMotivo" placeholder="Mínimo 10 caracteres"></div><button type="button" class="btn ghost block" style="color:var(--danger);" onclick="adamOfEstado_(\'' + o.id + '\', \'anular\')">Anular oferta</button>';
  adamModalOpen_('Oferta ' + (o.codigo || ''), h);
}
function adamCopy_(texto) {
  (navigator.clipboard ? navigator.clipboard.writeText(texto) : Promise.reject()).then(function () { showToast_('Enlace copiado', 'success'); }, function () { showToast_('No se pudo copiar. Abre el PDF y copia el enlace desde el navegador.', 'warning', 6000); });
}
function adamOfEstado_(id, accion) {
  var payload = { id: id, accion: accion };
  if (accion === 'anular') payload.motivo = (document.getElementById('adamAnularMotivo') || {}).value || '';
  callApi('setOfertaEstado', 'POST', payload).then(function () {
    adamModalClose_(); showToast_({ aceptar: 'Oferta marcada como aceptada', rechazar: 'Oferta marcada como rechazada', nueva_version: 'Lista para editar la nueva versión', anular: 'Oferta anulada' }[accion], 'success');
    if (accion === 'nueva_version') adamOfOpen_(id); else adamLoadOfertas_();
  }).catch(function (err) { if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000); });
}

// —— Editor (4 pasos) ——
function adamOfLoadTransformers_() {
  var of = adam.of; if (!of || !of.site_id) { adam.ofTransformers = []; return; }
  var siteId = of.site_id, cached = loadDraft_('ah_cache_transformers_' + siteId);
  if (cached) adam.ofTransformers = cached;
  callApi('listTransformers', 'GET', { site_id: siteId }).then(function (l) {
    if (!adam.of || adam.of.site_id !== siteId) return;
    adam.ofTransformers = l || []; saveDraft_('ah_cache_transformers_' + siteId, adam.ofTransformers);
    if (adam.ofStep === 1) adamOfRenderEquipoSelect_();
  }).catch(function () { /* el vínculo con un equipo es opcional */ });
}
function adamOfRenderEquipoSelect_() {
  var sel = document.getElementById('of_equipo'); if (!sel) return;
  var of = adam.of;
  sel.innerHTML = '<option value="">Sin equipo vinculado</option>' + adam.ofTransformers.map(function (t) { return '<option value="' + t.id + '"' + (t.id === of.transformer_id ? ' selected' : '') + '>' + adamEsc_(t.serial_number) + (adamPlaca_(t) ? ' · ' + adamEsc_(adamPlaca_(t)) : '') + '</option>'; }).join('');
}
/** Cada cambio queda guardado en este dispositivo al instante; la sincronización con el servidor es explícita («Guardar borrador»). */
function adamOfTouch_() {
  var of = adam.of; if (!of) return;
  if (of.sync === 'sincronizado') of.sync = 'local';
  if (of.sync === 'nuevo') of.sync = 'local';
  saveDraft_('ah_oferta_local', of);
  var s = document.getElementById('ofSync'); if (s) s.outerHTML = adamOfSyncHtml_();
}
function adamOfSet_(k, v) { adam.of[k] = v; adamOfTouch_(); }
function adamOfSetD_(k, v) { adam.of.data[k] = v; adamOfTouch_(); if (k === 'moneda' || k === 'iva_pct' || k === 'descuento_pct') adamOfRenderTotals_(); }
function adamOfSyncHtml_() {
  var of = adam.of, cls = 'sync-note', txt;
  if (of.sync === 'sincronizado') txt = 'Sincronizado';
  else if (of.sync === 'guardando') txt = 'Guardando…';
  else if (of.sync === 'error') { cls += ' warn'; txt = 'Guardado en este dispositivo · no se pudo sincronizar: ' + adamEsc_(of.syncMsg) + ' <button type="button" onclick="adamOfSave_()">Reintentar</button>'; }
  else txt = 'Guardado en este dispositivo · sin sincronizar';
  return '<p class="' + cls + '" id="ofSync">' + txt + '</p>';
}
function adamOfGo_(step, focusId) {
  adam.ofStep = Math.max(1, Math.min(4, step)); adamRenderOfEditor_(); window.scrollTo(0, 0);
  if (focusId) setTimeout(function () { var el = document.getElementById(focusId); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }, 60);
}
function adamOfExit_() { adam.of = null; adamRenderOfertas_(); window.scrollTo(0, 0); }

function adamRenderOfEditor_() {
  var body = document.getElementById('ofertasBody'), of = adam.of; if (!body || !of) return;
  var d = of.data, falt = adamOfFaltantes_(of), site = state.sites.filter(function (s) { return s.id === of.site_id; })[0];
  var trf = adam.ofTransformers.filter(function (t) { return t.id === of.transformer_id; })[0] || (state.currentTransformer && state.currentTransformer.id === of.transformer_id ? state.currentTransformer : null);
  var orden = of.order_id ? adamOrderById_(of.order_id) : null;
  var sub = 'Borrador' + (trf ? ' · Vinculada a ' + adamEsc_(trf.serial_number) : '') + (orden ? ' · ' + adamEsc_(orden.numero) : '');
  var html = '<button type="button" class="adam-back" onclick="adamOfExit_()">' + ADAM_ICO_.atras + 'Ofertas</button>' +
    '<h1 class="page-title">' + (of.codigo ? 'Oferta ' + adamEsc_(of.codigo) : 'Nueva oferta') + '</h1><p class="of-head-sub">' + sub + '</p>' + adamOfSyncHtml_() +
    '<ol class="steps">' + ADAM_OF_STEPS_.map(function (label, i) {
      var n = i + 1, pend = falt.some(function (x) { return x.paso === n; });
      var cls = n === adam.ofStep ? 'current' : (pend ? (n < adam.ofStep ? 'pending-data' : '') : (n < adam.ofStep ? 'done' : ''));
      return '<li class="' + cls + '"><button type="button" onclick="adamOfGo_(' + n + ')" aria-label="Paso ' + n + ': ' + label + (n === adam.ofStep ? ' (actual)' : (cls === 'done' ? ' (completo)' : (cls === 'pending-data' ? ' (con datos pendientes)' : ''))) + '"' + (n === adam.ofStep ? ' aria-current="step"' : '') + '>' +
        '<span class="st-dot">' + (cls === 'done' ? '✓' : n) + '</span><span class="st-label">' + label + '</span></button></li>';
    }).join('') + '</ol><div class="of-form">';

  function ta(id, key, label, nota, ph) { return '<div class="field"><label for="' + id + '">' + label + '</label><textarea id="' + id + '" placeholder="' + (ph || '') + '" oninput="adamOfSetD_(\'' + key + '\', this.value)">' + adamEsc_(d[key]) + '</textarea>' + (nota ? '<div class="field-note">' + nota + '</div>' : '') + '</div>'; }
  function inp(id, key, label, attrs, nota) { return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" value="' + adamEsc_(d[key]) + '" ' + (attrs || '') + ' oninput="adamOfSetD_(\'' + key + '\', this.value)">' + (nota ? '<div class="field-note">' + nota + '</div>' : '') + '</div>'; }
  var UNA = 'Una por línea.';

  if (adam.ofStep === 1) {
    html += '<div class="field"><label for="of_site">Cliente</label><select id="of_site" onchange="adamOfSetSite_(this.value)"><option value="">Seleccionar</option>' +
      state.sites.map(function (s) { return '<option value="' + s.id + '"' + (s.id === of.site_id ? ' selected' : '') + '>' + adamEsc_(s.client_name) + ' · ' + adamEsc_(s.project_name) + '</option>'; }).join('') + '</select>' +
      '<div class="field-note">¿No está en la lista? Regístralo en <a href="#" onclick="showView(\'sites\'); return false;">Clientes</a> y vuelve: la oferta queda guardada.</div></div>' +
      inp('of_atencion', 'atencion', 'Atención a (opcional)', 'placeholder="Persona de contacto"') +
      '<div class="field"><label for="of_equipo">Equipo vinculado (opcional)</label><select id="of_equipo" onchange="adamOfSetEquipo_(this.value)"><option value="">Sin equipo vinculado</option></select>' +
      (orden ? '<div class="field-note">Orden vinculada: ' + adamEsc_(orden.numero) + '</div>' : '') + '</div>' +
      '<div class="field"><label for="of_titulo">Título del servicio</label><input id="of_titulo" value="' + adamEsc_(of.titulo) + '" placeholder="Qué se ofrece, en una línea" oninput="adamOfSet_(\'titulo\', this.value)"></div>' +
      inp('of_ubicacion', 'ubicacion', 'Ubicación del servicio (opcional)', '', site ? 'Vacío = dirección registrada del cliente.' : '') +
      ta('of_resumen', 'resumen', 'Resumen para la portada (opcional)');
  } else if (adam.ofStep === 2) {
    html += (site ? '<div><span class="of-link-chip">' + adamEsc_(site.client_name) + '</span>' + (trf ? '<span class="of-link-chip">' + adamEsc_(trf.serial_number) + '</span>' : '') + '</div>' : '') +
      ta('of_objetivo', 'objetivo', 'Objetivo del servicio') + ta('of_actividades', 'actividades', 'Actividades', UNA) + ta('of_pruebas', 'pruebas', 'Inspecciones y pruebas incluidas (opcional)', UNA) +
      ta('of_materiales', 'materiales', 'Materiales y repuestos (opcional)', UNA) + ta('of_entregables', 'entregables', 'Entregables (opcional)', UNA) + ta('of_exclusiones', 'exclusiones', 'Exclusiones (opcional)', UNA);
  } else if (adam.ofStep === 3) {
    html += '<h2 class="sec-title" style="margin:0;">Partidas de la oferta<button type="button" class="sec-link" id="of_add_item" onclick="adamOfEditItem_(-1)">+ Añadir</button></h2>' +
      (d.items.length ? '' : '<div class="empty-card"><p style="margin:0;">Aún no hay partidas. Toca «+ Añadir».</p></div>') +
      d.items.map(function (it, i) {
        var c = adamNum_(it.cantidad), u = adamNum_(it.unitario), okC = c !== null && !isNaN(c) && c > 0, okU = u !== null && !isNaN(u);
        return '<button type="button" class="of-item' + (!okC || !okU || !it.descripcion.trim() ? ' missing' : '') + '" id="of_item_' + i + '" onclick="adamOfEditItem_(' + i + ')">' +
          '<span class="oi-desc">' + (adamEsc_(it.descripcion) || 'Partida sin descripción') + '</span><span class="oi-line"><span>' + (okC ? 'Cantidad ' + adamEsc_(it.cantidad) + ' ' + adamEsc_(it.unidad) : '<span class="oi-pend">Cantidad pendiente</span>') + '</span>' +
          '<span>' + (okU ? (okC ? adamMoney_(Math.round(c * u * 100) / 100, d.moneda) : adamMoney_(u, d.moneda) + ' c/u') : '<span class="oi-pend">Precio pendiente</span>') + '</span></span></button>';
      }).join('') +
      '<div class="of-row2"><div class="field"><label for="of_moneda">Moneda</label><select id="of_moneda" onchange="adamOfSetD_(\'moneda\', this.value); adamRenderOfEditor_();"><option value="">Seleccionar</option><option value="COP"' + (d.moneda === 'COP' ? ' selected' : '') + '>COP</option><option value="USD"' + (d.moneda === 'USD' ? ' selected' : '') + '>USD</option></select></div>' +
      inp('of_iva', 'iva_pct', 'IVA (%)', 'type="text" inputmode="decimal" placeholder="Indicar"') + '</div>' +
      inp('of_desc', 'descuento_pct', 'Descuento (%) (opcional)', 'type="text" inputmode="decimal" placeholder="0"') +
      '<div id="ofTotals"></div>';
  } else {
    var calc = adamOfCalc_(d);
    html += '<div class="of-summary"><div class="os-row"><span>Cliente</span><span>' + (site ? adamEsc_(site.client_name) : 'Por definir') + '</span></div><div class="os-row"><span>Servicio</span><span>' + (adamEsc_(of.titulo) || 'Por definir') + '</span></div>' +
      (trf ? '<div class="os-row"><span>Equipo</span><span>' + adamEsc_(trf.serial_number) + (orden ? ' · ' + adamEsc_(orden.numero) : '') + '</span></div>' : '') +
      '<div class="os-row"><span>Partidas</span><span>' + d.items.length + '</span></div><div class="os-row"><span>Total</span><span>' + (calc.definido ? adamMoney_(calc.total, d.moneda) : 'Por calcular') + '</span></div></div>' +
      '<div class="of-row2">' + inp('of_vigencia', 'vigencia_dias', 'Vigencia (días)', 'type="text" inputmode="numeric" placeholder="Indicar vigencia"') + inp('of_plazo', 'plazo', 'Plazo de ejecución', 'placeholder="Opcional"') + '</div>' +
      ta('of_pago', 'forma_pago', 'Forma de pago (opcional)') + ta('of_garantia', 'garantia', 'Garantía (opcional)') + ta('of_notas', 'notas', 'Notas (opcional)') +
      '<div class="checkbox-row"><label><input type="checkbox" id="of_firma"' + (d.incluir_firma ? ' checked' : '') + ' onchange="adamOfSetD_(\'incluir_firma\', this.checked)"> Incluir firmante' + (adam.empresa && adam.empresa.firma_nombre ? ' (' + adamEsc_(adam.empresa.firma_nombre) + ')' : ' — falta configurarlo en Datos de la empresa') + '</label></div>';
    if (falt.length) html += '<div class="notice warn"><h3>Faltan datos para generar la oferta</h3><p>Toca cada punto para ir al campo.</p></div><div class="check-list">' + falt.map(function (x) {
      var destino = x.item !== undefined ? "adamOfGo_(3); setTimeout(function(){ adamOfEditItem_(" + x.item + "); }, 80);" : "adamOfGo_(" + x.paso + ", '" + (x.campo || '') + "')";
      return '<div class="check-item"><span class="ci-ico">' + ADAM_ICO_.reloj + '</span><span class="ci-body"><span class="ci-title">' + adamEsc_(x.m) + '</span><br><span class="ci-sub">Paso ' + x.paso + ' · ' + ADAM_OF_STEPS_[x.paso - 1] + '</span></span><button type="button" class="btn" onclick="' + destino + '">Completar</button></div>';
    }).join('') + '</div>';
    else html += '<div class="notice ok"><h3>Lista para generar</h3><p>Los datos comerciales están completos. Generar el PDF no lo envía al cliente.</p></div>';
  }
  html += '</div><div class="foot-actions sticky">';
  if (adam.ofStep < 4) html += '<button type="button" class="btn primary block" onclick="adamOfGo_(' + (adam.ofStep + 1) + ')">Continuar a ' + ADAM_OF_STEPS_[adam.ofStep].toLowerCase() + '</button>';
  else html += '<button type="button" class="btn primary block" id="ofEmitBtn" onclick="adamOfEmit_()"' + (falt.length ? ' disabled aria-disabled="true"' : '') + '>Generar oferta PDF</button>';
  html += '</div><div class="foot-actions plain">' +
    (adam.ofStep === 4 ? '<button type="button" class="btn block" id="ofPreviewBtn" onclick="adamOfPreview_()">Vista previa de la oferta</button>' : '') +
    '<button type="button" class="btn block" id="ofSaveBtn" onclick="adamOfSave_()">Guardar borrador</button>' +
    (adam.ofStep > 1 ? '<button type="button" class="btn ghost block" onclick="adamOfGo_(' + (adam.ofStep - 1) + ')">Volver a ' + ADAM_OF_STEPS_[adam.ofStep - 2].toLowerCase() + '</button>' : '') +
    (adam.of.id && !adam.of.codigo ? '<button type="button" class="btn ghost block" style="color:var(--danger);" onclick="adamOfDelete_()">Eliminar este borrador</button>' : '') + '</div>';
  body.innerHTML = html;
  if (adam.ofStep === 1) adamOfRenderEquipoSelect_();
  if (adam.ofStep === 3) adamOfRenderTotals_();
}
function adamOfRenderTotals_() {
  var host = document.getElementById('ofTotals'); if (!host || !adam.of) return;
  var d = adam.of.data, c = adamOfCalc_(d), m = d.moneda;
  function row(l, v, cls) { return '<div class="ot-row' + (cls ? ' ' + cls : '') + '"><span>' + l + '</span><span>' + v + '</span></div>'; }
  var h = '<div class="of-totals">';
  if (c.completas) {
    h += row('Subtotal', adamMoney_(c.subtotal, m));
    if (c.descuento > 0) h += row('Descuento (' + adamEsc_(d.descuento_pct) + ' %)', '-' + adamMoney_(c.descuento, m));
    if (c.ivaPct !== null && !isNaN(c.ivaPct) && c.ivaPct > 0) h += row('IVA (' + adamEsc_(d.iva_pct) + ' %)', adamMoney_(c.iva, m));
  }
  h += row('Total', c.definido && m ? adamMoney_(c.total, m) : 'Por calcular', 'total') + '</div>';
  host.innerHTML = h;
}
function adamOfSetSite_(id) {
  var of = adam.of; of.site_id = id; of.transformer_id = ''; of.order_id = ''; adam.ofTransformers = []; adamOfTouch_(); adamOfRenderEquipoSelect_(); adamOfLoadTransformers_();
}
function adamOfSetEquipo_(id) {
  var of = adam.of, o = id ? adamOrderForTransformer_(id) : null; of.transformer_id = id; of.order_id = o ? o.id : ''; adamOfTouch_(); adamRenderOfEditor_();
}
/** Edición de una partida en una sola columna (se abre al tocar la fila). */
function adamOfEditItem_(i) {
  var d = adam.of.data, it = i >= 0 ? d.items[i] : { descripcion: '', unidad: 'UN', cantidad: '', unitario: '' };
  if (!it) return;
  adamModalOpen_(i >= 0 ? 'Partida ' + (i + 1) : 'Nueva partida',
    '<div class="field" id="fi_desc"><label for="it_desc">Descripción</label><textarea id="it_desc">' + adamEsc_(it.descripcion) + '</textarea></div>' +
    '<div class="of-row2"><div class="field" id="fi_cant"><label for="it_cant">Cantidad</label><input id="it_cant" type="text" inputmode="decimal" value="' + adamEsc_(it.cantidad) + '"></div>' +
    '<div class="field"><label for="it_un">Unidad</label><input id="it_un" value="' + adamEsc_(it.unidad) + '" maxlength="12"></div></div>' +
    '<div class="field" id="fi_precio"><label for="it_precio">Precio unitario' + (d.moneda ? ' (' + d.moneda + ')' : '') + '</label><input id="it_precio" type="text" inputmode="decimal" value="' + adamEsc_(it.unitario) + '" placeholder="Pendiente"><div class="field-note">Acepta coma o punto decimal. Vacío queda como «precio pendiente».</div></div>' +
    '<button type="button" class="btn primary block" onclick="adamOfSaveItem_(' + i + ')">Guardar partida</button>' +
    (i >= 0 ? '<button type="button" class="btn ghost block" style="color:var(--danger);" onclick="adamOfDeleteItem_(' + i + ')">Eliminar partida</button>' : ''));
  setTimeout(function () { var el = document.getElementById('it_desc'); if (el) el.focus(); }, 80);
}
function adamOfSaveItem_(i) {
  var d = adam.of.data, desc = document.getElementById('it_desc').value.trim(), cant = document.getElementById('it_cant').value.trim(), precio = document.getElementById('it_precio').value.trim(), un = document.getElementById('it_un').value.trim() || 'UN';
  document.querySelectorAll('#adamModalBody .field-error').forEach(function (e) { e.remove(); });
  document.querySelectorAll('#adamModalBody .field.error').forEach(function (e) { e.classList.remove('error'); });
  var primero = null;
  function err(fid, iid, msg) { var f = document.getElementById(fid); f.classList.add('error'); f.insertAdjacentHTML('beforeend', '<div class="field-error">' + msg + '</div>'); if (!primero) primero = iid; }
  if (!desc) err('fi_desc', 'it_desc', 'Escribe la descripción.');
  var c = adamNum_(cant), u = adamNum_(precio);
  if (c !== null && (isNaN(c) || !(c > 0))) err('fi_cant', 'it_cant', 'Escribe un número mayor que cero, por ejemplo 2 o 1,5.');
  if (u !== null && isNaN(u)) err('fi_precio', 'it_precio', 'Escribe solo el número, por ejemplo 1250000 o 19,99.');
  if (primero) { document.getElementById(primero).focus(); return; }
  var nuevo = { descripcion: desc, unidad: un, cantidad: cant, unitario: precio };
  if (i >= 0) d.items[i] = nuevo; else d.items.push(nuevo);
  adamOfTouch_(); adamModalClose_(); adamRenderOfEditor_();
}
function adamOfDeleteItem_(i) { adam.of.data.items.splice(i, 1); adamOfTouch_(); adamModalClose_(); adamRenderOfEditor_(); }

/** Guarda el borrador en el servidor. Si la red falla, lo digitado sigue en este dispositivo y se puede reintentar. */
function adamOfSave_(silencioso) {
  var of = adam.of; if (!of) return Promise.reject(new Error('sin oferta'));
  var btn = document.getElementById('ofSaveBtn'); if (btn) btn.disabled = true;
  of.sync = 'guardando'; var s = document.getElementById('ofSync'); if (s) s.outerHTML = adamOfSyncHtml_();
  return callApi('saveOferta', 'POST', { oferta: adamOfPayload_(of) }).then(function (r) {
    of.id = r.id; of.codigo = r.codigo || ''; of.sync = 'sincronizado'; of.syncMsg = '';
    clearDraft_('ah_oferta_local');
    if (!silencioso) showToast_('Borrador guardado', 'success');
    return r;
  }, function (err) {
    of.sync = 'error'; of.syncMsg = formatNetworkAwareError_(err); saveDraft_('ah_oferta_local', of);
    throw err;
  }).then(function (r) { adamOfAfterSave_(); return r; }, function (err) { adamOfAfterSave_(); throw err; });
}
function adamOfDelete_() {
  var of = adam.of; if (!of || !of.id) return;
  adamModalOpen_('Eliminar el borrador', '<p>Se elimina esta oferta sin emitir. No se puede deshacer.</p><button type="button" class="btn primary block" id="adamOfDelBtn">Eliminar borrador</button><button type="button" class="btn block" onclick="adamModalClose_()">Cancelar</button>');
  document.getElementById('adamOfDelBtn').addEventListener('click', function () {
    this.disabled = true;
    callApi('deleteOferta', 'POST', { id: of.id }).then(function () { adamModalClose_(); clearDraft_('ah_oferta_local'); adam.of = null; showToast_('Borrador eliminado', 'success'); adamRenderOfertas_(); })
      .catch(function (err) { adamModalClose_(); if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 6000); });
  });
}
function adamOfAfterSave_() {
  var btn = document.getElementById('ofSaveBtn'); if (btn) btn.disabled = false;
  var s = document.getElementById('ofSync'); if (s && adam.of) s.outerHTML = adamOfSyncHtml_();
  var h1 = document.querySelector('#ofertasBody .page-title'); if (h1 && adam.of && adam.of.codigo) h1.textContent = 'Oferta ' + adam.of.codigo;
}
function adamOfPreview_() {
  var of = adam.of, btn = document.getElementById('ofPreviewBtn');
  if (!of.data.items.length) { showToast_('Agrega al menos una partida para ver la vista previa', 'warning'); adamOfGo_(3, 'of_add_item'); return; }
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>&nbsp; Generando vista previa… puede tardar';
  callApi('previewOferta', 'POST', { oferta: adamOfPayload_(of) }).then(function (r) {
    adamShowPdf_('Vista previa de la oferta', r.pdf_base64, 'Borrador oferta.pdf', 'Rotulada <strong>BORRADOR</strong>: no tiene número ni validez hasta que se genere.' + (r.faltantes && r.faltantes.length ? '<br>Faltan ' + r.faltantes.length + ' dato(s) para poder generarla.' : ''));
  }).catch(function (err) { if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 7000); })
    .then(function () { if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Vista previa de la oferta'; } });
}
/** Emitir: primero se sincroniza el borrador y luego se genera el PDF (toma número, queda en Drive, con QR de validación). */
function adamOfEmit_() {
  var of = adam.of, btn = document.getElementById('ofEmitBtn');
  if (adamOfFaltantes_(of).length) return;
  btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>&nbsp; Generando la oferta… puede tardar hasta un minuto';
  adamOfSave_(true).then(function (r) { return callApi('emitOferta', 'POST', { id: r.id }); }).then(function (o) {
    adam.of = null; clearDraft_('ah_oferta_local'); adamRenderOfertas_();
    adamModalOpen_('Oferta ' + o.codigo + ' generada', '<div class="notice ok"><h3>PDF listo</h3><p>' + o.paginas + ' página' + (o.paginas === 1 ? '' : 's') + (o.version > 1 ? ' · versión ' + o.version : '') + ' · ' + adamMoney_(o.total, o.moneda) + '</p></div>' +
      '<p class="field-note" style="font-size:13.5px;">Quedó guardada en la carpeta del cliente. Todavía no se ha enviado: compártela tú cuando lo decidas.</p>' +
      '<a class="btn primary block" href="' + adamEsc_(o.pdf_url) + '" target="_blank" rel="noopener">Abrir PDF</a><button type="button" class="btn block" onclick="adamCopy_(\'' + adamEsc_(o.pdf_url) + '\')">Copiar enlace del PDF</button>');
  }).catch(function (err) {
    if (err.status !== 402 && err.status !== 403) showToast_(formatNetworkAwareError_(err), 'error', 9000);
    if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Generar oferta PDF'; }
  });
}
