/* =========================================================================
   AJUSTE DE HOJAS ING — fuente única (versión 20261230)
   Botones «A hoja siguiente», «＋ espacio» y «− espacio» sobre cada bloque de un documento, iguales a los del
   Cotizador. Lo cargan Mesa, Presupuestos, Reuniones, POWER y Revisor desde mesa-ing/norma/.
   Si este archivo no carga (sin conexión en el primer uso), cada app emite como siempre, sin ajustes.
   Los ajustes de cada documento se guardan en este navegador, con la clave del documento y el texto inicial del bloque.
     AJUSTE_ING.leer(clave)                         → {bloque:{brk, esp}}
     AJUSTE_ING.clavear()                           → función texto → clave estable de bloque
     AJUSTE_ING.barra(nodo, clave, repintar)        → pone los botones en una vista ya dibujada (bloques con data-ak)
     AJUSTE_ING.abrir({nombre, clave, armar, botones})   ventana de ajuste; armar(escenario) dibuja las hojas
     AJUSTE_ING.flujo({nombre, clave, html, ...})   documento HTML corrido (las hojas las corta la impresión)
     AJUSTE_ING.pdf({nombre, clave, generar, ...})  PDF dibujado por código: generar() → Blob con blob.zonas
     AJUSTE_ING.word(blob, nombre)                  abre un Word en la página «Ajustar» de la Mesa
   ========================================================================= */
