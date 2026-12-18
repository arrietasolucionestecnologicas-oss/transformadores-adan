/* Curva de secado — registro diario de temperatura, humedad y resistencia de aislamiento a 10 minutos.
 * Cada registro lleva fecha y hora; la curva se dibuja en horas desde el primero. El borrador de la orden se va
 * completando día a día (adamStartTest_ reabre el mismo borrador). La resistencia se guarda en MΩ y la unidad
 * digitada aparte, como en aislamiento. Sin criterio de aceptación: el resultado es «REGISTRADO». No es un informe aparte:
 * al certificarlo entra sintetizado al informe eléctrico unificado, y el informe detallado se pide desde el detalle del secado. */
var DRYING_COMBOS_ = ['AT-BT', 'AT-Tierra', 'BT-Tierra'];
var DRYING_UNIDADES_ = ['MΩ', 'GΩ', 'TΩ'];
var DRYING_COLORES_ = ['#112940', '#BB8B3C', '#5B8FB9'];

function dryingPad_(n) { return (n < 10 ? '0' : '') + n; }
function dryingHoy_() { var d = new Date(); return d.getFullYear() + '-' + dryingPad_(d.getMonth() + 1) + '-' + dryingPad_(d.getDate()); }
function dryingAhora_() { var d = new Date(); return dryingPad_(d.getHours()) + ':' + dryingPad_(d.getMinutes()); }
function dryingMin_(r) { var f = r.fecha.split('-'), h = r.hora.split(':'); return Date.UTC(+f[0], +f[1] - 1, +f[2], +h[0], +h[1]) / 60000; }
function dryingOrdenar_(registros) { return registros.slice().sort(function (a, b) { return dryingMin_(a) - dryingMin_(b); }); }
/** Horas desde el primer registro (2 decimales), igual que el servidor. */
function dryingConHoras_(registros) {
  var o = dryingOrdenar_(registros), t0 = o.length ? dryingMin_(o[0]) : 0;
  return o.map(function (r) { return Object.assign({}, r, { horas: Math.round((dryingMin_(r) - t0) / 60 * 100) / 100 }); });
}
function dryingNum_(v, dec) { return Number(v).toLocaleString('es-CO', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec === undefined ? 2 : dec }); }
function dryingR_(res) { return res && res.megaohm > 0 ? insulationLectura_(res.megaohm, res.unidad) : '—'; }
function dryingFechaCorta_(f) { var p = f.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

/** IP (R 10 min / R 1 min) y DAR (R 1 min / R 30 s) de un día con prueba completa; null si ese día solo se anotó la R a 10 min. */
function dryingIdx_(res, cual) {
  var l = res && res.lecturas; if (!l) return null;
  var v = cual === 'ip' ? l.r10minMegaohm / l.r60sMegaohm : l.r60sMegaohm / l.r30sMegaohm;
  return isFinite(v) ? Math.round(v * 100) / 100 : null;
}

function dryingNuevo_() { return { testId: null, transformerId: state.currentTransformerId, registros: [], observaciones: '', unidades: {} }; }
/** La unidad se recuerda POR COMBINACIÓN (BT-Tierra suele ir en GΩ y AT-BT en MΩ): nunca se arrastra la de otra combinación. */
function dryingUnidad_(i, u) { state.drying.unidades[DRYING_COMBOS_[i]] = u; }

/** Curva contra el tiempo: escala logarítmica (resistencia) o lineal (temperatura). series = [{nombre, puntos:[[h, valor]]}] */
function dryingChart_(titulo, escala, series) {
  var x0 = 100, x1 = 860, y0 = 56, y1 = 252, log = escala === 'log', vals = [], hmax = 0;
  series.forEach(function (s) { s.puntos.forEach(function (p) { if (!log || p[1] > 0) { vals.push(p[1]); hmax = Math.max(hmax, p[0]); } }); });
  if (!vals.length) return '';
  var ymin, ymax, ticks = [];
  if (log) {
    ymin = Math.floor(Math.log(Math.min.apply(null, vals)) / Math.LN10); ymax = Math.ceil(Math.log(Math.max.apply(null, vals)) / Math.LN10);
    if (ymax === ymin) ymax = ymin + 1;
    for (var e = ymin; e <= ymax; e++) ticks.push(e);
  } else {
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), rango = (hi - lo) || Math.abs(hi) || 1, crudo = rango / 4, mag = Math.pow(10, Math.floor(Math.log(crudo) / Math.LN10)), paso = mag;
    [1, 2, 5, 10].some(function (m) { paso = m * mag; return crudo <= paso; });
    ymin = Math.floor(lo / paso) * paso; ymax = Math.ceil(hi / paso) * paso; if (ymax === ymin) ymax = ymin + paso;
    for (var v = ymin; v <= ymax + paso / 2; v += paso) ticks.push(Math.round(v * 1e6) / 1e6);
  }
  function y(v) { return y1 - ((log ? Math.log(v) / Math.LN10 : v) - ymin) / (ymax - ymin) * (y1 - y0); }
  var xmax = hmax > 0 ? hmax : 1;
  function x(h) { return x0 + (x1 - x0) * h / xmax; }
  function t(px, py, s, extra) { return '<text x="' + px + '" y="' + py + '" font-size="15" fill="#5b6b78" ' + (extra || '') + '>' + escapeHtml_(s) + '</text>'; }
  var s = '';
  ticks.forEach(function (tk) {
    var val = log ? Math.pow(10, tk) : tk;
    s += '<line x1="' + (x0 - 14) + '" x2="' + (x1 + 14) + '" y1="' + y(val) + '" y2="' + y(val) + '" stroke="#dce4e8" stroke-width="1.2"/>' + t(x0 - 22, y(val) + 5, dryingNum_(val, log ? (tk < 0 ? -tk : 0) : (val % 1 ? 1 : 0)), 'text-anchor="end"');
  });
  var pasos = [1, 2, 4, 6, 12, 24, 48, 72, 96, 168, 336, 720, 1440, 2880], paso = pasos[pasos.length - 1];
  for (var i = 0; i < pasos.length; i++) { if (xmax / pasos[i] <= 8) { paso = pasos[i]; break; } }
  for (var h = 0; h <= xmax + 1e-6; h += paso) s += t(x(h), 280, dryingNum_(h, 0) + ' h', 'text-anchor="middle"');
  series.forEach(function (se, k) {
    var pts = se.puntos.filter(function (p) { return !log || p[1] > 0; }).map(function (p) { return [x(p[0]), y(p[1])]; });
    if (pts.length > 1) s += '<polyline fill="none" stroke="' + DRYING_COLORES_[k % 3] + '" stroke-width="3" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>';
    pts.forEach(function (p) { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="' + (pts.length > 30 ? 3.5 : 5.5) + '" fill="' + DRYING_COLORES_[k % 3] + '"/>'; });
  });
  var leyenda = '', lx = 880;
  for (var j = series.length - 1; j >= 0; j--) { var w = 26 + series[j].nombre.length * 9; lx -= w; leyenda += '<rect x="' + lx + '" y="14" width="13" height="13" rx="3" fill="' + DRYING_COLORES_[j % 3] + '"/>' + t(lx + 19, 26, series[j].nombre); }
  return '<svg viewBox="0 0 900 300" role="img" aria-label="' + escapeHtml_(titulo) + '" style="width:100%;height:auto;display:block;background:#fff;border:1px solid var(--border,#d7dee3);border-radius:10px;margin:0 0 10px;font-family:Arial,sans-serif">' +
    '<text x="16" y="26" font-size="16" font-weight="700" fill="#112940">' + escapeHtml_(titulo) + '</text>' + leyenda + s + '</svg>';
}

/** Las dos curvas (resistencia por combinación y temperatura) de una lista de registros. */
function dryingCurvas_(registros) {
  var con = dryingConHoras_(registros), html = '', serieR = [], serieT = [];
  DRYING_COMBOS_.forEach(function (k) {
    var pts = con.filter(function (r) { return r.resistencias[k] && r.resistencias[k].megaohm > 0; }).map(function (r) { return [r.horas, r.resistencias[k].megaohm]; });
    if (pts.length) serieR.push({ nombre: k, puntos: pts });
  });
  var pt = con.filter(function (r) { return r.temperaturaC !== null && r.temperaturaC !== undefined; }).map(function (r) { return [r.horas, r.temperaturaC]; });
  var ph = con.filter(function (r) { return r.humedadPct !== null && r.humedadPct !== undefined; }).map(function (r) { return [r.horas, r.humedadPct]; });
  if (pt.length) serieT.push({ nombre: 'Temperatura (°C)', puntos: pt });
  if (ph.length) serieT.push({ nombre: 'Humedad relativa (%)', puntos: ph });
  var serieI = [];
  DRYING_COMBOS_.forEach(function (k) {
    var pi = con.filter(function (r) { return dryingIdx_(r.resistencias[k], 'ip') !== null; }).map(function (r) { return [r.horas, dryingIdx_(r.resistencias[k], 'ip')]; });
    if (pi.length) serieI.push({ nombre: k, puntos: pi });
  });
  if (serieR.length) html += dryingChart_('Curva de secado — resistencia a 10 min (MΩ, escala logarítmica)', 'log', serieR);
  if (serieT.length) html += dryingChart_('Temperatura y humedad durante el secado', 'lineal', serieT);
  if (serieI.length) html += dryingChart_('Índice de polarización (IP) durante el secado', 'lineal', serieI);
  return html || '<p class="field-note">La curva aparece cuando agregues el primer registro.</p>';
}

function dryingTabla_(registros) {
  var con = dryingConHoras_(registros);
  return '<div style="overflow-x:auto;"><table><thead><tr><th>Fecha</th><th>Hora</th><th>Horas</th><th>Temp.</th><th>HR</th>' + DRYING_COMBOS_.map(function (k) { return '<th>R10 ' + k + '</th>'; }).join('') + '<th>IP</th></tr></thead><tbody>' +
    con.map(function (r) {
      return '<tr><td>' + dryingFechaCorta_(r.fecha) + '</td><td class="mono">' + r.hora + '</td><td class="mono">' + dryingNum_(r.horas, 1) + '</td><td class="mono">' + (r.temperaturaC === null || r.temperaturaC === undefined ? '—' : dryingNum_(r.temperaturaC, 1) + ' °C') + '</td><td class="mono">' + (r.humedadPct === null || r.humedadPct === undefined ? '—' : dryingNum_(r.humedadPct, 0) + ' %') + '</td>' +
        DRYING_COMBOS_.map(function (k) { return '<td class="mono">' + escapeHtml_(dryingR_(r.resistencias[k])) + '</td>'; }).join('') + '<td class="mono">' + dryingIpTxt_(r) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

/** «1,8 / 1,7 / 1,9» (AT-BT / AT-Tierra / BT-Tierra) de los días con prueba completa; «—» si ese día no se tomó. */
function dryingIpTxt_(r) {
  var v = DRYING_COMBOS_.map(function (k) { return dryingIdx_(r.resistencias[k], 'ip'); });
  return v.every(function (x) { return x === null; }) ? '—' : v.map(function (x) { return x === null ? '—' : dryingNum_(x, 2); }).join(' / ');
}

// ───────────── Formulario ─────────────
function dryingGuardarLocal_() {
  if (state.drying && !state.drying.testId) saveDraft_('ah_draft_drying_' + state.currentTransformerId, { registros: state.drying.registros, observaciones: state.drying.observaciones, unidades: state.drying.unidades });
}

function renderDryingForm_() {
  var t = state.currentTransformer; if (!t) return;
  var editId = state.editingDraftTestId && state.editingTestType === 'SECADO' ? state.editingDraftTestId : null;
  if (!state.drying || state.drying.transformerId !== state.currentTransformerId || (state.drying.testId || null) !== editId) {
    state.drying = dryingNuevo_(); state.drying.testId = editId;
    if (!editId) { var loc = loadDraft_('ah_draft_drying_' + state.currentTransformerId); if (loc && loc.registros) { state.drying.registros = loc.registros; state.drying.observaciones = loc.observaciones || ''; state.drying.unidades = loc.unidades || {}; } }
  }
  document.getElementById('dryingFormSubtitle').innerHTML = escapeHtml_(t.serial_number + ' · temperatura y resistencia de aislamiento, con fecha y hora') +
    (editId ? ' · <strong>Secado en curso (borrador)</strong> · <a href="#" onclick="event.preventDefault(); cancelEditDraft_();">Salir</a>' : '');
  document.getElementById('dryingTenantChip').textContent = state.username + ' · ' + state.role;
  document.getElementById('dryingSubmitBtn').textContent = editId ? 'Guardar secado' : 'Guardar secado como borrador';
  document.getElementById('dryingObs').value = state.drying.observaciones || '';
  document.getElementById('dryingFecha').value = dryingHoy_();
  document.getElementById('dryingHora').value = dryingAhora_();
  document.getElementById('dryingTemp').value = '';
  document.getElementById('dryingHum').value = '';
  DRYING_COMBOS_.forEach(function (k, i) {
    document.getElementById('dryingR' + i).value = '';
    document.getElementById('dryingU' + i).value = state.drying.unidades[k] || 'MΩ';
  });
  var m = document.getElementById('dryingMsg'); if (m) m.hidden = true;
  document.getElementById('dryingCompleta').checked = false; dryingToggleCompleta_(false);
  renderDryingList_();
}

function renderDryingList_() {
  var d = state.drying, n = d.registros.length;
  document.getElementById('dryingCount').textContent = n ? n + (n === 1 ? ' registro' : ' registros') : 'Sin registros';
  var con = dryingConHoras_(d.registros);
  document.getElementById('dryingList').innerHTML = n ? '<div style="overflow-x:auto;"><table><thead><tr><th>Fecha y hora</th><th>Horas</th><th>Temp.</th><th>HR</th>' + DRYING_COMBOS_.map(function (k) { return '<th>R10 ' + k + '</th>'; }).join('') + '<th>IP</th><th></th></tr></thead><tbody>' +
    con.map(function (r) {
      var i = d.registros.indexOf(d.registros.filter(function (x) { return x.fecha === r.fecha && x.hora === r.hora; })[0]);
      return '<tr><td class="mono">' + dryingFechaCorta_(r.fecha) + ' ' + r.hora + '</td><td class="mono">' + dryingNum_(r.horas, 1) + '</td><td class="mono">' + (r.temperaturaC === null ? '—' : dryingNum_(r.temperaturaC, 1) + ' °C') + '</td><td class="mono">' + (r.humedadPct === null || r.humedadPct === undefined ? '—' : dryingNum_(r.humedadPct, 0) + ' %') + '</td>' +
        DRYING_COMBOS_.map(function (k) { return '<td class="mono">' + escapeHtml_(dryingR_(r.resistencias[k])) + '</td>'; }).join('') + '<td class="mono">' + dryingIpTxt_(r) + '</td>' +
        '<td><button type="button" class="btn" aria-label="Quitar el registro del ' + dryingFechaCorta_(r.fecha) + ' ' + r.hora + '" onclick="dryingQuitar_(' + i + ')">Quitar</button></td></tr>';
    }).join('') + '</tbody></table></div>' : '<p class="field-note" style="margin:0;">Aún no hay registros. Anota el primero arriba.</p>';
  document.getElementById('dryingChart').innerHTML = dryingCurvas_(d.registros);
}

/** Interruptor «prueba completa de 10 min»: cambia la fila única de R a 10 min por las 11 lecturas de cada combinación. */
function dryingToggleCompleta_(on) {
  document.getElementById('dryingSimple').hidden = !!on;
  var host = document.getElementById('dryingFull'); host.hidden = !on;
  if (!on) { host.innerHTML = ''; return; }
    host.innerHTML = DRYING_COMBOS_.map(function (k, i) {
    var ten = INSULATION_TENSION_INICIAL_[k];
    return '<div class="dry-full-box"><div class="dry-full-head"><strong>' + k + '</strong>' +
      '<select id="dryingT' + i + '" aria-label="Tensión de prueba ' + k + '">' + INSULATION_TENSIONES.map(function (v) { return '<option value="' + v + '"' + (v === ten ? ' selected' : '') + '>' + insulationVoltios_(v) + '</option>'; }).join('') + '</select>' +
      '<select id="dryingFU' + i + '" aria-label="Unidad ' + k + '">' + DRYING_UNIDADES_.map(function (u) { return '<option' + (u === ((state.drying && state.drying.unidades[k]) || 'MΩ') ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></div>' +
      '<div class="dry-full-grid">' + INSULATION_LECTURAS_.map(function (l) {
        return '<label class="dry-full-cell"><span>' + l[1] + '</span><input class="mono" id="dryingL' + i + '_' + l[0] + '" type="text" inputmode="decimal" autocomplete="off" placeholder="' + (/^r(30s|60s|10min)/.test(l[0]) ? 'Obligatoria' : 'Opcional') + '" aria-label="R ' + l[1] + ' ' + k + '"></label>';
      }).join('') + '</div></div>';
  }).join('');
}

function dryingMensaje_(texto) { var m = document.getElementById('dryingMsg'); m.hidden = !texto; m.textContent = texto || ''; }

function dryingAgregar_() {
  var d = state.drying, fecha = document.getElementById('dryingFecha').value, hora = document.getElementById('dryingHora').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { dryingMensaje_('Escribe la fecha del registro.'); return; }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) { dryingMensaje_('Escribe la hora del registro.'); return; }
  var tTxt = document.getElementById('dryingTemp').value.trim(), temp = null;
  if (tTxt !== '') { temp = parseDecimal_(tTxt); if (isNaN(temp) || temp < -50 || temp > 400) { dryingMensaje_('La temperatura no es válida.'); return; } }
  var hTxt = document.getElementById('dryingHum').value.trim(), hum = null;
  if (hTxt !== '') { hum = parseDecimal_(hTxt); if (isNaN(hum) || hum < 0 || hum > 100) { dryingMensaje_('La humedad debe estar entre 0 y 100 %.'); return; } }
  var res = {}, hay = temp !== null || hum !== null, completa = document.getElementById('dryingCompleta').checked;
  if (completa) {
    for (var q = 0; q < DRYING_COMBOS_.length; q++) {
      var kk = DRYING_COMBOS_[q], uu = document.getElementById('dryingFU' + q).value, fac = INSULATION_FACTOR_MEGAOHM_[uu] || 1, lec = {}, algo = false;
      for (var z = 0; z < INSULATION_LECTURAS_.length; z++) {
        var lc = INSULATION_LECTURAS_[z], tx = document.getElementById('dryingL' + q + '_' + lc[0]).value.trim();
        if (tx === '') continue;
        var vv = parseDecimal_(tx);
        if (isNaN(vv) || !(vv > 0)) { dryingMensaje_(kk + ', ' + lc[1] + ': la lectura debe ser un número mayor que cero.'); return; }
        lec[lc[0]] = Number((vv * fac).toPrecision(12)); algo = true;
      }
      if (!algo) { res[kk] = { megaohm: null, unidad: uu }; continue; }
      if (!lec.r30sMegaohm || !lec.r60sMegaohm || !lec.r10minMegaohm) { dryingMensaje_(kk + ': con la prueba completa anota al menos 30 s, 1 min y 10 min.'); return; }
      res[kk] = { megaohm: lec.r10minMegaohm, unidad: uu, lecturas: lec, tension_prueba_v: Number(document.getElementById('dryingT' + q).value) };
      hay = true; d.unidades[kk] = uu;
    }
  }
  for (var i = 0; !completa && i < DRYING_COMBOS_.length; i++) {
    var k = DRYING_COMBOS_[i], txt = document.getElementById('dryingR' + i).value.trim(), u = document.getElementById('dryingU' + i).value, m = null;
    if (txt !== '') {
      var v = parseDecimal_(txt);
      if (isNaN(v) || !(v > 0)) { dryingMensaje_('La resistencia ' + k + ' debe ser un número mayor que cero.'); return; }
      m = Number((v * (INSULATION_FACTOR_MEGAOHM_[u] || 1)).toPrecision(12)); hay = true; d.unidades[k] = u;
    }
    res[k] = { megaohm: m, unidad: u };
  }
  if (!hay) { dryingMensaje_('Anota la temperatura, la humedad o alguna resistencia.'); return; }
  if (d.registros.some(function (r) { return r.fecha === fecha && r.hora === hora; })) { dryingMensaje_('Ya hay un registro con esa fecha y hora. Cambia la hora o quítalo.'); return; }
  d.registros.push({ fecha: fecha, hora: hora, temperaturaC: temp, humedadPct: hum, resistencias: res });
  d.registros = dryingOrdenar_(d.registros);
  dryingGuardarLocal_(); dryingMensaje_('');
  document.getElementById('dryingTemp').value = ''; document.getElementById('dryingHum').value = '';
  if (!completa) DRYING_COMBOS_.forEach(function (k, j) { document.getElementById('dryingR' + j).value = ''; });
  else dryingToggleCompleta_(true);       // limpia las 11 lecturas para el registro siguiente
  document.getElementById('dryingHora').value = dryingAhora_();
  renderDryingList_();
}

function dryingQuitar_(i) { state.drying.registros.splice(i, 1); dryingGuardarLocal_(); renderDryingList_(); }
function dryingObs_(v) { state.drying.observaciones = v; dryingGuardarLocal_(); }

function dryingGuardar_() {
  var d = state.drying, btn = document.getElementById('dryingSubmitBtn'), status = document.getElementById('dryingSubmitStatus');
  if (!d.registros.length) { setStatus_(status, 'Agrega al menos un registro antes de guardar.', false, true); return; }
  var editingId = d.testId, body = {
    transformer_id: state.currentTransformerId, instrument_used: document.getElementById('dryingInstrument').value, operador_nombre: getOperatorName_(),
    readings: { registros: d.registros, observaciones: d.observaciones || '' }
  };
  btn.disabled = true; setStatus_(status, 'Guardando…', false);
  var p;
  if (editingId) { body.id = editingId; p = callApi('updateTestDraft', 'POST', body); } else p = callApi('submitDryingTest', 'POST', body);
  p.then(function (data) {
    setStatus_(status, 'Secado guardado: ' + d.registros.length + (d.registros.length === 1 ? ' registro' : ' registros') + ' · pendiente de certificación', true);
    clearDraft_('ah_draft_drying_' + state.currentTransformerId);
    state.editingDraftTestId = data.id || editingId; state.editingTestType = 'SECADO'; d.testId = state.editingDraftTestId;
    return callApi('listTests', 'GET', { transformer_id: state.currentTransformerId });
  }).then(function (tests) {
    state.currentTests = tests || []; saveDraft_('ah_cache_tests_' + state.currentTransformerId, state.currentTests); renderDetail(); renderDryingForm_();
  }).catch(function (err) {
    if (!err || (err.status !== 402 && err.status !== 403)) setStatus_(status, formatNetworkAwareError_(err || {}), false, true);   // los registros siguen en pantalla y en este dispositivo
  }).then(function () { btn.disabled = false; });
}

/** Abre el borrador de secado de la orden para seguir agregando registros. */
function dryingOpenDraft_(test) {
  var raw = test.raw_readings || {};
  state.drying = { testId: test.id, transformerId: state.currentTransformerId, registros: (raw.registros || []).map(function (r) { return { fecha: r.fecha, hora: r.hora, temperaturaC: r.temperaturaC === undefined ? null : r.temperaturaC, humedadPct: r.humedadPct === undefined ? null : r.humedadPct, resistencias: r.resistencias || {} }; }), observaciones: raw.observaciones || '', unidades: {} };
  showView('drying-form');
  document.getElementById('dryingInstrument').value = test.instrument_used || '';
}

function renderDryingTestDetail_(test) {
  var raw = test.raw_readings || {}, calc = test.calculated_results || {}, regs = (raw.registros || []);
  if (!regs.length) return '<p class="field-note">Sin registros.</p>';
  var aparte = '';
  if (test.estado_certificacion === 'Certificada' && adamCanCertify_()) {
    aparte = test.report_url ? '<a class="btn block" href="' + escapeHtml_(test.report_url) + '" target="_blank" rel="noopener">Abrir informe detallado de secado</a>'
      : '<button type="button" class="btn primary block" onclick="dryingInformeAparte_(\'' + test.id + '\', this)">Generar informe detallado de secado</button>';
    aparte = '<div class="notice info" style="margin-top:12px;"><h3 style="font-size:16px;">Informe aparte</h3><p>El informe eléctrico unificado ya trae este secado resumido. Si el cliente quiere ver la curva con todo el detalle, se entrega por separado.</p>' + aparte + '</div>';
  }
  return '<div class="field-note">' + regs.length + ' registros · ' + dryingNum_(calc.duracionHoras || 0, 1) + ' h desde el primero · resistencia de aislamiento a 10 min · sin criterio de aceptación: la curva la interpreta el responsable técnico.</div>' + dryingTabla_(regs) + dryingCurvas_(regs) + aparte;
}

/** Informe detallado de secado, aparte del unificado. Un solo informe por secado: si ya existe se devuelve el mismo. */
function dryingInformeAparte_(testId, btn) {
  btn.disabled = true; btn.textContent = 'Generando informe…';
  callApi('generateDryingReport', 'POST', { id: testId }).then(function (r) {
    return callApi('listTests', 'GET', { transformer_id: state.currentTransformerId }).then(function (tests) {
      state.currentTests = tests || []; saveDraft_('ah_cache_tests_' + state.currentTransformerId, state.currentTests);
      showToast_(r.already_exists ? 'Este secado ya tenía su informe' : 'Informe de secado generado', 'success');
      openTestDetail_(testId);
      if (r.report_url) window.open(r.report_url, '_blank');
    });
  }).catch(function (err) {
    btn.disabled = false; btn.textContent = 'Generar informe detallado de secado';
    if (!err || (err.status !== 402 && err.status !== 403)) showToast_(formatNetworkAwareError_(err || {}), 'error', 6000);
  });
}
