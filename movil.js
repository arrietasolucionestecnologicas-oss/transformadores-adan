/* Dos ayudas para el celular: botón «Ver» en los campos de contraseña e invitación a instalar la app
   (acceso directo en Android y iPhone). Va aparte de app.js para no tocar el inicio de sesión. */
(function () {
  'use strict';

  /* ---------- Ver / ocultar contraseña ---------- */
  function mostrar(input, boton, visible) {
    input.type = visible ? 'text' : 'password';
    boton.textContent = visible ? 'Ocultar' : 'Ver';
    boton.setAttribute('aria-pressed', String(visible));
    boton.setAttribute('aria-label', visible ? 'Ocultar contraseña' : 'Mostrar contraseña');
  }

  function prepararClave(input) {
    if (input.dataset.ver) return;
    input.dataset.ver = '1';
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('spellcheck', 'false');
    var caja = document.createElement('span');
    caja.className = 'ver-clave';
    input.parentNode.insertBefore(caja, input);
    caja.appendChild(input);
    var boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'ver-clave-btn';
    caja.appendChild(boton);
    mostrar(input, boton, false);
    boton.addEventListener('click', function () { mostrar(input, boton, input.type === 'password'); });
    // Al enviar o limpiar el formulario la clave vuelve a quedar oculta.
    if (input.form) {
      input.form.addEventListener('submit', function () { mostrar(input, boton, false); });
      input.form.addEventListener('reset', function () { mostrar(input, boton, false); });
    }
  }

  function revisarClaves() {
    Array.prototype.forEach.call(document.querySelectorAll('input[type="password"]:not([data-ver])'), prepararClave);
  }
  revisarClaves();
  // El formulario de usuarios se arma después: hay que vigilar lo que se agrega.
  new MutationObserver(revisarClaves).observe(document.body, { childList: true, subtree: true });

  /* ---------- Instalar en el celular ---------- */
  var ua = navigator.userAgent;
  var esIphone = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var esAndroid = /Android/.test(ua);
  var instalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var CLAVE = 'adam_instalar_despues';
  var ESPERA_MS = 3 * 24 * 60 * 60 * 1000;   // «Ahora no» calla la invitación tres días
  var ventanaInstalar = null;                // evento de Chrome para instalar con un toque
  var panel = null;

  if (instalada || !(esIphone || esAndroid)) return;

  function pospuesta() {
    try { return Date.now() - Number(localStorage.getItem(CLAVE) || 0) < ESPERA_MS; } catch (e) { return false; }
  }

  function cerrar() {
    if (panel) { panel.remove(); panel = null; }
  }

  function posponer() {
    try { localStorage.setItem(CLAVE, String(Date.now())); } catch (e) { /* sin almacenamiento: se vuelve a preguntar */ }
    cerrar();
  }

  function pasos() {
    if (esIphone) {
      return '<ol><li>Toca <strong>Compartir</strong> (el cuadro con la flecha hacia arriba).</li>' +
        '<li>Elige <strong>Agregar a inicio</strong>.</li>' +
        '<li>Toca <strong>Agregar</strong>.</li></ol>' +
        '<p class="instalar-nota">¿Abriste el enlace desde WhatsApp y no aparece? Ábrelo primero en Safari.</p>';
    }
    if (ventanaInstalar) return '';
    return '<ol><li>Toca el menú <strong>⋮</strong> de Chrome.</li>' +
      '<li>Elige <strong>Instalar app</strong> o <strong>Agregar a pantalla principal</strong>.</li></ol>' +
      '<p class="instalar-nota">¿Abriste el enlace desde WhatsApp y no aparece? Ábrelo primero en Chrome.</p>';
  }

  function pintar() {
    panel.innerHTML =
      '<div class="instalar-caja" role="dialog" aria-modal="true" aria-labelledby="instalarTitulo">' +
      '<img src="assets/icon-192.png" alt="" width="56" height="56">' +
      '<h2 id="instalarTitulo">Instala la app en tu celular</h2>' +
      '<p>Queda con su ícono en la pantalla de inicio y abre como una app.</p>' +
      pasos() +
      (ventanaInstalar ? '<button type="button" class="btn primary" data-accion="instalar">Instalar</button>' : '') +
      '<button type="button" class="btn" data-accion="despues">' + (ventanaInstalar ? 'Ahora no' : 'Entendido') + '</button>' +
      '</div>';
  }

  function abrir() {
    if (!panel) {
      panel = document.createElement('div');
      panel.className = 'instalar-fondo';
      panel.addEventListener('click', function (e) {
        var accion = e.target.getAttribute('data-accion');
        if (accion === 'despues' || e.target === panel) return posponer();
        if (accion === 'instalar' && ventanaInstalar) {
          var evento = ventanaInstalar;
          ventanaInstalar = null;
          evento.prompt();
          evento.userChoice.then(function (r) { if (r.outcome === 'accepted') cerrar(); else posponer(); });
        }
      });
      document.body.appendChild(panel);
    }
    pintar();
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    ventanaInstalar = e;
    if (panel) pintar();
  });
  window.addEventListener('appinstalled', function () { ventanaInstalar = null; cerrar(); });

  // Enlace fijo en el inicio de sesión, por si tocaron «Ahora no».
  var pie = document.querySelector('#screen-login .auth-foot');
  if (pie) {
    var enlace = document.createElement('button');
    enlace.type = 'button';
    enlace.className = 'instalar-enlace';
    enlace.textContent = 'Instalar en este celular';
    enlace.addEventListener('click', abrir);
    pie.parentNode.insertBefore(enlace, pie);
  }

  // Un momento de espera para que Chrome alcance a ofrecer la instalación con un toque.
  if (!pospuesta()) setTimeout(abrir, 1500);
})();