(function (g) {
  'use strict';
  if (g.AJUSTE_ING) return;
  var LS = 'ajusteIng.v1', PASO = 12, MAX = 40, TOPE = 80;   // 12 px = 9 pt por clic, como en el Cotizador
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/norma\/[^/]*$/, '') || '/mesa-ing/';
  var esc = function (t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]; }); };
  function todo() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
  function guardar(T) {
    var K = Object.keys(T).sort(function (a, b) { return (T[b].t || 0) - (T[a].t || 0); }); K.slice(TOPE).forEach(function (k) { delete T[k]; });
    try { localStorage.setItem(LS, JSON.stringify(T)); return true; } catch (e) { return false; }
  }
  function leer(clave) { var d = todo()[clave]; return d && d.lay || {}; }
  function poner(clave, lay) { var T = todo(); if (Object.keys(lay).length) T[clave] = {t: Date.now(), lay: lay}; else delete T[clave]; if (!guardar(T)) aviso('No se pudo guardar el ajuste en este navegador.'); }
  function clavear() { var v = {}; return function (t) { var s = String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, 40) || '(bloque)'; v[s] = (v[s] || 0) + 1; return s + '#' + v[s]; }; }

  var CSS = '.aj-on [data-ak]:hover{outline:1px dashed #2E5395;outline-offset:2px}.aj-on .aj-brk{box-shadow:0 -3px 0 0 #d9480f}.aj-on .aj-salto+.aj-brk{box-shadow:none}.aj-on .aj-salto{border-top:3px solid #d9480f;margin:10px 0}' +
    '#ajBar{position:fixed;z-index:100020;display:none;gap:4px;background:#fff;border:1px solid #A9B8D0;border-radius:6px;padding:3px;box-shadow:0 2px 8px rgba(0,0,0,.2)}' +
    '#ajBar button{font:600 12.5px Arial,sans-serif;border:1px solid #A9B8D0;background:#fff;color:#1F3864;border-radius:4px;padding:4px 7px;margin:0;cursor:pointer}#ajBar button:hover{border-color:#2E5395;background:#EAF0FA}' +
    '#ajIng{position:fixed;inset:0;z-index:100005;background:#D9DFE6;display:flex;flex-direction:column;color:#111}' +
    '#ajIng .aj-top{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#1F3864;color:#fff;padding:8px 14px;font:600 14px Arial,sans-serif}' +
    '#ajIng .aj-top .aj-t{flex:1 1 240px;min-width:0}#ajIng .aj-top small{display:block;font-weight:400;opacity:.85}' +
    '#ajIng .aj-top button{font:600 13px Arial,sans-serif;border:1px solid #A9B8D0;background:#fff;color:#1F3864;border-radius:4px;padding:6px 10px;margin:0;cursor:pointer}#ajIng .aj-top button:disabled{opacity:.6;cursor:default}' +
    '#ajIng .aj-esc{flex:1;overflow:auto;padding:16px 8px;position:relative}' +
    '#ajIng .aj-hoja{position:relative;margin:0 auto 16px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.25)}#ajIng .aj-hoja canvas{display:block;width:100%;height:100%}#ajIng .aj-zona{position:absolute}' +
    '#ajIng .aj-flujo{margin:0 auto 16px;background:#fff;box-shadow:0 1px 6px rgba(0,0,0,.25);box-sizing:border-box}' +
    '#ajIng .aj-flujo .salto{height:0;border-top:2px dashed #A9B8D0;margin:16px 0}#ajIng .aj-flujo .aj-salto{border-top:3px solid #d9480f}#ajIng .aj-flujo .aj-brk{box-shadow:none}' +
    '#ajAviso{position:fixed;z-index:100030;bottom:22px;left:50%;transform:translateX(-50%);background:#1F3864;color:#fff;padding:8px 14px;border-radius:6px;font:14px Arial,sans-serif;opacity:0;transition:opacity .2s;pointer-events:none}' +
    '@media print{#ajIng,#ajBar,#ajAviso{display:none!important}.aj-on [data-ak]:hover{outline:none}.aj-on .aj-brk{box-shadow:none}.aj-on .aj-salto{border:0;margin:0}}';
  function css() { if (document.getElementById('ajCss')) return; var s = document.createElement('style'); s.id = 'ajCss'; s.textContent = CSS; document.head.appendChild(s); }
  function aviso(t) { css(); var a = document.getElementById('ajAviso'); if (!a) { a = document.createElement('div'); a.id = 'ajAviso'; a.setAttribute('role', 'status'); document.body.appendChild(a); }
    a.textContent = t; a.style.opacity = 1; clearTimeout(aviso.t); aviso.t = setTimeout(function () { a.style.opacity = 0; }, 1800); }

  /* ---------- barra de botones ---------- */
  var bar = null, act = null;   // act = {k, el, c}: bloque bajo el mouse y contexto de su vista
  function ocultar() { if (bar) bar.style.display = 'none'; act = null; }
  function crearBarra() {
    if (bar && bar.isConnected) return;
    css(); bar = document.createElement('div'); bar.id = 'ajBar';
    bar.innerHTML = '<button type="button" data-l="brk"></button><button type="button" data-l="mas" title="Baja el bloque y todo lo que sigue">＋ espacio</button><button type="button" data-l="menos" title="Quita el espacio agregado: sube el bloque y todo lo que sigue">− espacio</button>';
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || !act) return; e.preventDefault(); e.stopPropagation();
      var k = act.k, c = act.c, F = act.el.dataset.aks === '1', lay = leer(c.clave), L = lay[k] = lay[k] || {}, l = b.dataset.l, m;
      if (l === 'brk') { var v = !(L.brk === undefined ? F : L.brk); if (v === F) delete L.brk; else L.brk = v; m = v ? 'Pasa a la hoja siguiente' : 'Salto de hoja quitado'; }
      else { var a = L.esp || 0; L.esp = Math.max(0, Math.min(MAX, a + (l === 'mas' ? 1 : -1))); m = !a && l === 'menos' ? 'No hay espacio agregado que quitar' : 'Espacio agregado: ' + L.esp * 9 + ' pt'; if (!L.esp) delete L.esp; }
      if (!Object.keys(L).length) delete lay[k];
      poner(c.clave, lay); ocultar(); aviso(m); c.repintar();
    });
    document.body.appendChild(bar);
    document.addEventListener('mousemove', function (e) { if (act && !bar.contains(e.target) && !(act.el.isConnected && act.c.nodo.contains(e.target))) ocultar(); });
    document.addEventListener('scroll', function () { if (act) ocultar(); }, true);
  }
  function barra(nodo, clave, repintar) {
    if (!nodo) return; crearBarra(); nodo.classList.add('aj-on');
    if (nodo.__aj) { nodo.__aj.clave = clave; nodo.__aj.repintar = repintar; return; }
    var c = nodo.__aj = {nodo: nodo, clave: clave, repintar: repintar};
    // mousemove: vuelve a mostrar la barra si el desplazamiento de la página la ocultó con el mouse quieto
    nodo.addEventListener('mousemove', function (e) { if (!act) mostrar(e); });
    nodo.addEventListener('mouseover', mostrar);
    function mostrar(e) {
      var el = e.target.closest('[data-ak]'); if (!el || !nodo.contains(el)) return;
      var L = leer(c.clave)[el.dataset.ak] || {}, r = el.getBoundingClientRect(), v = nodo.getBoundingClientRect(), solo = el.dataset.akt === 'salto';
      act = {k: el.dataset.ak, el: el, c: c};
      bar.children[0].textContent = (L.brk === undefined ? el.dataset.aks === '1' : L.brk) ? '⤒ Quitar salto' : '⤓ A hoja siguiente';
      bar.children[1].style.display = bar.children[2].style.display = solo ? 'none' : '';
      bar.style.display = 'flex';
      bar.style.top = Math.max(v.top, 0, Math.min(r.top - 4, innerHeight - 40)) + 'px';
      bar.style.left = Math.max(4, Math.min(r.right, innerWidth - 8) - bar.offsetWidth) + 'px';
    }
  }

  /* ---------- ventana de ajuste ---------- */
  function abrir(o) {
    css(); var v = document.getElementById('ajIng'); if (v) v.remove();
    v = document.createElement('div'); v.id = 'ajIng'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-label', 'Ajustar hojas');
    v.innerHTML = '<div class="aj-top"><div class="aj-t">' + esc(o.nombre) + '<small>' + esc(o.nota || 'Pase el mouse sobre un bloque para subirlo, bajarlo o pasarlo de hoja') + '</small></div>' +
      '<button type="button" data-b="r" hidden>Restablecer diseño</button>' + (o.botones || []).map(function (b, i) { return '<button type="button" data-b="' + i + '">' + esc(b.t) + '</button>'; }).join('') +
      '<button type="button" data-b="x" title="Cerrar (Esc)">✕ Cerrar</button></div><div class="aj-esc"></div>';
    document.body.appendChild(v);
    var E = v.querySelector('.aj-esc'), top = v.querySelector('.aj-top'), n = 0, listo = null;
    function pintar() { var t = ++n, y = E.scrollTop, tmp = document.createElement('div'); v.querySelector('[data-b=r]').hidden = !Object.keys(leer(o.clave)).length;
      return (listo = Promise.resolve().then(function () { return o.armar(tmp, E); }).then(function () { if (t !== n || !v.isConnected) return; E.replaceChildren(tmp); E.scrollTop = y; if (o.alPintar) o.alPintar(tmp); })
        .catch(function (e) { console.error(e); if (t === n) aviso('No se pudo armar el documento: ' + (e && e.message || e)); })); }
    function cerrar() { ocultar(); v.remove(); document.removeEventListener('keydown', tecla); if (o.alCerrar) o.alCerrar(); }
    function tecla(e) { if (e.key === 'Escape' && !document.getElementById('mcmPdfVer')) cerrar(); }
    document.addEventListener('keydown', tecla);
    top.addEventListener('click', async function (e) {
      var b = e.target.closest('button'); if (!b) return; var q = b.dataset.b;
      if (q === 'x') return cerrar();
      if (q === 'r') { poner(o.clave, {}); await pintar(); return aviso('Distribución automática restablecida'); }
      var t0 = b.textContent; b.disabled = true; b.textContent = '⏳ Generando…';
      try { await listo; await o.botones[+q].fn(cerrar); } catch (er) { if (!(er && er.name === 'AbortError')) aviso('No se pudo generar: ' + (er && er.message || er)); } finally { b.disabled = false; b.textContent = t0; }
    });
    barra(E, o.clave, pintar);
    return pintar();
  }

  /* ---------- documento HTML corrido ---------- */
  var UNIDOS = '.keep,.af-tb,.ficha,.portada,.firma-ing,.lh,.fin,.panel,.rp-head,.fig,.ficha-g,.print-esq-bloque,.xlsx-sheet-tabla', BLOQUE = /^(P|H[1-6]|TABLE|DIV|UL|OL|SECTION|ARTICLE|FIGURE|svg)$/i;
  function bloques(raiz, filas) {
    var R = [];
    (function rec(n) { [].forEach.call(n.children, function (el) {
      if (/^(STYLE|SCRIPT)$/.test(el.tagName) || el.classList.contains('salto')) return;
      var texto = [].some.call(el.childNodes, function (x) { return x.nodeType === 3 && x.nodeValue.trim(); }), hijos = [].filter.call(el.children, function (x) { return BLOQUE.test(x.tagName) && !/^STYLE$/.test(x.tagName); });
      if (/^(DIV|SECTION|ARTICLE|MAIN)$/.test(el.tagName) && !texto && hijos.length && hijos.length === [].filter.call(el.children, function (x) { return !/^(STYLE|SCRIPT)$/.test(x.tagName); }).length && !el.matches(UNIDOS)) return rec(el);
      if (!el.textContent.trim() && !el.querySelector('svg,img') && el.tagName.toLowerCase() !== 'svg') return;
      R.push(el); if (filas && el.tagName === 'TABLE') el.querySelectorAll(filas).forEach(function (tr) { R.push(tr); });
    }); })(raiz);
    return R;
  }
  function quitar(raiz) {
    raiz.querySelectorAll('.aj-esp,.aj-salto').forEach(function (x) { x.remove(); });
    raiz.querySelectorAll('[data-aj-fila]').forEach(function (x) { x.style.breakBefore = ''; x.removeAttribute('data-aj-fila'); });
    raiz.querySelectorAll('[data-aj-off]').forEach(function (x) { x.classList.add('salto'); x.style.breakBefore = ''; x.removeAttribute('data-aj-off'); });
  }
  // aplica al nodo los ajustes guardados; con ver=true deja además las marcas para los botones
  function aplicar(raiz, clave, ver, filas) {
    var lay = leer(clave), ck = clavear();
    quitar(raiz);
    bloques(raiz, filas).forEach(function (el) {
      var k = ck(el.textContent), L = lay[k] || {}, fila = el.tagName === 'TR', pv = el.previousElementSibling, F = !fila && !!pv && pv.classList.contains('salto');
      if (ver) { el.dataset.ak = k; if (F) el.dataset.aks = '1'; if (fila) el.dataset.akt = 'salto'; if (L.brk) el.classList.add('aj-brk'); }
      if (F && L.brk === false) { pv.classList.remove('salto'); pv.style.breakBefore = 'auto'; pv.dataset.ajOff = '1'; }
      if (L.brk && fila) { el.style.breakBefore = 'page'; el.dataset.ajFila = '1'; }
      else if (L.brk) { var s = document.createElement('div'); s.className = 'salto aj-salto'; s.style.cssText = 'break-before:page;page-break-before:always;height:0'; el.before(s); }
      if (L.esp && !fila && !L.brk) { var d = document.createElement('div'); d.className = 'aj-esp'; d.style.height = L.esp * PASO + 'px'; el.before(d); }
    });
    return raiz;
  }
  function ajustado(html, clave, filas) { var d = document.createElement('div'); d.innerHTML = html; return aplicar(d, clave, false, filas).innerHTML; }
  function flujo(o) {
    return abrir({nombre: o.nombre, clave: o.clave, botones: o.botones, alCerrar: o.alCerrar,
      nota: o.nota || 'Pase el mouse sobre un bloque. La línea naranja marca dónde parte una hoja nueva; los demás cortes los pone la impresión',
      armar: function (E) { var h = document.createElement('div'); h.className = 'aj-flujo ' + (o.clase || ''); h.style.cssText = 'width:' + (o.ancho || 816) + 'px;padding:' + (o.margen || '48px 60px 60px'); h.innerHTML = o.html; aplicar(h, o.clave, true, o.filas); E.appendChild(h); }});
  }

  /* ---------- PDF dibujado por código ---------- */
  var pj = null;
  function pdfjs() { return pj = pj || (g.pdfjsLib ? Promise.resolve(g.pdfjsLib) : new Promise(function (ok, mal) { var s = document.createElement('script'); s.src = BASE + 'archivo/pdfjs.min.js'; s.onload = function () { g.pdfjsLib ? ok(g.pdfjsLib) : mal(new Error('no cargó el visor')); }; s.onerror = function () { pj = null; mal(new Error('sin conexión para cargar el visor')); }; document.head.appendChild(s); }))
    .then(function (l) { if (!l.GlobalWorkerOptions.workerSrc) l.GlobalWorkerOptions.workerSrc = BASE + 'archivo/pdfjs.worker.min.js'; return l; }); }
  function pdf(o) {
    var ult = null;
    return abrir({nombre: o.nombre, clave: o.clave, alCerrar: o.alCerrar, botones: (o.botones || []).map(function (b) { return {t: b.t, fn: function (c) { return b.fn(ult, c); }}; }),
      armar: async function (E, vista) {
        var b = await o.generar(), l = await pdfjs(), doc = await l.getDocument({data: await b.arrayBuffer(), isEvalSupported: false}).promise, z = Math.min(1.333, (vista.clientWidth - 24) / 612), lay = leer(o.clave);
        for (var i = 1; i <= doc.numPages; i++) {
          var p = await doc.getPage(i), vp = p.getViewport({scale: z * Math.max(1.5, g.devicePixelRatio || 1)}), c = document.createElement('canvas'), h = document.createElement('div'), t = p.getViewport({scale: 1});
          c.width = vp.width; c.height = vp.height; h.className = 'aj-hoja'; h.style.width = t.width * z + 'px'; h.style.height = t.height * z + 'px'; h.appendChild(c); E.appendChild(h);
          await p.render({canvasContext: c.getContext('2d'), viewport: vp}).promise;
          (b.zonas || []).forEach(function (q) { if (q.p !== i - 1) return; var d = document.createElement('div'); d.className = 'aj-zona' + (lay[q.k] && lay[q.k].brk && q.ini ? ' aj-brk' : ''); d.dataset.ak = q.k;
            d.style.cssText = 'left:' + q.x0 * z + 'px;width:' + (q.x1 - q.x0) * z + 'px;top:' + q.y0 * z + 'px;height:' + Math.max(6, (q.y1 - q.y0) * z) + 'px'; h.appendChild(d); });
        }
        ult = b;
      }});
  }
  /* registro de bloques para los PDF por código. N = {pag(), y() (pt desde arriba), hoja(), bajar(pt), inicio, x0, x1, fondo} */
  function registro(clave, N) {
    var lay = leer(clave), ck = clavear(), Z = [], dentro = 0;
    // abre un bloque y entrega la función que lo cierra (los bloques anidados se cuentan dentro del exterior)
    function abrirBloque(texto) {
      if (dentro++) return function () { dentro--; };
      var k = ck(texto), L = lay[k] || {};
      if (L.brk && N.y() > N.inicio + 1) N.hoja(); else if (L.esp && N.y() > N.inicio + 1) N.bajar(L.esp * 9);
      var p0 = N.pag(), y0 = N.y();
      return function () {
        dentro--; var p1 = N.pag(), y1 = N.y(), Q = function (p, a, b, ini) { Z.push({k: k, p: p, y0: a, y1: b, x0: N.x0, x1: N.x1, ini: ini}); };
        if (p1 === p0) return Q(p0, y0, y1, 1);
        // si el bloque completo pasó a otra hoja por falta de espacio, la zona queda donde se dibujó
        var resto = N.fondo - y0 > 30; if (resto) Q(p0, y0, N.fondo, 1);
        for (var i = p0 + 1; i <= p1; i++) Q(i, N.inicio, i === p1 ? y1 : N.fondo, i === p0 + 1 && !resto ? 1 : 0);
      };
    }
    return {zonas: Z, abrir: abrirBloque, bloque: function (texto, fn) { var c = abrirBloque(texto); try { return fn(); } finally { c(); } }};
  }

  /* ---------- Word: se entrega a la página «Ajustar» por IndexedDB ---------- */
  function bd() { return new Promise(function (ok, mal) { var q = indexedDB.open('ajusteIng', 1); q.onupgradeneeded = function () { q.result.createObjectStore('w'); }; q.onsuccess = function () { ok(q.result); }; q.onerror = function () { mal(q.error); }; }); }
  async function word(blob, nombre) {
    var w = g.open('', '_blank');   // se abre en el mismo clic, para que el navegador no la bloquee
    var d = await bd(), id = Date.now().toString(36); await new Promise(function (ok, mal) { var t = d.transaction('w', 'readwrite'), s = t.objectStore('w'); s.clear(); s.put({blob: blob, nombre: nombre}, id); t.oncomplete = ok; t.onerror = function () { mal(t.error); }; }); d.close();
    var u = BASE + 'ajustar/#' + id; if (w) w.location.href = u; else location.href = u;
  }
  async function recibir(id) { var d = await bd(); return new Promise(function (ok, mal) { var q = d.transaction('w').objectStore('w').get(id); q.onsuccess = function () { d.close(); ok(q.result || null); }; q.onerror = function () { mal(q.error); }; }); }

  g.AJUSTE_ING = {version: '20261230', PASO: PASO, leer: leer, poner: poner, clavear: clavear, barra: barra, abrir: abrir, flujo: flujo, aplicar: aplicar, quitar: quitar, ajustado: ajustado, pdf: pdf, registro: registro, word: word, recibir: recibir, aviso: aviso};
})(window);
