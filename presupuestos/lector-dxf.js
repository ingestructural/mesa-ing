/* Lector DXF ING — Presupuestos ING (Mesa de Cálculo)
   Lee un DXF ASCII (AutoCAD 2000 o posterior), ubica láminas, vistas, títulos, cotas, textos y contornos,
   y cubica las fundaciones con el método de las planillas ING:
     hormigón = L × B × H × N° · moldaje zapata = 2(L + B) × H × N° · emplantillado = 0,05 × L × (B + 0,20) × N°
     pedestal / cáliz = paredes con 2(L + B) × H de moldaje cada una.
   No depende del nombre de las capas: usa títulos de vista, marcas de texto, cotas y contornos.
   Las capas solo sirven para separar lo existente y lo por demoler.
   Uso: LectorDXF.leer(textoDXF) → modelo ; LectorDXF.cubicar(modelo) → resultado. */
(function (root) {
'use strict';

// ---------- 1. Lectura del archivo DXF ----------
function limpiarTexto(s) {
  return String(s || '')
    .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '')
    .replace(/\\U\+2205|\\U\+00D8|\\U\+00F8|∅/gi, 'Ø').replace(/\\U\+00B0/gi, '°')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
}
function limpiarMText(s) {
  return limpiarTexto(s)
    .replace(/\\P/g, ' | ').replace(/\\X/g, ' | ').replace(/\\~/g, ' ')
    .replace(/\\[ACFHQTWfacfhqtw][^;\\{}]*;/g, '')
    .replace(/\\S([^;^#\/]*)[\^#\/]([^;]*);/g, '$1/$2')
    .replace(/\\[LlOoKkNn]/g, '').replace(/[{}]/g, '')
    .replace(/\s+\|\s+\|/g, ' |').replace(/\s+/g, ' ').trim();
}

function leer(txt) {
  const L = txt.split(/\r?\n/);
  const n = L.length - 1;
  let i = 0;
  const M = { ver: '', ins: 0, ents: [], bloques: {}, brPorHandle: {}, layouts: {}, avisos: [] };
  let seccion = null, bloque = null, lista = null;
  let ent = null, ultimoInsert = null;
  function cerrar() {
    if (!ent) return;
    const e = ent; ent = null;
    if (e.t[0] === '_' || !lista) return;
    if (e.t === 'ATTRIB') { if (ultimoInsert) ultimoInsert.at[e.tag] = e.txt; return; }
    if (e.t === 'VERTEX') { if (ultimoInsert && ultimoInsert.t === 'POLYLINE') ultimoInsert.p.push([e.x, e.y]); return; }
    if (e.t === 'SEQEND') { ultimoInsert = null; return; }
    if (e.t === 'INSERT' || e.t === 'POLYLINE') ultimoInsert = e; else ultimoInsert = null;
    lista.push(e);
  }
  while (i < n) {
    const c = parseInt(L[i], 10), v = L[i + 1].trim();
    i += 2;
    if (c === 0) {
      cerrar();
      if (v === 'SECTION') { seccion = L[i + 1].trim(); i += 2; lista = seccion === 'ENTITIES' ? M.ents : null; continue; }
      if (v === 'ENDSEC') { seccion = null; lista = null; continue; }
      if (seccion === 'BLOCKS') {
        if (v === 'BLOCK') { bloque = { nombre: '', owner: '', ents: [] }; lista = bloque.ents; ent = { t: '_BLOCK' }; continue; }
        if (v === 'ENDBLK') { if (bloque) M.bloques[bloque.nombre] = bloque; bloque = null; lista = null; continue; }
      }
      if (seccion === 'OBJECTS' && v === 'LAYOUT') { ent = { t: '_LAYOUT', nombre: '', br: '' }; continue; }
      if (seccion === 'TABLES' && v === 'BLOCK_RECORD') { ent = { t: '_BR', h: '', nombre: '' }; continue; }
      if (lista) { ent = { t: v, capa: '0', p: [], x: 0, y: 0 }; continue; }
      ent = null; continue;
    }
    if (seccion === 'HEADER') {
      if (c === 9) M._var = v;
      else if (M._var === '$ACADVER' && c === 1) M.ver = v;
      else if (M._var === '$INSUNITS' && c === 70) M.ins = +v;
      continue;
    }
    if (!ent) continue;
    switch (ent.t) {
      case '_BLOCK':
        if (c === 2) { bloque.nombre = v; } else if (c === 330) bloque.owner = v;
        if (c === 2 || c === 3) { /* nombre */ }
        if (c === 0) {}
        // las entidades del bloque comienzan con el siguiente código 0
        if (c === 1 || c === 4) {}
        continue;
      case '_LAYOUT':
        if (c === 100) ent.sub = v;
        else if (ent.sub === 'AcDbLayout' && c === 1) ent.nombre = v;
        else if (ent.sub === 'AcDbLayout' && c === 330) { ent.br = v; if (ent.nombre) M.layouts[v] = ent.nombre; }
        continue;
      case '_BR':
        if (c === 5) ent.h = v; else if (c === 2) { ent.nombre = v; if (ent.h) M.brPorHandle[ent.h] = v; }
        continue;
    }
    const e = ent;
    switch (c) {
      case 8: e.capa = v; break;
      case 67: e.ps = +v; break;
      case 330: if (!e.owner) e.owner = v; break;
      case 1: if (e.t === 'MTEXT') e.txt = (e.txt3 || '') + v; else e.txt = v; break;
      case 3: if (e.t === 'MTEXT') e.txt3 = (e.txt3 || '') + v; break;
      case 2: if (e.t === 'INSERT') { e.bloque = v; e.at = {}; } else if (e.t === 'ATTRIB') e.tag = v; else if (e.t === 'DIMENSION') e.bloque = v; break;
      case 10:
        if (e.t === 'LWPOLYLINE' || e.t === 'LEADER') e.p.push([+v, 0]); else e.x = +v; break;
      case 20:
        if (e.t === 'LWPOLYLINE' || e.t === 'LEADER') { if (e.p.length) e.p[e.p.length - 1][1] = +v; } else e.y = +v; break;
      case 11: e.x2 = +v; break;
      case 21: e.y2 = +v; break;
      case 12: e.x12 = +v; break;
      case 22: e.y12 = +v; break;
      case 13: e.x3 = +v; break;
      case 23: e.y3 = +v; break;
      case 14: e.x4 = +v; break;
      case 24: e.y4 = +v; break;
      case 40: e.h40 = +v; break;
      case 41: e.f41 = +v; break;
      case 42: e.med = +v; break;
      case 45: e.vh = +v; break;
      case 50: e.ang = +v; break;
      case 51: e.twist = +v; break;
      case 69: e.vid = +v; break;
      case 70: e.f70 = +v; break;
      case 90: e.n90 = +v; break;
    }
  }
  cerrar();
  // Paper space: bloques *Paper_Space* (presentaciones no activas) + entidades con 67=1 (presentación activa)
  M.hojas = [];
  const brNombre = {}; Object.entries(M.brPorHandle).forEach(([h, nm]) => brNombre[nm] = h);
  function nombreLayout(owner, nombreBloque) {
    return M.layouts[owner] || M.layouts[brNombre[nombreBloque]] || nombreBloque;
  }
  Object.values(M.bloques).forEach(b => {
    if (!/^\*paper_space/i.test(b.nombre)) return;
    if (b.ents.length) M.hojas.push({ nombre: nombreLayout(b.owner, b.nombre), ents: b.ents });
  });
  const psAct = M.ents.filter(e => e.ps === 1);
  if (psAct.length) {
    const ow = psAct[0].owner;
    M.hojas.push({ nombre: nombreLayout(ow, '*Paper_Space'), ents: psAct });
  }
  M.ms = M.ents.filter(e => e.ps !== 1);
  delete M.ents;
  return M;
}

// ---------- 2. Modelo de trabajo: textos, cotas, contornos, vistas ----------
const RX_TIT = /^(PLANTA|FUNDACI[OÓ]N|CORTE|SECCI[OÓ]N|ELEVACI[OÓ]N|DETALLE|MURO|COLUMNA|VIGA|LOSA|PEDESTAL|RADIER|MEJORAMIENTO|PREFABRICADA)\b/i;
const RX_EXIST = /EXIST|DEMOL/i;

function preparar(M) {
  const T = [], D = [], P = [], B = [], SG = [];
  const SA = [], LD = [], DOT = [], INS = [];   // LD: directrices (LEADER): punta = elemento señalado, último vértice = junto al texto
  const seg = (x1, y1, x2, y2, capa) => { const l = Math.hypot(x2 - x1, y2 - y1); if (l < 200) return;
    if (l >= 1000) SA.push({ x1, y1, x2, y2, l, ang: ((Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI) + 180) % 180, capa });
    const h = Math.abs(y2 - y1) < 1, vv = Math.abs(x2 - x1) < 1; if (!h && !vv) return;
    SG.push(h ? { o: 'h', c: (y1 + y2) / 2, a: Math.min(x1, x2), b: Math.max(x1, x2), capa } : { o: 'v', c: (x1 + x2) / 2, a: Math.min(y1, y2), b: Math.max(y1, y2), capa }); };
  M.ms.forEach(e => {
    switch (e.t) {
      case 'TEXT': T.push({ s: limpiarTexto(e.txt).trim(), x: e.x, y: e.y, h: e.h40 || 0, capa: e.capa, rot: e.ang || 0 }); break;
      case 'MTEXT': T.push({ s: limpiarMText(e.txt), x: e.x, y: e.y, h: e.h40 || 0, capa: e.capa, rot: e.x2 != null && e.y2 != null && (e.x2 || e.y2) ? Math.atan2(e.y2, e.x2) * 180 / Math.PI : (e.ang || 0) }); break;
      case 'DIMENSION': {
        const tipo = (e.f70 || 0) & 7;
        if (tipo > 1) break;                      // solo cotas lineales y alineadas
        const a = [e.x3, e.y3], b = [e.x4, e.y4];
        let ang = (e.ang || 0) % 180; if (ang < 0) ang += 180;
        let med = e.med;
        if (!(med > 0)) med = Math.abs(ang === 90 ? b[1] - a[1] : ang === 0 ? b[0] - a[0] : Math.hypot(b[0] - a[0], b[1] - a[1]));
        let txt = limpiarMText(e.txt || ''), forzada = null;
        const m = String(e.txt || '').match(/^\{?\\L?(\d+(?:[.,]\d+)?)\}?/);
        if (e.txt && !/<>/.test(e.txt) && m) forzada = parseFloat(m[1].replace(',', '.'));
        D.push({ med, forzada, txt, ang, x: e.x2 ?? (a[0] + b[0]) / 2, y: e.y2 ?? (a[1] + b[1]) / 2, a, b, capa: e.capa });
        break;
      }
      case 'LINE': seg(e.x, e.y, e.x2, e.y2, e.capa); break;
      case 'LWPOLYLINE': case 'POLYLINE': {
        const p = e.p;
        // barra en sección dibujada como «dona» (polilínea de 2 vértices con arco): un punto de armadura
        if (p.length === 2) { const dd = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]); if (dd > 2 && dd < 60) DOT.push({ x: (p[0][0] + p[1][0]) / 2, y: (p[0][1] + p[1][1]) / 2, d: dd, capa: e.capa }); } for (let k = 1; k < p.length; k++) seg(p[k - 1][0], p[k - 1][1], p[k][0], p[k][1], e.capa);
        if (p.length > 2 && (e.f70 & 1)) seg(p[p.length - 1][0], p[p.length - 1][1], p[0][0], p[0][1], e.capa);
        if (p.length < 3) break;
        const cerr = (e.f70 & 1) || (Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1);
        if (!cerr) break;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        p.forEach(q => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
        P.push({ p, x0, y0, x1, y1, w: x1 - x0, hh: y1 - y0, capa: e.capa, ex: RX_EXIST.test(e.capa) });
        break;
      }
      case 'LEADER': if (e.p.length >= 2) LD.push({ p: e.p, capa: e.capa }); break;
      case 'INSERT': INS.push({ bloque: e.bloque, x: e.x, y: e.y, capa: e.capa }); if (e.at && Object.keys(e.at).length) B.push({ bloque: e.bloque, at: e.at, x: e.x, y: e.y, capa: e.capa }); break;
    }
  });
  // objetos repetidos en el mismo lugar (dibujados dos veces) se cuentan una vez
  const unico = (arr, k) => { const vis = new Set(); return arr.filter(o => { const c = k(o); if (vis.has(c)) return false; vis.add(c); return true; }); };
  const r = x => Math.round(x);
  const Tu = unico(T, t => t.s + '|' + r(t.x) + '|' + r(t.y)), Pu = unico(P, p => [r(p.x0), r(p.y0), r(p.w), r(p.hh), p.p.length].join('|')),
    Du = unico(D, d => [r(d.med), r(d.ang), r(d.a[0]), r(d.a[1]), r(d.b[0]), r(d.b[1])].join('|'));
  const dup = (T.length - Tu.length) + (P.length - Pu.length) + (D.length - Du.length);
  T.length = 0; T.push(...Tu); P.length = 0; P.push(...Pu); D.length = 0; D.push(...Du);
  // Vistas = ventanas de las presentaciones (lo que no está en una ventana no se cubica)
  const V = [];
  M.hojas.forEach(h => {
    const cajetin = h.ents.filter(e => e.t === 'TEXT' || e.t === 'MTEXT').map(e => e.t === 'TEXT' ? limpiarTexto(e.txt) : limpiarMText(e.txt))
      .concat(h.ents.filter(e => e.t === 'INSERT' && e.at).flatMap(e => Object.values(e.at).map(limpiarTexto)));
    h.cajetin = cajetin;
    const codigo = cajetin.map(s => (s.match(/[A-Z]{2,4}-\d{5,6}-[A-Z0-9]{1,3}-\d{3}-[A-Z]{2}-\d{3}(?:-[A-Z0-9]+)?/) || [])[0]).find(Boolean) || '';
    h.ents.filter(e => e.t === 'VIEWPORT').forEach(e => {
      if (e.vid === 1 || !(e.vh > 0) || !(e.f41 > 0)) return;
      const esc = e.vh / e.f41, vw = e.h40 * esc, vh = e.vh;
      if (!(vw > 0)) return;
      V.push({ hoja: h.nombre, codigo, x0: e.x12 - vw / 2, x1: e.x12 + vw / 2, y0: e.y12 - vh / 2, y1: e.y12 + vh / 2, esc: Math.round(esc), giro: e.twist || 0 });
    });
  });
  // Si el DXF no trae presentaciones con ventanas, todo el modelo es una sola vista
  if (!V.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    T.forEach(t => { x0 = Math.min(x0, t.x); y0 = Math.min(y0, t.y); x1 = Math.max(x1, t.x); y1 = Math.max(y1, t.y); });
    V.push({ hoja: 'Modelo', codigo: '', x0, x1, y0, y1, esc: 0, giro: 0, sinVentanas: true });
  }
  const dentro = (o, v) => o.x >= v.x0 && o.x <= v.x1 && o.y >= v.y0 && o.y <= v.y1;
  const dentroR = (o, v) => o.x0 >= v.x0 && o.x1 <= v.x1 && o.y0 >= v.y0 && o.y1 <= v.y1;
  V.forEach((v, k) => {
    v.id = k;
    v.T = T.filter(t => dentro(t, v));
    v.D = D.filter(d => dentro(d, v));
    v.P = P.filter(p => dentroR(p, v));
    v.B = B.filter(b => dentro(b, v));
    v.LD = LD.filter(l => dentro({ x: l.p[0][0], y: l.p[0][1] }, v));
    v.DOT = DOT.filter(d => dentro(d, v));
    v.INS = INS.filter(b => dentro(b, v));
    v.SA = SA.filter(g => g.x1 >= v.x0 && g.x1 <= v.x1 && g.y1 >= v.y0 && g.y1 <= v.y1 && g.x2 >= v.x0 && g.x2 <= v.x1 && g.y2 >= v.y0 && g.y2 <= v.y1);
    // posición de cada título (para separar varias vistas dentro de una misma ventana)
    v.posTit = [];
    v.B.forEach(b => Object.values(b.at).forEach(s0 => { const s1 = limpiarTexto(s0).trim(); if (RX_TIT.test(s1)) v.posTit.push({ s: s1, x: b.x, y: b.y }); }));
    v.SG = SG.filter(g => (g.o === 'h' ? (g.c >= v.y0 && g.c <= v.y1 && g.a >= v.x0 && g.b <= v.x1) : (g.c >= v.x0 && g.c <= v.x1 && g.a >= v.y0 && g.b <= v.y1)));
    // títulos: atributos de bloques de título y textos que parten como título
    const tit = [];
    v.B.forEach(b => Object.values(b.at).forEach(s => { s = limpiarTexto(s).trim(); if (RX_TIT.test(s)) tit.push(s); }));
    if (!tit.length) v.T.forEach(t => { if (RX_TIT.test(t.s) && t.s.length < 60) { tit.push(t.s); v.posTit.push({ s: t.s, x: t.x, y: t.y }); } });
    v.titulos = tit;
    // letra de sección/corte dibujada en la vista (bloque de título de sección)
    v.secciones = v.B.filter(b => /secci|corte/i.test(b.bloque)).map(b => String(Object.values(b.at)[0] || '').trim()).filter(Boolean);
    // llamados de corte (bloques con una letra o número corto) que NO son títulos de sección
    v.llamados = v.B.filter(b => !/secci|corte|titulo|nivel|eje|^vert-|^hor-|detalle|vista/i.test(b.bloque)).flatMap(b => Object.values(b.at)).map(s => String(s).trim()).filter(s => /^[A-Z]{1,2}\d?$|^\d{1,2}$/.test(s));
  });
  return { M, T, D, P, B, V, dup };
}

// Armadura escrita en un corte: «nØd» por línea de barras y «n-EØd@s» / «EØd@s» de estribos, junto a la sección r (contorno de hormigón).
// Las líneas se ordenan por su posición (de arriba abajo; si los textos están girados, de izquierda a derecha): la primera y la última son las caras.
function armCorte(T, r, marg = 900) {
  const cerca = t => t.x >= r.x0 - marg && t.x <= r.x1 + marg && t.y >= r.y0 - marg && t.y <= r.y1 + marg;
  const bar = [], est = [];
  T.filter(cerca).forEach(t => { const s = t.s.replace(/\s+/g, '');
    let m = s.match(/^(\d{1,2})Ø(\d{1,2})$/); if (m) { bar.push({ t, n: +m[1], d: +m[2] }); return; }
    m = s.match(/^(?:(\d{1,2})-?)?E-?Ø(\d{1,2})@(\d{2,3})(?:\(TIP\.?\))?$/i); if (m) est.push({ n: m[1] ? +m[1] : null, d: +m[2], s: +m[3] }); });
  if (!bar.length) return null;
  const gir = Math.round((((bar[0].t.rot || 0) % 180) + 180) % 180) === 90;
  const ax = b => gir ? b.t.x : b.t.y, tr = b => gir ? b.t.y : b.t.x;
  // varios cortes iguales en la vista: se usa la columna de textos más cercana a la sección
  const cx = gir ? (r.y0 + r.y1) / 2 : (r.x0 + r.x1) / 2;
  const t0 = bar.slice().sort((a, b) => Math.abs(tr(a) - cx) - Math.abs(tr(b) - cx))[0];
  const col = bar.filter(b => Math.abs(tr(b) - tr(t0)) < 400);
  const vis = new Set(), lin = col.filter(b => { const k = Math.round(ax(b) / 20); if (vis.has(k)) return false; vis.add(k); return true; })
    .sort((a, b) => gir ? ax(a) - ax(b) : ax(b) - ax(a)).map(b => [b.n, b.d]);
  return { lin, est: est[0] || null, txt: col.map(b => b.t.s).concat(est.length ? [est[0].n ? est[0].n + '-EØ' + est[0].d + '@' + est[0].s : 'EØ' + est[0].d + '@' + est[0].s] : []) };
}

// Contorno de un corte (polilínea ortogonal): banda inferior y torres sobre ella
// Rectángulos formados por líneas sueltas (planos que no usan polilíneas cerradas)
function rectsDeLineas(SG, tol = 5) {
  const H = SG.filter(g => g.o === 'h' && !/EJE|COTA|TEXT|SIMB/i.test(g.capa)), Vv = SG.filter(g => g.o === 'v' && !/EJE|COTA|TEXT|SIMB/i.test(g.capa));
  // un lado vertical puede venir cortado (tapado por una viga): se unen los trozos colineales con huecos de hasta 300 mm
  const cubre = (x, y0, y1) => {
    const tr = Vv.filter(g => Math.abs(g.c - x) <= tol && g.b >= y0 - tol && g.a <= y1 + tol).sort((a, b) => a.a - b.a);
    let y = y0; for (const g of tr) { if (g.a > y + 300) return false; y = Math.max(y, g.b); } return y >= y1 - tol;
  };
  const out = [], vis = new Set();
  for (let i = 0; i < H.length; i++) for (let j = 0; j < H.length; j++) {
    const a = H[i], b = H[j]; if (b.c <= a.c + 50) continue;
    if (Math.abs(a.a - b.a) > tol || Math.abs(a.b - b.b) > tol) continue;
    if (!cubre(a.a, a.c, b.c) || !cubre(a.b, a.c, b.c)) continue;
    const k = [a.a, a.c, a.b, b.c].map(Math.round).join('|'); if (vis.has(k)) continue; vis.add(k);
    out.push({ x0: a.a, x1: a.b, y0: a.c, y1: b.c, w: a.b - a.a, hh: b.c - a.c, capa: a.capa });
  }
  return out;
}

function perfilCorte(poly) {
  const ys = [...new Set(poly.p.map(q => Math.round(q[1])))].sort((a, b) => a - b);
  if (ys.length < 2) return null;
  const base = ys[0], top = ys[ys.length - 1];
  const W = poly.w, h1 = ys[1] - base;
  const arriba = poly.p.filter(q => Math.round(q[1]) === top).map(q => q[0]).sort((a, b) => a - b);
  const torres = []; for (let k = 0; k + 1 < arriba.length; k += 2) torres.push(arriba[k + 1] - arriba[k]);
  return { W, h1, h2: top - base - h1, torres };
}
// Tramos de elementos lineales en planta: pares de líneas paralelas separadas W (± 5 mm) que se traslapan
function tramosBanda(SG, W, excl) {
  const out = [];
  ['h', 'v'].forEach(o => {
    const L = SG.filter(g => g.o === o && !excl(g)).sort((a, b) => a.c - b.c);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const d = L[j].c - L[i].c; if (d > W + 5) break; if (d < W - 5) continue;
      const a = Math.max(L[i].a, L[j].a), b = Math.min(L[i].b, L[j].b);
      if (b - a > 300) out.push({ o, c: (L[i].c + L[j].c) / 2, a, b, l: b - a });
    }
  });
  // un mismo tramo puede salir dos veces (líneas repetidas o partidas): se fusionan los traslapos
  const res = [];
  out.sort((x, y) => x.o.localeCompare(y.o) || x.c - y.c || x.a - y.a).forEach(t => {
    const u = res.find(r => r.o === t.o && Math.abs(r.c - t.c) < 5 && t.a < r.b - 1 && t.b > r.a + 1);
    if (u) { u.a = Math.min(u.a, t.a); u.b = Math.max(u.b, t.b); u.l = u.b - u.a; } else res.push(Object.assign({}, t));
  });
  return res;
}

// ---------- 3. Cubicación de fundaciones ----------
const normMarca = s => String(s).replace(/\s+/g, '').replace(/^f/, 'F').replace(/^F\.?0*(\d)/, 'F$1');
const cerca = (a, b, tol) => Math.abs(a - b) <= tol;

function cubicar(M) {
  const W = preparar(M);
  const avisos = [], fund = [], lecturas = [];
  const V = W.V;
  if (W.dup) lecturas.push(`${W.dup} objetos dibujados dos veces en el mismo lugar se contaron una sola vez.`);
  lecturas.push(`${M.hojas.length} presentaciones, ${V.length} vistas, ${W.T.length} textos, ${W.D.length} cotas.`);
  if (M.ins && M.ins !== 4) avisos.push({ g: 'media', s: `Unidad del dibujo declarada ${M.ins} (se esperaba mm = 4). Se asume mm y se verifica con las cotas.` });
  // Planta de fundaciones
  const plantas = V.filter(v => v.titulos.some(t => /^PLANTA\s+(DE\s+)?FUNDACI/i.test(t)));
  if (!plantas.length) avisos.push({ g: 'alta', s: 'No se encontró una vista titulada «PLANTA DE FUNDACIONES»: no se pueden contar las fundaciones.' });
  if (plantas.length > 1) avisos.push({ g: 'media', s: `Hay ${plantas.length} vistas «PLANTA DE FUNDACIONES»; se suman todas (revisar si son la misma planta en dos láminas).` });
  const conteo = {};
  plantas.forEach(pv => pv.T.forEach(t => {
    if (RX_EXIST.test(t.capa)) return;
    const s = t.s.trim(); if (!/^F\.?\d+[a-z]?$/i.test(s)) return;
    const k = normMarca(s); conteo[k] = (conteo[k] || 0) + 1;
  }));
  // Tipos de fundación: vistas tituladas «FUNDACIÓN Fx»
  const tipos = [];
  V.forEach(v => v.titulos.forEach(t => { const m = t.match(/^FUNDACI[OÓ]N\s+(F[\w.]*)/i); if (m) tipos.push({ v, marca: normMarca(m[1]), titulo: t }); }));
  const vistosTipo = new Set();
  tipos.forEach(({ v, marca }) => {
    if (vistosTipo.has(marca)) { avisos.push({ g: 'media', s: `La fundación ${marca} aparece dibujada en más de una vista; se usa la primera.` }); return; }
    vistosTipo.add(marca);
    const F = { marca, hoja: v.hoja, codigo: v.codigo, escala: v.esc, L: null, B: null, H: null, N: conteo[marca] || 0, ped: [], cortes: [], notas: [] };
    // L y B: cotas horizontales y verticales mayores de la planta del tipo
    const hzD = v.D.filter(d => d.ang === 0 && d.forzada == null).sort((a, b) => b.med - a.med);
    const vtD = v.D.filter(d => d.ang === 90 && d.forzada == null).sort((a, b) => b.med - a.med);
    const rect = v.P.filter(p => !p.ex && p.p.length <= 5).sort((a, b) => b.w * b.hh - a.w * a.hh);
    let bx = hzD[0] ? hzD[0].med : 0, by = vtD[0] ? vtD[0].med : 0;
    if (!bx || !by) { if (rect[0]) { bx = bx || rect[0].w; by = by || rect[0].hh; } }
    // caja de la zapata en planta: contorno dibujado o extremos de las cotas mayores
    let caja = rect.find(p => cerca(p.w, bx, 5) && cerca(p.hh, by, 5));
    if (!caja && hzD[0] && vtD[0]) caja = { x0: Math.min(hzD[0].a[0], hzD[0].b[0]), x1: Math.max(hzD[0].a[0], hzD[0].b[0]), y0: Math.min(vtD[0].a[1], vtD[0].b[1]), y1: Math.max(vtD[0].a[1], vtD[0].b[1]) };
    const enCaja = p => caja && p.x0 >= caja.x0 - 2 && p.x1 <= caja.x1 + 2 && p.y0 >= caja.y0 - 2 && p.y1 <= caja.y1 + 2;
    if (v.T.some(t => RX_EXIST.test(t.s))) F.revisar = 'la planta del tipo incluye una fundación existente o por demoler: confirmar medidas de la obra nueva';
    // cortes del tipo: por letra de llamado; si no hay, por ancho del emplantillado (= lado + 100 mm)
    let cortes = V.filter(s => s !== v && s.secciones.some(l => v.llamados.includes(l)));
    if (!cortes.length) cortes = V.filter(s => s !== v && s.hoja === v.hoja && s.P.some(p => cerca(p.hh, 50, 2) && (cerca(p.w, bx + 100, 5) || cerca(p.w, by + 100, 5))));
    cortes = [...new Set(cortes)];
    F.cortes = [...new Set(cortes.map(s => s.secciones.join('/') || ('vista ' + s.id)))];
    // en los cortes: emplantillado (franja de 50 mm), altura de zapata y de pedestal
    const Hs = [], Hps = [], anchosEmpl = []; let torres = 0;
    cortes.forEach(s => {
      const empl = s.P.filter(p => cerca(p.hh, 50, 2) && (cerca(p.w, bx + 100, 5) || cerca(p.w, by + 100, 5)));
      empl.forEach(e => anchosEmpl.push(Math.round(e.w)));
      const cont = s.P.filter(p => !p.ex && p.p.length >= 6 && (cerca(p.w, bx, 5) || cerca(p.w, by, 5))).sort((a, b) => b.w * b.hh - a.w * a.hh)[0];
      if (cont) {
        const ys = [...new Set(cont.p.map(q => Math.round(q[1])))].sort((a, b) => a - b);
        const base = ys[0], h1 = ys[1] - base, total = ys[ys.length - 1] - base;
        Hs.push(h1); if (total > h1 + 1) Hps.push(total - h1);
        // torres sobre la zapata: 1 = pedestal macizo, 2 = cáliz (paredes)
        const arriba = cont.p.filter(q => Math.round(q[1]) === ys[ys.length - 1]).length;
        torres = Math.max(torres, Math.round(arriba / 2));
        return;
      }
      if (empl.length) {
        const topE = Math.max(...empl.map(e => e.y1));
        const vs = s.D.filter(d => d.ang === 90 && d.forzada == null && cerca(Math.min(d.a[1], d.b[1]), topE, 3)).map(d => d.med).sort((a, b) => a - b);
        if (vs.length) { Hs.push(vs[0]); if (vs.length > 1) Hps.push(vs[vs.length - 1] - vs[0]); }
        return;
      }
      const rc = s.P.filter(p => !p.ex && p.p.length <= 5 && (cerca(p.w, bx, 5) || cerca(p.w, by, 5)));
      if (rc[0]) Hs.push(rc[0].hh);
    });
    const H = Hs.length ? Math.max(...Hs) : null, Hp = Hps.length ? Math.max(...Hps) : null;
    if (new Set(Hs.map(Math.round)).size > 1) F.notas.push(`los cortes dan alturas distintas (${[...new Set(Hs.map(Math.round))].join(' / ')} mm); se usa la mayor`);
    if (!anchosEmpl.length && cortes.length) F.notas.push('no se ubicó el emplantillado dibujado en los cortes');
    F.L = Math.max(bx, by) / 1000; F.B = Math.min(bx, by) / 1000; F.H = H != null ? H / 1000 : null;
    // pedestal o cáliz: rectángulos dentro de la zapata en la planta del tipo
    const inter = rect.filter(p => p !== caja && enCaja(p) && p.w < bx - 10 && p.hh < by - 10 && p.w >= 150);
    const grupos = {}; inter.forEach(p => { const k = Math.round(p.w) + 'x' + Math.round(p.hh); (grupos[k] = grupos[k] || []).push(p); });
    const tam = Object.keys(grupos).map(k => ({ w: +k.split('x')[0], h: +k.split('x')[1], n: grupos[k].length })).sort((a, b) => b.w * b.h - a.w * a.h);
    if (tam.length && Hp) {
      const ext = tam[0], int = tam.find(t => t !== ext && t.w < ext.w && t.h < ext.h);
      const col = int && tam.find(t => t !== ext && t !== int && t.w < int.w && t.h < int.h);
      const nPed = ext.n;
      if (int && col && torres !== 1) {
        // cáliz: dos paredes del largo exterior y dos interiores entre ellas (método ING)
        const tx = (ext.w - int.w) / 2, ty = (ext.h - int.h) / 2;
        const largoX = ext.w >= ext.h;
        F.ped.push({ tipo: 'Cáliz', l: (largoX ? ext.w : ext.h) / 1000, b: (largoX ? ty : tx) / 1000, h: Hp / 1000, son: 2 * nPed });
        F.ped.push({ tipo: 'Cáliz', l: (largoX ? int.h : int.w) / 1000, b: (largoX ? tx : ty) / 1000, h: Hp / 1000, son: 2 * nPed });
      } else {
        F.ped.push({ tipo: 'Pedestal', l: Math.max(ext.w, ext.h) / 1000, b: Math.min(ext.w, ext.h) / 1000, h: Hp / 1000, son: nPed });
      }
    } else if (Hp) F.notas.push(`el corte muestra ${Math.round(Hp)} mm de pedestal, pero su contorno no se ubicó en la planta del tipo`);
    // columnas que recibe la zapata (texto «COLUMNA Cx 500x550» en su planta) y cuántas (contornos del tamaño de la columna)
    const colTxt = v.T.map(t => t.s.match(/COLUMNA\s+(C[\w.]*)\s*\|?\s*(\d{3,4})\s*[xX]\s*(\d{3,4})/i)).filter(Boolean);
    if (!colTxt.length) {
      // contorno de columna dentro del cáliz sin texto que la nombre
      const cz = F.ped.find(p => p.tipo === 'Cáliz');
      const chico = cz && rect.filter(p => enCaja(p) && p.w < 900 && p.hh < 900).sort((a, b) => a.w * a.hh - b.w * b.hh)[0];
      if (chico) { F.columnas = { marca: 'C?', a: Math.round(chico.w), b: Math.round(chico.hh), n: rect.filter(p => enCaja(p) && cerca(p.w, chico.w, 5) && cerca(p.hh, chico.hh, 5)).length || 1 };
        F.notas.push(`recibe columna de ${Math.round(chico.w)} × ${Math.round(chico.hh)} mm sin marca en su planta`); }
    }
    if (colTxt.length) {
      const cw = +colTxt[0][2], chh = +colTxt[0][3];
      const nCol = rect.filter(p => enCaja(p) && ((cerca(p.w, cw, 5) && cerca(p.hh, chh, 5)) || (cerca(p.w, chh, 5) && cerca(p.hh, cw, 5)))).length || 1;
      F.columnas = { marca: colTxt[0][1].toUpperCase(), a: cw, b: chh, n: nCol };
    }
    if (!F.N) avisos.push({ g: 'alta', s: `${marca}: no aparece en la planta de fundaciones (N° = 0).` });
    if (!(F.L > 0 && F.B > 0)) avisos.push({ g: 'alta', s: `${marca}: no se pudieron leer L y B en la planta del tipo.` });
    if (F.H == null) avisos.push({ g: 'alta', s: `${marca}: no se pudo leer la altura H en sus cortes (${F.cortes.join(', ') || 'sin cortes'}).` });
    if (v.D.some(d => d.forzada != null)) F.notas.push('la planta del tipo tiene cotas con texto escrito a mano (no se usaron)');
    fund.push(F);
  });
  // Planos sin vista «FUNDACIÓN Fx»: el tipo se arma con su contorno en la planta (rectángulo de líneas) y sus cortes «CORTE n-n (F.0x)»
  const faltan = Object.keys(conteo).filter(k => !vistosTipo.has(k));
  const rectsFund = [];   // contornos en planta de zapatas leídas por cortes (para descontar vigas que pasan sobre ellas)
  if (faltan.length) {
    const zonas = [];   // cada título de corte con lo que está sobre él
    V.forEach(v => v.posTit.forEach(pt => {
      const m = pt.s.match(/^CORTE\s+[\w-]+\s*\((F\.?\s*\d+[a-z]?)\)/i); if (!m) return;
      // un objeto es del título que tiene justo debajo (la fila de títulos más próxima) y más cerca en x de su centro
      const th = (v.T.find(t => t.s === pt.s && cerca(t.x, pt.x, 1)) || {}).h || 5 * (v.esc || 25);
      const cx = q => q.x + 0.4 * q.s.length * th;
      const mio = o => {
        const bajo = v.posTit.filter(q => q.y < o.y + 200); if (!bajo.length) return false;
        const yf = Math.max(...bajo.map(q => q.y)), fila = bajo.filter(q => q.y > yf - 400);
        return fila.sort((a, b) => Math.abs(o.x - cx(a)) - Math.abs(o.x - cx(b)))[0] === pt;
      };
      zonas.push({ v, marca: normMarca(m[1]), titulo: pt.s, D: v.D.filter(d => mio(d)), P: v.P.filter(p => mio({ x: (p.x0 + p.x1) / 2, y: (p.y0 + p.y1) / 2 })), T: v.T.filter(t => mio(t)), B: v.B.filter(b => mio(b)) });
    }));
    const marcasPl = []; plantas.forEach(pv => pv.T.forEach(t => { if (/^F\.?\d+[a-z]?$/i.test(t.s.trim()) && !RX_EXIST.test(t.capa)) marcasPl.push({ pv, t, k: normMarca(t.s.trim()) }); }));
    const rectsPl = new Map(); plantas.forEach(pv => rectsPl.set(pv, rectsDeLineas(pv.SG).concat(pv.P.filter(p => !p.ex && p.p.length <= 5))));
    faltan.forEach(marca => {
      const zs = zonas.filter(z => z.marca === marca);
      if (!zs.length) { avisos.push({ g: 'alta', s: `${marca} aparece ${conteo[marca]} veces en la planta, pero no hay vista «FUNDACIÓN ${marca}» ni «CORTE (${marca})» con su detalle.` }); return; }
      vistosTipo.add(marca);
      const F = { marca, hoja: zs[0].v.hoja, codigo: zs[0].v.codigo, escala: zs[0].v.esc, L: null, B: null, H: null, N: conteo[marca], ped: [], cortes: [...new Set(zs.map(z => z.titulo))], notas: [], porCortes: true };
      Object.defineProperty(F, '_zonas', { value: zs, enumerable: false });
      // en cada corte: ancho (cota horizontal mayor), emplantillado (cota vertical de 50), H (cota sobre el emplantillado), pedestal (cota sobre la zapata)
      const anchos = [], Hs = [], Hps = [], peds = [], arms = [];
      zs.forEach(z => {
        const hz = z.D.filter(d => d.ang === 0 && d.forzada == null).sort((a, b) => b.med - a.med); if (hz[0]) anchos.push(hz[0].med);
        const vt = z.D.filter(d => d.ang === 90 && d.forzada == null);
        const ext = d => [Math.min(d.a[1], d.b[1]), Math.max(d.a[1], d.b[1])];
        const em = vt.find(d => cerca(d.med, 50, 2) || cerca(d.med, 100, 2) && false);
        if (em) {
          const top = ext(em)[1];
          const hz1 = vt.filter(d => d !== em && cerca(ext(d)[0], top, 3)).sort((a, b) => a.med - b.med)[0];
          if (hz1) { Hs.push(hz1.med); const t2 = ext(hz1)[1]; const hp = vt.filter(d => d !== hz1 && cerca(ext(d)[0], t2, 3)).sort((a, b) => a.med - b.med)[0]; if (hp) Hps.push(hp.med); }
        }
        // sección del pedestal: rectángulo del contorno de hormigón dentro de la zona (no de fierros)
        z.P.filter(p => /CONTORN/i.test(p.capa) && p.p.length <= 5 && p.w >= 150 && p.w < 1500 && p.hh < 1500).forEach(p => { peds.push([Math.round(p.w), Math.round(p.hh)]);
          const a = armCorte(z.T, p); if (a) arms.push(a); });
      });
      // contorno en planta: rectángulo de líneas junto a la marca con un lado igual al ancho del corte
      const ms = marcasPl.filter(m => m.k === marca);
      const lados = [];
      ms.forEach(m => {
        const rs = (rectsPl.get(m.pv) || []).filter(r => r.w >= 1000 && r.hh >= 1000)
          .map(r => ({ r, d: (m.t.x >= r.x0 && m.t.x <= r.x1 && m.t.y >= r.y0 && m.t.y <= r.y1) ? 0 : Math.hypot(Math.max(r.x0 - m.t.x, 0, m.t.x - r.x1), Math.max(r.y0 - m.t.y, 0, m.t.y - r.y1)) }))
          .filter(o => o.d < 2500).sort((a, b) => a.d - b.d || a.r.w * a.r.hh - b.r.w * b.r.hh);
        if (rs[0]) {
          let [l, b] = [Math.round(rs[0].r.w), Math.round(rs[0].r.hh)].sort((a, b) => b - a);
          // el ancho manda el corte; la planta da el largo (lado más alejado del ancho del corte)
          const a = anchos.length ? Math.round(Math.min(...anchos)) : null;
          if (a) { const otro = Math.abs(l - a) <= Math.abs(b - a) ? b : l, propio = otro === l ? b : l;
            if (Math.abs(propio - a) > 5) F.notas.push(`la planta dibuja ${propio} mm donde el corte acota ${a} mm; se usa el corte`);
            [l, b] = [Math.max(otro, a), Math.min(otro, a)]; }
          lados.push(l + 'x' + b);
          F._rect = F._rect || rs[0].r; rectsFund.push({ r: rs[0].r, F });
        }
      });
      const frec = {}; lados.forEach(k => frec[k] = (frec[k] || 0) + 1);
      const top = Object.keys(frec).sort((a, b) => frec[b] - frec[a])[0];
      if (top) { const [l, b] = top.split('x').map(Number); F.L = l / 1000; F.B = b / 1000; if (Object.keys(frec).length > 1) F.notas.push(`la planta muestra tamaños distintos para ${marca} (${Object.keys(frec).join(', ')}); se usa ${top}`); if (lados.length < ms.length) F.notas.push(`${ms.length - lados.length} de ${ms.length} marcas sin contorno ubicado en la planta`); }
      else if (anchos.length) { const a = [...new Set(anchos.map(Math.round))].sort((x, y) => y - x); F.L = a[0] / 1000; F.B = (a[1] || a[0]) / 1000; F.notas.push(a[1] ? 'L y B tomados de dos cortes (sin contorno en la planta)' : 'B supuesto igual a L: un solo corte y sin contorno en la planta (revisar)'); if (!a[1]) F.revisar = 'falta el segundo lado de la zapata'; }
      F.H = Hs.length ? Math.max(...Hs) / 1000 : null;
      // nivel de sello de fundación (símbolo de nivel con «N.S.F.»)
      const nsf = zs.flatMap(z => z.B).map(b => { const v = Object.values(b.at).map(x => limpiarTexto(x).trim()); if (!v.some(x => /N\.?\s?S\.?\s?F/i.test(x))) return null;
        const n = v.map(x => x.replace(/%%P|±/i, '').match(/^([+-]?\d+[.,]\d{1,3})$/)).find(Boolean); return n ? parseFloat(n[1].replace(',', '.')) : null; }).filter(x => x != null);
      if (nsf.length) { F.nsf = Math.min(...nsf); if (new Set(nsf).size > 1) F.notas.push(`los cortes indican sellos distintos (${[...new Set(nsf)].join(' / ')}); se usa el más bajo`); }
      if (new Set(Hs.map(Math.round)).size > 1) F.notas.push(`los cortes dan alturas distintas (${[...new Set(Hs.map(Math.round))].join(' / ')} mm); se usa la mayor`);
      const Hp = Hps.length ? Math.max(...Hps) : null;
      if (Hp) {
        const pk = {}; peds.forEach(q => { const k = q.sort((a, b) => b - a).join('x'); pk[k] = (pk[k] || 0) + 1; });
        const pd = Object.keys(pk).sort((a, b) => pk[b] - pk[a])[0];
        if (pd) { const [l, b] = pd.split('x').map(Number);
          let son = 1;
          if (F._rect) { const R = F._rect, pv = ms[0].pv;
            const enR = (x0, y0, x1, y1) => x0 >= R.x0 - 5 && x1 <= R.x1 + 5 && y0 >= R.y0 - 5 && y1 <= R.y1 + 5;
            const pr = rectsDeLineas(pv.SG).concat(pv.P).filter(r => enR(r.x0, r.y0, r.x1, r.y1) && ((cerca(r.w, l, 10) && cerca(r.hh, b, 10)) || (cerca(r.w, b, 10) && cerca(r.hh, l, 10))));
            const u = new Set(pr.map(r => Math.round(r.x0 / 10) + '|' + Math.round(r.y0 / 10)));
            if (u.size) son = u.size; }
          const pe = { tipo: 'Pedestal', l: l / 1000, b: b / 1000, h: Hp / 1000, son };
          if (arms.length) { const fa = {}; arms.forEach(a => { const k = JSON.stringify([a.lin, a.est]); fa[k] = fa[k] || { a, n: 0 }; fa[k].n++; });
            const a = Object.values(fa).sort((x, y) => y.n - x.n)[0].a, L = a.lin;
            pe.ar = { si: L[0], im: L.slice(1, -1), ...(a.est ? { es: [a.est.d, a.est.s / 10] } : {}) };
            if (L.length > 1 && (L[0][0] !== L[L.length - 1][0] || L[0][1] !== L[L.length - 1][1])) F.notas.push(`pedestal: caras con barras distintas (${L[0][0]}Ø${L[0][1]} y ${L[L.length - 1][0]}Ø${L[L.length - 1][1]}); se usa la primera en ambas`);
            pe.arTxt = a.txt.join(', '); }
          F.ped.push(pe); }
        else F.notas.push(`el corte muestra ${Math.round(Hp)} mm de pedestal, pero no se ubicó su sección`);
      }
      delete F._rect; F.notas = [...new Set(F.notas)];
      if (!(F.L > 0 && F.B > 0)) avisos.push({ g: 'alta', s: `${marca}: no se pudieron leer L y B.` });
      if (F.H == null) avisos.push({ g: 'alta', s: `${marca}: no se pudo leer la altura H en sus cortes (${F.cortes.join(', ')}).` });
      fund.push(F);
    });
  }
  // Armaduras de fundaciones (mallas): «Ø16@200; 4900» con «Lt=5800» cercano; «DM» = doble malla
  const barras = [];
  fund.forEach(F => {
    if (F.porCortes) {
      // mallas en los cortes: «Ø16@200» con «LT=4300» cercano; M.S. y M.I. = dos mallas. La barra cruza el ancho del corte y se reparte a lo largo del otro lado.
      const vistos = new Set();
      (F._zonas || []).forEach(z => {
        const dosM = z.T.some(t => /M\.\s?S\./i.test(t.s)) && z.T.some(t => /M\.\s?I\./i.test(t.s));
        z.T.forEach(t => {
          const m = t.s.match(/^(?:M\.\s?[SI]\.\s*~?\s*)?Ø(\d{1,2})@(\d{2,3})$/); if (!m || /M\.\s?[SI]/i.test(t.s)) return;
          const lt = z.T.filter(u => /^LT\s?=\s?\d{3,5}$/i.test(u.s)).sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
          if (!lt || Math.hypot(lt.x - t.x, lt.y - t.y) > 20 * (t.h || 50)) return;
          const Lt = +lt.s.replace(/\D/g, ''); const k = m[1] + '@' + m[2] + ':' + Lt; if (vistos.has(k)) return; vistos.add(k);
          const ancho = Math.max(...z.D.filter(d => d.ang === 0 && d.forzada == null).map(d => d.med)) / 1000;
          const perp = cerca(ancho, F.B, 0.01) ? F.L : F.B, sep = +m[2] / 1000, rec = +(perp - 0.1).toFixed(3), son = dosM ? 2 : 1;
          barras.push({ el: F.marca, d: +m[1], sep, l: Lt / 1000, rec, son, N: F.N, nb: (Math.ceil(rec / sep - 1e-9) + 1) * son * F.N, txt: `${t.s} · ${lt.s}${dosM ? ' · M.S. y M.I.' : ''} (${z.titulo})` });
        });
      });
      if (!vistos.size) avisos.push({ g: 'media', s: `${F.marca}: no se ubicaron las mallas en sus cortes.` });
      else if (vistos.size === 1 && !cerca(F.L, F.B, 0.001)) F.notas.push('los cortes muestran la malla en una sola dirección; en la cubicación se aplica la misma malla en ambas direcciones (revisar)');
      return;
    }
    const vs = V.filter(v => v.titulos.some(t => normMarca((t.match(/^FUNDACI[OÓ]N\s+(F[\w.]*)/i) || [])[1] || '') === F.marca));
    const cortesV = V.filter(v => F.cortes.includes(v.secciones.join('/')));
    const todas = [...vs, ...cortesV];
    const dm = todas.some(v => v.T.some(t => /^DM\s*Ø/i.test(t.s)));
    const vistos = new Set();
    todas.forEach(v => v.T.forEach(t => {
      const m = t.s.match(/^Ø(\d{1,2})@(\d{2,3});\s*(\d{3,5})$/); if (!m) return;
      const lt = v.T.filter(u => /^Lt=\d{3,5}$/.test(u.s)).sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
      const Lt = lt ? +lt.s.slice(3) : +m[3];
      const k = m[1] + '@' + m[2] + ':' + Lt;
      // recorrido = lado perpendicular − 2 × 50 mm; la barra corre a lo largo del lado más próximo a su largo
      const rec0 = +m[3], dL = Math.abs(rec0 - (F.L * 1000 - 100)), dB = Math.abs(rec0 - (F.B * 1000 - 100));
      if (Math.min(dL, dB) > 150) return;                // la barra no corresponde a esta zapata
      const lado = dL <= dB ? F.L : F.B, perp = lado === F.L ? F.B : F.L;
      if (vistos.has(k)) return; vistos.add(k);
      const rec = +(perp - 0.1).toFixed(3), sep = +m[2] / 1000;
      barras.push({ el: F.marca, d: +m[1], sep, l: Lt / 1000, rec, son: dm ? 2 : 1, N: F.N, nb: (Math.ceil(rec / sep - 1e-9) + 1) * (dm ? 2 : 1) * F.N, txt: t.s + (lt ? ' · ' + lt.s : '') });
    }));
    const mias = barras.filter(b => b.el === F.marca);
    // zapata cuadrada con una sola indicación: la malla va en ambas direcciones
    if (mias.length === 1 && cerca(F.L, F.B, 0.001)) { const b = Object.assign({}, mias[0], { txt: mias[0].txt + ' (2.ª dirección, zapata cuadrada)' }); barras.push(b); mias.push(b); }
    if (mias.length === 1 && !cerca(F.L, F.B, 0.001)) avisos.push({ g: 'media', s: `${F.marca}: solo se ubicó la malla en una dirección (${mias[0].txt}).` });
    // barras de borde «1+1-Ø16»: (a + b) barras por malla, con el largo de cada malla
    const borde = todas.flatMap(v => v.T).map(t => t.s.match(/^(\d)\+(\d)-Ø(\d{1,2})$/)).find(Boolean);
    if (borde && mias.length) {
      const nb = (+borde[1] + +borde[2]);
      mias.slice().forEach(b => barras.push({ el: F.marca, d: +borde[3], sep: null, l: b.l, rec: null, son: nb * b.son, N: F.N, nb: nb * b.son * F.N, txt: borde[0] + ' de borde, largo de la malla ' + b.txt.split(' · ')[0] }));
    }
    if (!vistos.size) avisos.push({ g: 'media', s: `${F.marca}: no se ubicaron las mallas de la zapata (texto «Ø..@..; largo»).` });
  });
  // Elementos lineales: muros y vigas de fundación (corrida + muro o viga sobre ella)
  const lineales = [];
  const vistosL = new Set();
  V.forEach(v => v.titulos.forEach(t => {
    const m = t.match(/^MURO\s+(M[\w.]*)/i) || t.match(/^VIGA\s+(?:DE\s+)?FUNDACI[OÓ]N\s+([\w.\/-]+)/i) || t.match(/^VIGA\s+(VF\.?\s?\d+[a-z]?)$/i); if (!m) return;
    const marca = m[1].toUpperCase(); if (vistosL.has(marca)) return; vistosL.add(marca);
    const cont = v.P.filter(p => !p.ex && p.p.length >= 6 && !/FIERRO|ACERO|ARMAD|ESTRIB/i.test(p.capa)).sort((a, b) => b.w * b.hh - a.w * a.hh)[0];
    const pc = cont && perfilCorte(cont);
    const E = { marca, tipo: /^MURO/i.test(t) ? 'Muro' : 'Viga de fundación', hoja: v.hoja, escala: v.esc, W: null, h1: null, e: null, h2: null, tramos: [], notas: [] };
    if (pc && pc.torres.length === 1) { E.W = pc.W / 1000; E.h1 = pc.h1 / 1000; E.e = pc.torres[0] / 1000; E.h2 = pc.h2 / 1000; }
    else if (pc) { E.W = pc.W / 1000; E.h1 = (pc.h1 + pc.h2) / 1000; E.notas.push('corte sin muro o viga sobre la corrida'); }
    else {
      // corte rectangular (viga de fundación sin corrida): contorno de hormigón de 4 lados
      const r = v.P.filter(p => !p.ex && p.p.length <= 5 && /CONTORN/i.test(p.capa)).sort((a, b) => b.w * b.hh - a.w * a.hh)[0];
      if (r) { E.W = Math.round(r.w) / 1000; E.h1 = Math.round(r.hh) / 1000; E.notas.push('sección rectangular'); }
      else avisos.push({ g: 'alta', s: `${marca}: no se ubicó el contorno del corte en la vista «${t}».` });
    }
    { const sec = (r0 => r0)(v.P.filter(p => !p.ex && p.p.length <= 5 && /CONTORN/i.test(p.capa)).sort((a, b) => b.w * b.hh - a.w * a.hh)[0] || cont);
      const a = sec && !E.e && armCorte(v.T, sec);
      if (a && a.lin.length >= 2) { E.ar = { lt: [a.lin[0]], im: a.lin.slice(1, -1), lb: [a.lin[a.lin.length - 1]], ...(a.est ? { es: [a.est.d, a.est.s / 10] } : {}) }; E.arTxt = a.txt.join(', ');
        if (!a.est) E.notas.push('el corte no indica estribos'); } }
    E.vf = v.T.map(x => x.s.match(/V\.?\s?F\.?\s*\|?\s*\|?\s*(\d{2,4})\s*\/\s*(\d{2,4})/)).find(Boolean) || null;
    lineales.push(E);
  }));
  // especificación «V.F. ancho/alto» escrita en los detalles (viga de fundación sobre corrida)
  const vfTxt = V.flatMap(v => v.T).map(x => x.s.match(/V\.?\s?F\.?\s*\|?\s*\|?\s*(\d{2,4})\s*\/\s*(\d{2,4})/)).find(Boolean);
  if (lineales.length && plantas.length) {
    const etiquetas = plantas.flatMap(pv => pv.T).filter(t => !RX_EXIST.test(t.capa)).map(t => {
      if (/^VF\.?\s?\d+[a-z]?$/i.test(t.s.trim())) return { x: t.x, y: t.y, k: t.s.replace(/\s+/g, '').toUpperCase() };
      const m = t.s.match(/^MURO\s+(M[\w.]*)/i) || t.s.match(/^V\.?\s?F\.?\s*([\w.\/-]+)/i); return m ? { x: t.x, y: t.y, k: m[1].toUpperCase() } : null; }).filter(Boolean);
    const anchos = [...new Set(lineales.filter(E => E.W).map(E => Math.round(E.W * 1000)))];
    anchos.forEach(W => {
      const mios = lineales.filter(E => E.W && Math.round(E.W * 1000) === W);
      const tr = plantas.flatMap(pv => tramosBanda(pv.SG, W, g => RX_EXIST.test(g.capa)));
      let vfE = null, cortos = 0;
      tr.forEach(t => {
        if (t.l < 1000) { cortos++; return; }
        const cx = t.o === 'h' ? (t.a + t.b) / 2 : t.c, cy = t.o === 'h' ? t.c : (t.a + t.b) / 2;
        // la marca debe quedar al costado del tramo: dentro de su largo (± 0,5 m) y a menos de 1,5 m de su eje
        const cand = etiquetas.filter(e => mios.some(E => E.marca === e.k)).map(e => { const u = t.o === 'h' ? e.x : e.y, w = t.o === 'h' ? e.y : e.x;
          return { e, d: (u >= t.a - 500 && u <= t.b + 500) ? Math.abs(w - t.c) : Infinity }; }).sort((a, b) => a.d - b.d)[0];
        let E = cand && cand.d < 1500 ? mios.find(E => E.marca === cand.e.k) : null;
        if (!E && vfTxt) {
          // tramo sin marca: viga de fundación según la especificación V.F. del plano, con la corrida del elemento que la usa
          if (!vfE) { const base = mios.find(x => x.vf) || mios[0];
            vfE = { marca: 'V.F. ' + vfTxt[1] + '/' + vfTxt[2], tipo: 'Viga de fundación', hoja: base.hoja, escala: base.escala, W: W / 1000, h1: base.h1, e: +vfTxt[1] / 1000, h2: +vfTxt[2] / 1000, tramos: [],
              notas: [`tramos de ${W} mm sin marca en planta: se cubican como viga de fundación ${vfTxt[1]}/${vfTxt[2]} sobre corrida de ${W} × ${Math.round(base.h1 * 1000)} mm (la de ${base.marca}); confirmar`], deducida: true };
            lineales.push(vfE); }
          E = vfE;
        }
        if (E && !E.e && rectsFund.length) {
          // viga rectangular que pasa sobre zapatas: sobre la zapata solo se cubica lo que sobresale (alto de la viga − H de la zapata)
          let libre = t.l; const sobre = [];
          rectsFund.forEach(({ r, F }) => {
            const [p0, p1, q0, q1] = t.o === 'h' ? [r.x0, r.x1, r.y0, r.y1] : [r.y0, r.y1, r.x0, r.x1];
            if (t.c < q0 - 5 || t.c > q1 + 5) return;
            const ov = Math.min(t.b, p1) - Math.max(t.a, p0); if (ov <= 10) return;
            libre -= ov; if (F.H && E.h1 > F.H) sobre.push({ l: Math.round(ov), h: +(E.h1 - F.H).toFixed(3), zap: F.marca });
          });
          if (sobre.length) { (E.sobre = E.sobre || []).push(...sobre); if (!E.notas.includes('tramos sobre zapatas: se cubica solo lo que sobresale de la zapata')) E.notas.push('tramos sobre zapatas: se cubica solo lo que sobresale de la zapata'); }
          if (libre > 10) E.tramos.push(Math.round(libre));
        } else if (E) E.tramos.push(Math.round(t.l)); else avisos.push({ g: 'media', s: `Tramo de ${Math.round(t.l)} mm con ancho ${W} mm en planta sin marca de muro o viga cercana: no se cubicó.` });
      });
      if (cortos) lecturas.push(`${cortos} pares de líneas de ${W} mm de separación con menos de 1 m de largo no se tomaron como muro ni viga.`);
    });
    lineales.forEach(E => { E.L = E.tramos.reduce((a, b) => a + b, 0) / 1000; if (!E.tramos.length) avisos.push({ g: 'alta', s: `${E.marca}: no se ubicaron sus tramos en la planta de fundaciones.` }); });
  }

  // ---------- Elementos reconocidos por su texto (cimientos corridos «CC.xx», losas «LOSA e=…», vigas «VIGA VI 20x45») ----------
  // Manda el texto: la marca en la planta dice qué es y dónde está; el corte que muestra la misma marca da la sección;
  // las notas de armadura («V-Ø12@200», «M-Ø12@150», «DM-Ø10@200», «2Ø16», «E-Ø8@200») se asignan al elemento que rotulan.
  const losas = [], vigasT = [];
  const num = x => parseFloat(String(x).replace(/O/g, '0').replace(',', '.'));
  const esH = g => /HORM|CONTORN/i.test(g.capa), noEx = g => !RX_EXIST.test(g.capa);
  const vistasCorte = V.filter(v => v.titulos.some(t => /^CORTE|^SECCI/i.test(t)));
  // sección de una zapata corrida con muro a partir de las líneas de hormigón junto a su marca en el corte
  const seccionCorrida = (v, lx, ly) => {
    const G = v.SG.filter(g => esH(g) && noEx(g));
    const H = G.filter(g => g.o === 'h' && g.b > lx - 1500 && g.a < lx + 1500 && g.c > ly - 800 && g.c < ly + 2500);
    const fondo = H.filter(g => g.l === undefined || true).filter(g => (g.b - g.a) >= 250 && (g.b - g.a) <= 2500).sort((a, b) => a.c - b.c)[0];
    if (!fondo) return null;
    const B = fondo.b - fondo.a, y0 = fondo.c;
    const Vv = G.filter(g => g.o === 'v' && (Math.abs(g.c - fondo.a) < 5 || Math.abs(g.c - fondo.b) < 5) && Math.abs(g.a - y0) < 5);
    const lado = Vv.sort((a, b) => (a.b - a.a) - (b.b - b.a))[0]; if (!lado) return null;
    const hf = lado.b - lado.a, yt = y0 + hf;
    const paso = H.find(g => Math.abs(g.c - yt) < 5 && (g.b - g.a) < B - 50 && (Math.abs(g.a - fondo.a) < 5 || Math.abs(g.b - fondo.b) < 5));
    if (!paso) return { B, hf, e: null, h2: null };
    const e = B - (paso.b - paso.a), xm = Math.abs(paso.a - fondo.a) < 5 ? paso.b : paso.a;   // cara del muro sobre el paso
    const muro = G.filter(g => g.o === 'v' && Math.abs(g.c - xm) < 5 && Math.abs(g.a - yt) < 5).sort((a, b) => (b.b - b.a) - (a.b - a.a))[0];
    return { B, hf, e, h2: muro ? muro.b - muro.a : null, xMuro: xm + (xm === paso.b ? e / 2 : -e / 2), yTop: muro ? muro.b : null };
  };
  // tramos de un elemento lineal de ancho W en planta, junto a sus marcas: se unen los trozos de una misma línea y se prolongan hasta el eje del tramo que llega en la esquina
  const tramosMarca = (pv, W, marcas, otras) => {
    const bs = tramosBanda(pv.SG.filter(noEx), W, () => false);
    const mio = t => { const d = q => { const u = t.o === 'h' ? q.x : q.y, w = t.o === 'h' ? q.y : q.x; return (u >= t.a - 600 && u <= t.b + 600) ? Math.abs(w - t.c) : Infinity; };
      const a = Math.min(...marcas.map(d), Infinity), b = Math.min(...otras.map(d), Infinity); return a < 1500 && a <= b; };
    const sel = bs.filter(mio), out = [];
    sel.sort((x, y) => x.o.localeCompare(y.o) || x.c - y.c || x.a - y.a).forEach(t => { const u = out.find(r => r.o === t.o && Math.abs(r.c - t.c) < 5 && t.a <= r.b + 2 * W + 50);
      if (u) u.b = Math.max(u.b, t.b); else out.push({ o: t.o, c: t.c, a: t.a, b: t.b }); });
    out.forEach(t => out.filter(q => q.o !== t.o).forEach(q => { if (q.a - W <= t.c && t.c <= q.b + W) { if (Math.abs(q.c - t.a) <= 1.5 * W) t.a = Math.min(t.a, q.c); if (Math.abs(q.c - t.b) <= 1.5 * W) t.b = Math.max(t.b, q.c); } }));
    return out.map(t => Object.assign(t, { l: Math.round(t.b - t.a) }));
  };
  const barra = s => { s = s.replace(/\s+/g, ''); let m;
    if ((m = s.match(/^(\d{1,2})(?:\+(\d{1,2}))?Ø(\d{1,2})$/))) return { n: +m[1] + (m[2] ? +m[2] : 0), d: +m[3] };
    if ((m = s.match(/^([A-Z]{1,2})-?Ø(\d{1,2})@(\d{2,3})/i))) return { tipo: m[1].toUpperCase(), d: +m[2], s: +m[3] };
    return null; };
  plantas.forEach(pv => {
    const TT = pv.T.filter(t => !RX_EXIST.test(t.capa));
    const ccT = TT.filter(t => /^C\.?\s?C\.?\s?-?\d{1,3}[A-Z]?$/i.test(t.s.trim()));
    const vgT = TT.map(t => ({ t, m: t.s.match(/^VIGA[\s_]*([A-Z]{1,3})?[\s~_-]*(\d{2,3})\s*[xX]\s*(\d{2,3})/i) })).filter(o => o.m);
    const lsT = TT.map(t => ({ t, m: t.s.match(/^LOSA\b.*?e\s*=\s*([\dO]{1,3}(?:[.,]\d+)?)\s*(cm|mm)?/i) })).filter(o => o.m);
    // cimientos corridos
    const ccs = {}; ccT.forEach(t => { const k = t.s.trim().toUpperCase().replace(/\s+/g, ''); (ccs[k] = ccs[k] || []).push(t); });
    Object.entries(ccs).forEach(([marca, ts]) => {
      if (lineales.some(E => E.marca === marca)) return;
      let sec = null, vSec = null;
      vistasCorte.forEach(v => { if (sec) return; v.T.filter(t => t.s.trim().toUpperCase().replace(/\s+/g, '') === marca).forEach(t => { if (!sec) { const q = seccionCorrida(v, t.x, t.y); if (q && q.e) { sec = q; vSec = v; } } }); });
      const E = { marca, tipo: 'Muro', hoja: pv.hoja, escala: pv.esc, W: null, h1: null, e: null, h2: null, tramos: [], notas: ['reconocido por su marca en la planta y su corte'], porTexto: true };
      if (!sec) { avisos.push({ g: 'alta', s: `${marca}: está en la planta, pero no se encontró su sección en un corte.` }); lineales.push(E); return; }
      E.W = sec.B / 1000; E.h1 = sec.hf / 1000; E.e = sec.e / 1000; E.h2 = sec.h2 != null ? Math.round(sec.h2) / 1000 : null;
      const otras = vgT.map(o => o.t);
      const tr = tramosMarca(pv, sec.e, ts, otras);
      E.tramos = tr.map(t => t.l); E.L = E.tramos.reduce((a, b) => a + b, 0) / 1000;
      if (tr.length) E.notas.push('largo por el eje del muro (esquinas hasta el eje del muro que llega)');
      E._caja = tr.length ? { x0: Math.min(...tr.filter(t => t.o === 'v').map(t => t.c)), x1: Math.max(...tr.filter(t => t.o === 'v').map(t => t.c)), y0: Math.min(...tr.filter(t => t.o === 'h').map(t => t.c)), y1: Math.max(...tr.filter(t => t.o === 'h').map(t => t.c)) } : null;
      // armaduras: notas en los cortes junto al muro y la zapata (V = verticales, H = horizontales, M = malla de la zapata, nØd = barras del borde superior)
      const arT = []; vistasCorte.forEach(v => v.T.forEach(t => { const b = barra(t.s); if (b) arT.push({ v, t, b }); }));
      const pick = k => arT.find(o => o.b.tipo === k);
      const V_ = pick('V'), H_ = pick('H'), M_ = pick('M');
      E.arC = M_ ? { mi: [M_.b.d, M_.b.s / 10] } : null;
      E.arM = V_ ? { mc: [V_.b.d, V_.b.s / 10, 2] } : null;
      E.arEx = [];
      if (H_ && V_ && H_.b.d !== V_.b.d) E.notas.push(`muro: verticales Ø${V_.b.d}@${V_.b.s} y horizontales Ø${H_.b.d}@${H_.b.s}; las horizontales se cuentan aparte`);
      if (H_) E.arH = [H_.b.d, H_.b.s];
      // barras corridas en la cabeza del muro: «nØd» a menos de 400 mm sobre el muro en el corte de armaduras
      const top = arT.filter(o => o.b.n && !o.b.tipo && /ARMAD/i.test(o.v.titulos.join(' ')) && o.t.y > Math.max(...o.v.T.filter(x => barra(x.s) && barra(x.s).tipo).map(x => x.y)));
      if (top.length) E.arTop = [top[0].b.n, top[0].b.d];
      E.arTxt = [V_, H_, M_].filter(Boolean).map(o => o.t.s).concat(E.arTop ? [E.arTop[0] + 'Ø' + E.arTop[1] + ' cabeza'] : []).join(', ');
      lineales.push(E);
    });
    const muroCC = lineales.find(E => E.porTexto && E._caja);
    // losas
    lsT.forEach(({ t, m }) => {
      let e = num(m[1]); if (/mm/i.test(m[2] || '')) e /= 10; if (e > 100) e /= 10;   // cm
      const Lz = { marca: 'LOSA e=' + e + ' cm', hoja: pv.hoja, e: e / 100, L: null, B: null, notas: [] };
      const c = muroCC && muroCC._caja;
      if (c && t.x > c.x0 && t.x < c.x1 && t.y > c.y0 && t.y < c.y1) { Lz.L = Math.round(c.x1 - c.x0 - muroCC.e * 1000) / 1000; Lz.B = Math.round(c.y1 - c.y0 - muroCC.e * 1000) / 1000; Lz.notas.push(`entre las caras interiores de ${muroCC.marca}`); }
      else { const r = rectsDeLineas(pv.SG.filter(noEx)).filter(q => t.x > q.x0 && t.x < q.x1 && t.y > q.y0 && t.y < q.y1).sort((a, b) => b.w * b.hh - a.w * a.hh)[0];
        if (r) { Lz.L = Math.round(Math.max(r.w, r.hh)) / 1000; Lz.B = Math.round(Math.min(r.w, r.hh)) / 1000; Lz.notas.push('contorno de líneas que encierra el texto (revisar)'); } }
      const dm = t.s.match(/(D?M)\s*-?\s*Ø\s*(\d{1,2})\s*@\s*(\d{2,3})/i);
      if (dm) Lz.ar = { mc: [+dm[2], +dm[3] / 10, /^D/i.test(dm[1]) ? 2 : 1] };
      Lz.arTxt = dm ? dm[0] : '';
      if (!(Lz.L > 0)) avisos.push({ g: 'alta', s: `${Lz.marca}: no se ubicó su contorno en la planta.` });
      losas.push(Lz);
    });
    // vigas rotuladas en planta («VIGA VI 20x45»): ancho y alto del texto, largo del tramo de ese ancho junto al texto
    const grp = {}; vgT.forEach(o => { const a = num(o.m[2]), b = num(o.m[3]), f = a < 100 && b < 100 ? 10 : 1; const k = (o.m[1] || 'V').toUpperCase() + '~' + a * f + 'x' + b * f; (grp[k] = grp[k] || { b: a * f, h: b * f, ts: [], pre: (o.m[1] || 'V').toUpperCase() }).ts.push(o.t); });
    Object.entries(grp).forEach(([k, g]) => {
      const tr = tramosBanda(pv.SG.filter(noEx), g.b, () => false).filter(t => g.ts.some(q => { const u = t.o === 'h' ? q.x : q.y, w = t.o === 'h' ? q.y : q.x; return u >= t.a - 300 && u <= t.b + 300 && Math.abs(w - t.c) < 800; }));
      const vg = { marca: 'VIGA ' + k.replace('~', ' '), b: g.b / 1000, h: g.h / 1000, tramos: tr.map(t => Math.round(t.l)), n: g.ts.length, notas: [] };
      const lz = losas.find(Lz => Lz.e); if (lz) { vg.hLosa = lz.e; vg.notas.push(`bajo ${lz.marca}: se cubica solo lo que cuelga bajo la losa (${g.h} − ${Math.round(lz.e * 1000)} mm)`); }
      // armadura desde la vista «VIGA <designación>»
      const vv = V.find(v => v.titulos.some(t => t.replace(/[\s_~-]/g, '').toUpperCase().includes((g.pre + g.b + 'X' + g.h).toUpperCase())));
      if (vv) {
        const HH = vv.SG.filter(esH); const r = HH.length ? { x0: Math.min(...HH.map(q => q.o === 'h' ? q.a : q.c)), x1: Math.max(...HH.map(q => q.o === 'h' ? q.b : q.c)), y0: Math.min(...HH.map(q => q.o === 'v' ? q.a : q.c)), y1: Math.max(...HH.map(q => q.o === 'v' ? q.b : q.c)) } : null;
        const a = r && armCorte(vv.T, r, 1500);
        if (a && a.lin.length) {
          vg.ar = { lt: [a.lin[0]], lb: [a.lin[a.lin.length - 1]], im: a.lin.slice(1, -1), ...(a.est ? { es: [a.est.d, a.est.s / 10] } : {}) };
          // barras laterales «Øn (TIP.)»: una línea por cada nivel de puntos de armadura entre la superior y la inferior
          const lat = vv.T.map(t => t.s.replace(/\s+/g, '').match(/^Ø(\d{1,2})\(?TIP/i)).find(Boolean);
          const dots = (vv.DOT || []).filter(d => /ACERO|FIERR|ARMAD/i.test(d.capa)), ys = [...new Set(dots.map(d => Math.round(d.y / 20)))].sort((x, y) => x - y);
          if (lat && ys.length > 2) { const niv = ys.slice(1, -1).map(y => dots.filter(d => Math.round(d.y / 20) === y).length); vg.ar.im = niv.map(n => [n, +lat[1]]); }
          vg.arTxt = a.txt.concat(lat ? ['Ø' + lat[1] + ' (TIP.) en ' + (vg.ar.im.length) + ' niveles'] : []).join(', ');
        }
      }
      if (!tr.length) avisos.push({ g: 'alta', s: `${vg.marca}: no se ubicó su tramo en la planta.` });
      vigasT.push(vg);
    });
  });
  lineales.forEach(E => delete E._caja);

  // ---------- Barras señaladas con directriz («ARRIOSTRAMIENTOS Ø16 C/TENSOR», «COLG. Ø8») e insertos («INSERTO S1 (TIP.)») ----------
  // La directriz del texto llega a la barra; se cuentan esa barra y sus iguales en la vista (misma capa, mismo largo, misma inclinación o su simétrica).
  const barrasDir = [], insertos = [], usadosT = new Set();
  const finLD = (v, t) => { const th = t.h || 100, lx = t.x + 0.3 * t.s.length * th;
    return (v.LD || []).find(l => { const q = l.p[l.p.length - 1]; return Math.abs(q[1] - t.y) < 3 * th && Math.abs(q[0] - lx) < 0.6 * t.s.length * th + 3 * th; }); };
  const distSeg = (p, g) => { const dx = g.x2 - g.x1, dy = g.y2 - g.y1, L2 = dx * dx + dy * dy; let u = ((p[0] - g.x1) * dx + (p[1] - g.y1) * dy) / L2; u = Math.max(0, Math.min(1, u)); return Math.hypot(p[0] - g.x1 - u * dx, p[1] - g.y1 - u * dy); };
  V.forEach(v => {
    const tits = v.posTit.filter(q => /^(PLANTA|ELEVACI|CORTE|SECCI)/i.test(q.s)); if (!tits.length) return;
    const vistos = new Set();
    v.T.forEach(t => {
      const m = t.s.match(/^(ARRIOSTRAMIENTOS?|COLG(?:ADORES?)?\.?|TENSORE?S?|TIRANTES?|DIAGONALE?S?)\b[^Ø]*Ø\s*(\d{1,2})(.*)$/i); if (!m) return;
      const ld = finLD(v, t); if (!ld) return;
      const tip = ld.p[0], g0 = v.SA.filter(g => !/EJE/i.test(g.capa)).map(g => ({ g, d: distSeg(tip, g) })).filter(o => o.d < 80).sort((a, b) => a.d - b.d)[0]; if (!g0) return;
      const ref = g0.g, ang = q => Math.min(Math.abs(q.ang - ref.ang), Math.abs((180 - q.ang) - ref.ang));
      const grupo = v.SA.filter(g => g.capa === ref.capa && Math.abs(g.l - ref.l) <= 0.02 * ref.l && ang(g) < 2);
      // solo las barras de la misma vista (más cerca de su título que de otro)
      const ti = tits.slice().sort((a, b) => Math.hypot(a.x - t.x, a.y - t.y) - Math.hypot(b.x - t.x, b.y - t.y))[0];
      const mias = grupo.filter(g => { const xm = (g.x1 + g.x2) / 2, ym = (g.y1 + g.y2) / 2; return tits.every(q => q === ti || Math.hypot(xm - ti.x, ym - ti.y) <= Math.hypot(xm - q.x, ym - q.y)); });
      const nuevas = mias.filter(g => { const k = Math.round(g.x1) + '|' + Math.round(g.y1) + '|' + Math.round(g.x2); if (vistos.has(k)) return false; vistos.add(k); return true; });
      usadosT.add(t);
      if (!nuevas.length) return;
      const apil = /^ELEVACI/i.test(ti.s) ? v.posTit.filter(q => q !== ti && /^ELEVACI/i.test(q.s) && Math.abs(q.x - ti.x) < 500 && ti.y - q.y > 0 && ti.y - q.y < 800).length : 0;
      const nombre = /^ARRIOST/i.test(m[1]) ? 'Arriostramiento' : /^COLG/i.test(m[1]) ? 'Colgador' : m[1].replace(/\.$/, '');
      barrasDir.push({ nombre, d: +m[2], tensor: /TENSOR/i.test(m[3] || '') || /^TENSOR/i.test(m[1]), vista: ti.s, hoja: v.hoja, L: Math.round(ref.l) / 1000, n: nuevas.length * (1 + apil), texto: t.s });
    });
    // insertos y placas rotulados en planta: la directriz llega al bloque dibujado; se cuentan los bloques iguales de la vista
    if (!/^PLANTA/i.test(tits[0].s)) return;
    v.T.forEach(t => {
      const m = t.s.match(/^(INSERTO|PLACA(?:\s+BASE)?)\s+([A-Z]{0,3}[.~-]?\d{1,3}[A-Z]?)/i); if (!m) return;
      const ld = finLD(v, t); const tip = ld ? ld.p[0] : [t.x, t.y];
      const b0 = (v.INS || []).map(b => ({ b, d: Math.hypot(b.x - tip[0], b.y - tip[1]) })).filter(o => o.d < 500).sort((a, b) => a.d - b.d)[0];
      const k = (m[1] + ' ' + m[2]).toUpperCase(); usadosT.add(t);
      if (!b0 || insertos.some(q => q.marca === k)) return;
      const iguales = v.INS.filter(b => b.bloque === b0.b.bloque), blk = M.bloques[b0.b.bloque];
      const I = { marca: k, N: iguales.length, a: null, b: null, e: null, np: null, dAg: null, hoja: v.hoja, notas: [] };
      if (blk) { const ln = blk.ents.filter(e => e.t === 'LINE' && /ACERO|PLAC/i.test(e.capa)), ci = blk.ents.filter(e => e.t === 'CIRCLE');
        if (ln.length) { const xs = ln.flatMap(e => [e.x, e.x2]), ys = ln.flatMap(e => [e.y, e.y2]); I.a = Math.round(Math.max(...xs) - Math.min(...xs)); I.b = Math.round(Math.max(...ys) - Math.min(...ys)); }
        if (ci.length) { I.np = ci.length; I.dAg = Math.round(2 * ci[0].h40); } }
      // detalle del inserto: vista con su nombre; espesor de «PL.10» / «PL e=10»
      const dv = V.find(q => q.T.some(x => x.s.trim().toUpperCase() === k));
      if (dv) { const pl = dv.T.map(x => x.s.match(/^PL\s*\.?\s*(?:e\s*=\s*)?(\d{1,2})\s*(?:mm)?$/i)).find(Boolean); if (pl) I.e = +pl[1];
        const pe = dv.T.find(x => /PERNO\s+A\d|PERNO.*(HEX|Ø)/i.test(x.s)) || dv.T.find(x => /^PERNO/i.test(x.s)); if (pe) I.pernos = pe.s.replace(/\s*\|\s*/g, ' ');
        const lm = dv.T.map(x => x.s.match(/^(\d{2,4})\s*MIN/i)).find(Boolean); if (lm) I.lPerno = +lm[1]; }
      if (I.e == null) I.notas.push('espesor de la placa no indicado');
      insertos.push(I);
    });
  });
  // Columnas (prefabricadas o in situ): vista «COLUMNA Cx»; largo = cota vertical mayor (vale el texto escrito si la cota está acortada)
  const columnas = {};
  fund.forEach(F => { if (!F.columnas) return; const c = F.columnas; const k = c.marca;
    columnas[k] = columnas[k] || { marca: k, a: c.a / 1000, b: c.b / 1000, L: null, N: 0, de: [], notas: [] };
    columnas[k].N += c.n * F.N; columnas[k].de.push(`${F.marca} (${c.n} × ${F.N})`); });
  V.forEach(v => v.titulos.forEach(t => { const m = t.match(/^COLUMNA\s+(C[\w.]*)$/i); if (!m || !(v.esc > 0 && v.esc <= 50)) return; const k = m[1].toUpperCase();
    const C = columnas[k] = columnas[k] || { marca: k, a: null, b: null, L: null, N: 0, de: [], notas: [] };
    const vs = v.D.filter(d => d.ang === 90).map(d => ({ val: d.forzada != null ? d.forzada : d.med, f: d.forzada != null })).sort((a, b) => b.val - a.val);
    if (vs[0] && (C.L == null || vs[0].val / 1000 > C.L)) { C.L = vs[0].val / 1000; C.hoja = v.hoja; C.notas = C.notas.filter(n => !/^largo/.test(n)); if (vs[0].f) C.notas.push(`largo ${vs[0].val} mm tomado del texto de la cota (el dibujo está acortado)`); }
    if (/PREFABRIC/i.test(v.titulos.join(' '))) C.prefabricada = true; }));
  const cols = Object.values(columnas);
  cols.forEach(C => { if (C.L == null) avisos.push({ g: 'alta', s: `Columna ${C.marca}: no hay vista «COLUMNA ${C.marca}» con su largo.` });
    if (!C.N) avisos.push({ g: 'media', s: `Columna ${C.marca}: dibujada, pero ninguna zapata la nombra en su planta.` }); });
  // Perfiles de acero en elevaciones: cada texto de perfil se asocia a la línea paralela más cercana (su largo es el de la barra)
  // perfiles laminados (IPE 400, IPB~320, IN_550…) se nombran sin dimensiones; los demás llevan sus medidas (OC 200x200x5, C~250x75x5)
  const RX_PERFIL = /(?<![A-Z0-9])(?:(?:IPE|IPB|IPN|HEA|HEB|HEM|UPN|IN)\s?[~_]?\s?\d{2,4}(?:\s?[xX×]\s?\d+(?:[.,]\d+)?){0,4}|(?:TB|TUB|CA|CAJ\.?|OC|W|L|C|PL)\s?[~_]?\s?\d{1,4}(?:\s?[xX×]\s?\d+(?:[.,]\d+)?){1,4})\b/;
  const perfiles = [], seccionados = [], largos = [], usadas = new Map(), colVistas = new Map();
  // Vigas: si hay «PLANTA VIGAS» (o envigado), cada viga se lee una vez en esa planta; las elevaciones aportan solo columnas y diagonales
  const RX_PVIG = /^PLANTA\s+(?:DE\s+)?(?:VIGAS|ENVIGADO|ESTRUCTURA)/i;
  const RX_PTECHO = /^PLANTA\s+(?:DE\s+)?(?:TECHO|TECHUMBRE|CUBIERTA)/i;
  const hayPV = V.some(v => v.titulos.some(t => RX_PVIG.test(t))), hayPT = V.some(v => v.titulos.some(t => RX_PTECHO.test(t)));
  let horizEnPlanta = 0;
  // designación corta («PUNTAL OC~100»): se completa con la designación entera que el plano da al mismo elemento en otra vista («PUNTAL OC~100x100x3»)
  const todosT = V.flatMap(v => v.T).map(t => t.s);
  const completa = s0 => { const q = s0.match(/^(PUNTAL|COST(?:ANERA)?S?\.?|VIGA|DIAGONAL|TENSOR|CADENETA)[\s._]*(OC|CA|C|TB|TUB|L)[~_ ]?(\d{2,4})$/i); if (!q) return s0;
    const re = new RegExp('^' + q[1].replace('.', '\\.').slice(0, 5) + '.*?' + q[2] + '[~_ ]?' + q[3] + '\\s?[xX]', 'i');
    const f = todosT.find(x => re.test(x)); return f || s0; };
  const topCache = new Map();
  const techoDe = (v, ti) => { const k = v.id + '|' + ti.s + '|' + Math.round(ti.x); if (topCache.has(k)) return topCache.get(k);
    // solo las líneas de esta elevación: más cerca de su título que del de otra elevación de la misma fila
    const otros = v.posTit.filter(q => q !== ti && /^ELEVACI/i.test(q.s) && Math.abs(q.y - ti.y) < 3000);
    const mia = g => { const xm = (g.x1 + g.x2) / 2; return otros.every(q => Math.abs(xm - ti.x) < Math.abs(xm - q.x)); };
    const hs = v.SA.filter(g => (g.ang < 3 || g.ang > 177) && !/EJE|AXIS|COTA|DIM|TEXT|ACHUR|SIMB|REF|DEFPOINT|TERRENO/i.test(g.capa) && Math.max(g.x1, g.x2) > ti.x - 20000 && Math.min(g.x1, g.x2) < ti.x + 20000 && g.y1 > ti.y && g.y1 < ti.y + 15000 && mia(g));
    const y = hs.length ? Math.max(...hs.map(g => Math.max(g.y1, g.y2))) : Infinity; topCache.set(k, y); return y; };
  V.filter(v => v.titulos.some(t => /^ELEVACI[OÓ]N/i.test(t) || RX_PVIG.test(t) || RX_PTECHO.test(t))).forEach(v => {
    const tits = v.posTit.filter(t => /^ELEVACI[OÓ]N/i.test(t.s) || RX_PVIG.test(t.s) || RX_PTECHO.test(t.s));
    v.T.forEach(t0 => {
      const t = Object.assign({}, t0, { s: completa(t0.s.trim()) });
      const m = t.s.match(RX_PERFIL); if (!m || /^COLUMNA/i.test(t.s)) return;
      // vista a la que pertenece: el título más cercano que queda bajo el texto
      const ti = tits.filter(q => q.y < t.y).sort((a, b) => (t.y - a.y) + Math.abs(t.x - a.x) * 0.3 - ((t.y - b.y) + Math.abs(t.x - b.x) * 0.3))[0] || tits[0];
      if (!ti) return;
      const enPlanta = RX_PVIG.test(ti.s) || RX_PTECHO.test(ti.s);
      const ejes = enPlanta ? '' : (ti.s.match(/EJES?\s+(.+)$/i) || [])[1] || '';
      // una elevación que vale por otra (títulos apilados: «EJE 2 (MOSTRADO)» sobre «EJE 1 (OPUESTO)») cuenta las dos
      const apil = enPlanta ? 0 : tits.filter(q => q !== ti && Math.abs(q.x - ti.x) < 500 && ti.y - q.y > 0 && ti.y - q.y < 800).length;
      const nEjes = Math.max(1, ejes.split(/,|\by\b/).map(x => x.trim()).filter(Boolean).length) + apil;
      const th = ((t.rot % 180) + 180) % 180;
      const perfil = m[0].replace(/\s+/g, ' '), tip = /TIP/i.test(t.s);
      // rótulo con directriz (texto con varias líneas o con palabras): la barra está en la punta de la directriz, no junto al texto
      const desnudo = t.s.replace(/\(?TIP\.?\)?/i, '').replace(/^(PUNTAL|COST(?:ANERA)?S?\.?(?:\s+DE)?(?:\s+(?:TECHO|MURO))?|VIGA|DIAGONAL|CADENETA)[\s._]*/i, '').trim() === m[0].trim();
      // rótulo con directriz (LEADER que termina junto al texto): señala la sección de un elemento perpendicular a la elevación;
      // ese elemento se cubica en su propia elevación, aquí no
      const th0 = t.h || 100, lx = t.x + 0.3 * t.s.length * th0;
      const ld = (v.LD || []).find(l => { const q = l.p[l.p.length - 1]; return Math.abs(q[1] - t.y) < 3 * th0 && Math.abs(q[0] - lx) < 0.6 * t.s.length * th0 + 3 * th0; });
      if (ld) { seccionados.push({ vista: ti.s, perfil, hoja: v.hoja }); return; }
      if (!desnudo) { perfiles.push({ vista: ti.s, perfil, texto: t.s, L: null, n: nEjes, tip, hoja: v.hoja, nota: 'rótulo con directriz: largo no medido' }); return; }
      const cand = v.SA.filter(g => !/EJE|AXIS|COTA|DIM|TEXT|ACHUR|SIMB|REF|DEFPOINT/i.test(g.capa)).map(g => {
        let da = Math.abs(g.ang - th); da = Math.min(da, 180 - da); if (da > 3) return null;
        const ux = (g.x2 - g.x1) / g.l, uy = (g.y2 - g.y1) / g.l, px = t.x - g.x1, py = t.y - g.y1;
        const u = px * ux + py * uy, d = Math.abs(px * uy - py * ux);
        if (u < -0.1 * g.l || u > 1.1 * g.l || d > 8 * (t.h || 100)) return null;
        return { g, d };
      }).filter(Boolean).sort((a, b) => a.d - b.d);
      // sin barra paralela junto al texto: es el rótulo de la sección de un elemento perpendicular (p. ej. IPE vertical sobre un eje)
      if (!cand.length) { seccionados.push({ vista: ti.s, perfil, hoja: v.hoja }); return; }
      // entre las líneas paralelas más cercanas (alas del perfil) se toma la más larga
      const dep = +((m[0].match(/\d{2,4}/) || [0])[0]), d0 = cand[0].d, grupo = cand.filter(c => c.d <= d0 + Math.min(3 * (t.h || 100), dep > 0 ? dep + 30 : Infinity));   // solo las líneas del mismo perfil (separadas a lo más su altura)
      const best = grupo.sort((a, b) => b.g.l - a.g.l)[0].g, L = best.l;
      // una viga continua se dibuja con una sola línea y se rotula en cada vano: la línea se cuenta una vez por perfil
      const kU = v.id + '|' + perfil.replace(/[~_\s]/g, '') + '|' + Math.round(best.x1) + '|' + Math.round(best.y1) + '|' + Math.round(best.l);
      if (usadas.has(kU) && !tip) { usadas.get(kU).rotulos++; return; }
      if (hayPV && !enPlanta && (best.ang < 3 || best.ang > 177)) { horizEnPlanta++; return; }
      // con planta de techo: lo horizontal a nivel de techo en la elevación ya está en esa planta (costaneras de muro y cadenetas sí se cuentan)
      if (hayPT && !hayPV && !enPlanta && (best.ang < 3 || best.ang > 177) && Math.max(best.y1, best.y2) >= techoDe(v, ti) - 150) { horizEnPlanta++; return; }
      // columna (barra vertical): aparece en las dos elevaciones que se cruzan en ella; se identifica por sus dos ejes y se cuenta una vez
      let ejesCol = null;
      if (Math.abs(best.ang - 90) < 3 && ejes && nEjes === 1) {
        const xc = (best.x1 + best.x2) / 2, yb = Math.min(best.y1, best.y2);
        const bub = v.B.filter(b => /^vert|eje/i.test(b.bloque) && b.y < yb && b.y > ti.y - 1500).map(b => ({ k: String(Object.values(b.at)[0] || '').trim(), d: Math.abs(b.x - xc) }))
          .filter(b => /^[A-Z]{1,2}$|^\d{1,2}[A-Z]?$/.test(b.k) && b.d < 1500).sort((a, b) => a.d - b.d)[0];
        if (bub) { ejesCol = [ejes.trim().toUpperCase(), bub.k.toUpperCase()].sort().join('/');
          const kc = perfil.replace(/[~_\s]/g, '') + '|' + ejesCol;
          if (colVistas.has(kc)) { colVistas.get(kc).rotulos++; return; } }
      }
      let rep = 1, nota = '';
      if (tip) {
        // típico: barras iguales y paralelas en la misma vista (misma capa y largo ± 1 %), cada una dibujada con varias líneas
        const iguales = v.SA.filter(g => g.capa === best.capa && Math.abs(g.l - L) <= 0.01 * L && Math.min(Math.abs(g.ang - best.ang), 180 - Math.abs(g.ang - best.ang)) < 1 && Math.hypot(g.x1 - best.x1, g.y1 - best.y1) < 30 * L);
        const porBarra = Math.max(1, grupo.filter(c => Math.abs(c.g.l - L) <= 0.01 * L).length);
        rep = Math.max(1, Math.round(iguales.length / porBarra)); nota = `típico: ${rep} barras iguales contadas en la vista (revisar)`;
      }
      if (L > 30000 && enPlanta) { largos.push({ vista: ti.s, perfil, L: Math.round(L) / 1000 }); return; }   // en planta, una línea de más de 30 m es una referencia o una línea corrida: no se toma como largo
      if (L > 30000) { perfiles.push({ vista: ti.s, perfil, texto: t.s, L: Math.round(L) / 1000, n: nEjes * rep, tip, hoja: v.hoja, nota: 'la línea junto al texto mide más de 30 m: puede ser una línea de referencia', revisar: true }); return; }
      const pf = { vista: ti.s, perfil, texto: t.s, L: Math.round(L) / 1000, n: nEjes * rep, tip, hoja: v.hoja, nota, revisar: tip, rotulos: 1 };
      if (ejesCol) { pf.ejes = ejesCol; colVistas.set(perfil.replace(/[~_\s]/g, '') + '|' + ejesCol, pf); }
      usadas.set(kU, pf); perfiles.push(pf);
    });
  });
  // perfiles acotados con su largo («OC~100x100x5 L=±<>»): piezas de un marco tipo, repetidas tantas veces como el marco aparece en las plantas
  V.forEach(v => v.D.forEach(d => { const tx = (d.txt || '').replace('<>', String(Math.round(d.med))); const m = tx.match(RX_PERFIL); if (!m || !/L\s*=/.test(tx)) return;
    const mk = (v.T.map(t => t.s.match(/^MARCO\s+([\w.~-]+)/i)).find(Boolean) || [])[1];
    const pt = v.posTit.filter(q => /^(CORTE|ELEVACI|SECCI|DETALLE|PLANTA|VISTA)/i.test(q.s)), ti = (pt.length ? pt : v.posTit).slice().sort((a, b) => Math.hypot(a.x - d.x, a.y - d.y) - Math.hypot(b.x - d.x, b.y - d.y))[0];
    let n = 1, nota = 'largo escrito en la cota';
    if (mk) { const c = V.filter(p => p.titulos.some(t => /^PLANTA/i.test(t))).flatMap(p => p.T).filter(t => t.s.trim().toUpperCase() === ('MARCO ' + mk).toUpperCase()).length;
      if (c) { n = c; nota += `; pieza del marco ${mk.toUpperCase()}, que aparece ${c} veces en planta`; } }
    perfiles.push({ vista: ti ? ti.s : v.titulos[0], perfil: m[0], texto: tx, L: Math.round(d.med) / 1000, n, hoja: v.hoja, nota, rotulos: 1 });
  }));
  if (hayPV) lecturas.push(`Vigas leídas en la planta de vigas (cada viga una vez); de las elevaciones se toman solo columnas y diagonales${horizEnPlanta ? ` (${horizEnPlanta} rótulos de vigas en elevación no se suman de nuevo)` : ''}.`);
  if (largos.length) avisos.push({ g: 'media', s: `${largos.length} rótulos de perfil en planta junto a líneas de más de 30 m (${[...new Set(largos.map(q => q.perfil))].join(', ')}): no se cubicaron; revisar en el plano.` });
  if (seccionados.length) lecturas.push(`${seccionados.length} rótulos de perfiles en sección (con directriz o sin barra paralela) no se suman: ese elemento se cubica en la vista donde se ve a lo largo.`);
  // Revisión del set: cortes llamados y dibujados, cotas con texto escrito a mano
  const revision = [];
  const llam = new Set(), dib = new Set();
  V.forEach(v => { v.llamados.forEach(l => llam.add(l)); v.secciones.forEach(l => dib.add(l)); v.B.filter(x => /detalle|vista/i.test(x.bloque) && !/ref/i.test(x.bloque)).forEach(x => dib.add(String(Object.values(x.at)[0] || '').trim())); });
  const sinDibujo = [...llam].filter(l => !dib.has(l)).sort(), sinLlamado = [...dib].filter(l => !llam.has(l)).sort();
  if (sinDibujo.length) revision.push({ g: 'media', s: `Cortes llamados en las vistas sin su dibujo: ${sinDibujo.join(', ')}.` });
  if (sinLlamado.length) revision.push({ g: 'baja', s: `Cortes dibujados que no se llaman desde ninguna vista: ${sinLlamado.join(', ')}.` });
  const dupSec = {}; V.forEach(v => v.secciones.forEach(l => { (dupSec[l] = dupSec[l] || new Set()).add(v.hoja); }));
  const forz = W.D.filter(d => d.forzada != null && Math.abs(d.forzada - d.med) > 1);
  if (forz.length) revision.push({ g: 'baja', s: `${forz.length} cotas tienen el valor escrito a mano y distinto de la medida dibujada (dibujos acortados o cotas por corregir).` });
  const sinEsc = V.filter(v => v.titulos.length && !(v.esc > 0));
  if (sinEsc.length) revision.push({ g: 'baja', s: `${sinEsc.length} vistas sin escala legible.` });
  const cods = M.hojas.map(h => h.cajetin && h.cajetin.map(x => (x.match(/[A-Z]{2,4}-\d{5,6}-[A-Z0-9]{1,3}-\d{3}-[A-Z]{2}-\d{3}/) || [])[0]).find(Boolean)).filter(Boolean);
  const dupC = cods.filter((c, i) => cods.indexOf(c) !== i);
  if (dupC.length) revision.push({ g: 'alta', s: `Código de lámina repetido: ${[...new Set(dupC)].join(', ')}.` });
  // Placas base y pernos de anclaje: marcas «PB.0x» en las plantas y detalle titulado «PLACA BASE PB.0x…»
  const placas = [];
  const pulg = s => { const m = String(s).replace(/\s+/g, ' ').match(/Ø\s?(\d+)(?:[.\s]+(\d+)\/(\d+))?\s?"/) || String(s).match(/Ø\s?(\d+)\/(\d+)\s?"/);
    if (!m) { const mm = String(s).match(/Ø\s?(\d{1,2})\s?mm/i); return mm ? +mm[1] : null; }
    if (m.length === 3) return +(m[1] / m[2] * 25.4).toFixed(2);
    return +((+m[1] + (m[2] ? m[2] / m[3] : 0)) * 25.4).toFixed(2); };
  const titPB = W.T.filter(t => /^PLACA\s+BASE\s+PB\.?\s?\d+/i.test(t.s));
  if (titPB.length) {
    const cntPB = {}; V.filter(v => v.titulos.some(t => /^PLANTA/i.test(t))).forEach(v => v.T.forEach(t => { const m = t.s.trim().match(/^PB\.?\s?0*(\d+)$/i); if (m && !RX_EXIST.test(t.capa)) cntPB[+m[1]] = (cntPB[+m[1]] || 0) + 1; }));
    const titDet = W.T.filter(t => /^(PLACA\s+BASE|DET(ALLE)?\.?\s+PERNO|DETALLE|CORTE|SECCI|ELEVACI|VISTA)\b/i.test(t.s) && t.s.length < 70);
    const zona = (t) => {
      const cx = q => q.x + 0.4 * q.s.length * (q.h || 50);
      const mio = o => { const bajo = titDet.filter(q => q.y < o.y + 100 && Math.abs(q.y - o.y) < 40 * (t.h || 50) && Math.abs(cx(q) - o.x) < 60 * (t.h || 50)); if (!bajo.length) return false;
        const yf = Math.max(...bajo.map(q => q.y)), fila = bajo.filter(q => q.y > yf - 8 * (t.h || 50)); return fila.sort((a, b) => Math.abs(o.x - cx(a)) - Math.abs(o.x - cx(b)))[0] === t; };
      return { T: W.T.filter(mio), D: W.D.filter(d => mio(d) && d.forzada == null) };
    };
    const tPerno = titDet.find(t => /PERNO/i.test(t.s)); let largoPerno = null;
    if (tPerno) { const z = zona(tPerno); const vs = z.D.filter(d => d.ang === 90 && d.med < 3000).map(d => d.med); if (vs.length) largoPerno = Math.round(Math.max(...vs)); }
    const vistosPB = new Set();
    titPB.forEach(t => {
      const k = +t.s.match(/PB\.?\s?0*(\d+)/i)[1]; if (vistosPB.has(k)) return; vistosPB.add(k);
      const z = zona(t), notas = [];
      const hz = z.D.filter(d => d.ang === 0 && d.med < 2000).map(d => d.med), vt = z.D.filter(d => d.ang === 90 && d.med < 2000).map(d => d.med);
      const a = hz.length ? Math.round(Math.max(...hz)) : null, b = vt.length ? Math.round(Math.max(...vt)) : null;
      const pl = z.T.map(x => x.s.match(/^PL\s?[=.]?\s?(\d{1,3})$/i)).find(Boolean);
      const pern = z.T.map(x => ({ x, m: x.s.match(/\(([\d+\s]+)\)\s*AGUJ/i) })).filter(o => o.m).map(o => ({ n: o.m[1].split('+').reduce((s, v) => s + (+v || 0), 0), d: pulg(o.x.s.split('|').pop()), txt: o.x.s }));
      const np = pern.length ? Math.max(...pern.map(o => o.n)) : null, dp = pern.length ? pern[0].d : null;
      const col = (t.s.match(/COL\.?\s*([A-Z]+[~\s]?\d+)/i) || [])[1];
      placas.push({ marca: 'PB.' + String(k).padStart(2, '0'), N: cntPB[k] || 0, a, b, e: pl ? +pl[1] : null, np, dp, lp: largoPerno, col: col ? col.replace('~', ' ') : '', txtPernos: pern[0] ? pern[0].txt : '', notas });
    });
    // espesor faltante: el de las demás placas de la misma columna
    placas.forEach(P => { if (P.e == null) { const o = placas.find(q => q.e != null && q.col === P.col); if (o) { P.e = o.e; P.notas.push(`espesor tomado de ${o.marca} (misma columna ${P.col}); confirmar`); P.revisar = true; } else { P.notas.push('sin espesor en el detalle'); P.revisar = true; } } });
    placas.forEach(P => { if (!P.N) P.notas.push('sin marcas en las plantas'); if (P.lp == null) P.notas.push('sin detalle del perno: largo no leído'); });
    Object.keys(cntPB).filter(k => !vistosPB.has(+k)).forEach(k => avisos.push({ g: 'media', s: `PB.${String(k).padStart(2, '0')} aparece ${cntPB[k]} veces en planta, pero no hay detalle «PLACA BASE PB.${String(k).padStart(2, '0')}».` }));
  }
  // nivel de terreno natural y napa, si el plano los indica
  const ntnV = [];
  W.B.forEach(b => { const v = Object.values(b.at).map(x => limpiarTexto(x).trim()); if (!v.some(x => /N\.?\s?T\.?\s?N|TERRENO NATURAL/i.test(x))) return;
    const n = v.map(x => x.replace(/%%P|±/i, '').match(/^([+-]?\d+[.,]\d{1,3})$/)).find(Boolean); if (n) ntnV.push(parseFloat(n[1].replace(',', '.'))); });
  W.T.forEach(t => { const m = t.s.match(/N\.?\s?T\.?\s?N\.?\s*[=:]?\s*(?:%%P|±)?([+-]?\d+[.,]\d{1,3})/i); if (m) ntnV.push(parseFloat(m[1].replace(',', '.'))); });
  const ntn = ntnV.length ? Math.max(...ntnV) : null;
  if (ntnV.length && new Set(ntnV).size > 1) avisos.push({ g: 'media', s: `El plano indica NTN distintos (${[...new Set(ntnV)].join(' / ')}); se usa el más alto para la excavación.` });
  const napa = W.T.some(t => /\bNAPA\b/i.test(t.s));
  // Qué es cada vista y qué se leyó de ella (para que ING vea de dónde sale cada cantidad y qué quedó sin leer)
  const f1 = x => (Math.round(x * 10) / 10).toLocaleString('es-CL');
  const clase = t => /^PLANTA/i.test(t) ? 'Planta' : /^ELEVACI/i.test(t) ? 'Elevación' : /^CORTE/i.test(t) ? 'Corte' : /^SECCI/i.test(t) ? 'Sección' : /^DET/i.test(t) ? 'Detalle'
    : /^(VIGA|COLUMNA|MURO|FUNDACI|LOSA|PEDESTAL)/i.test(t) ? 'Elemento' : 'Otra';
  const vistasCls = [], vistoT = new Set();
  V.forEach(v => (v.posTit.length ? v.posTit.map(q => q.s) : v.titulos).forEach(t => {
    if (/e\s*=\s*[\dO]/i.test(t) && !/^(PLANTA|CORTE|ELEVACI|SECCI|DETALLE|VIGA|COLUMNA|MURO|FUNDACI)/i.test(t.replace(/^LOSA\b.*/i, ''))) return;   // rótulo de losa, no título de vista
    const k = v.hoja + '|' + t + '|' + v.esc; if (vistoT.has(k)) return; vistoT.add(k);
    const pf = perfiles.filter(q => q.vista === t && q.hoja === v.hoja), lei = [];
    if (/^PLANTA\s+(DE\s+)?FUNDACI/i.test(t)) lei.push(`${Object.keys(conteo).length} tipos de fundación, ${Object.values(conteo).reduce((a, b) => a + b, 0)} marcas contadas`);
    fund.filter(F => (F.cortes || []).includes(t) || ('FUNDACIÓN ' + F.marca) === t.toUpperCase()).forEach(F => lei.push(`${F.marca}: ${F.L && F.B ? f1(F.L) + ' × ' + f1(F.B) + ' m, ' : ''}H ${F.H != null ? (+F.H).toFixed(2) + ' m' : 'sin leer'}` +
      F.ped.map(q => `; ${q.tipo.toLowerCase()} ${q.l} × ${q.b} × ${(+q.h).toFixed(2)}${q.arTxt ? ' (' + q.arTxt + ')' : ''}`).join('')));
    lineales.filter(E => t.toUpperCase().includes(E.marca)).forEach(E => lei.push(`${E.marca}: sección ${E.W ? f1(E.W * 1000) + ' × ' + f1(E.h1 * 1000) + ' mm' : 'sin leer'}${E.arTxt ? ' (' + E.arTxt + ')' : ''}`));
    // elementos reconocidos por su texto: se informan en la vista que muestra su marca
    const enV = re => v.T.some(x => re.test(x.s));
    lineales.filter(E => E.porTexto && E.W).forEach(E => { if (enV(new RegExp('^' + E.marca.replace('.', '\\.') + '$', 'i')))
      lei.push(`${E.marca}: zapata corrida ${f1(E.W * 1000)} × ${f1(E.h1 * 1000)} mm + muro ${f1(E.e * 1000)} × ${f1(E.h2 * 1000)} mm, ${f1(E.L || 0)} m`); });
    if (/^PLANTA/i.test(t)) losas.forEach(Lz => { if (Lz.hoja === v.hoja && enV(/^LOSA\b.*e\s*=/i)) lei.push(`${Lz.marca}: ${Lz.L} × ${Lz.B} m${Lz.arTxt ? ', ' + Lz.arTxt : ''}`); });
    vigasT.forEach(vg => { const k = vg.marca.replace(/^VIGA\s+/, '').replace(/\s+/g, '').toUpperCase();
      if (t.replace(/[\s_~-]/g, '').toUpperCase().includes(k) && vg.arTxt) lei.push(`${vg.marca}: ${vg.arTxt}`);
      else if (/^PLANTA/i.test(t) && enV(/^VIGA/i)) lei.push(`${vg.marca}: ${vg.tramos.length} tramos de ${vg.tramos.map(x => f1(x / 1000)).join(' / ')} m`); });
    if (/ARMAD/i.test(t)) { const nn = v.T.filter(x => /Ø/.test(x.s)).length; if (nn) lei.push(`${nn} notas de armadura asignadas a sus elementos`); }
    cols.filter(C => new RegExp('^COLUMNA\\s+' + C.marca + '$', 'i').test(t)).forEach(C => lei.push(`columna ${C.marca}: largo ${C.L != null ? C.L + ' m' : 'sin leer'}`));
    if (pf.length) { const g = {}; pf.forEach(q => { const kk = q.perfil.replace(/[~_]/g, ' '); g[kk] = (g[kk] || 0) + (q.L || 0) * q.n; });
      lei.push(Object.entries(g).map(([a, b]) => `${a} ${f1(b)} m`).join(' · ')); }
    const sec = seccionados.filter(q => q.vista === t && q.hoja === v.hoja).length;
    if (sec) lei.push(`${sec} rótulos de sección no sumados`);
    if (!lei.length && /OPUEST/i.test(t)) lei.push('dibujo compartido con la elevación de arriba: sus elementos se cuentan dos veces allí');
    const tp = clase(t);
    vistasCls.push({ hoja: v.hoja, esc: v.esc, titulo: t, tipo: tp, leido: lei.join(' | '),
      estado: lei.length ? 'leída' : tp === 'Detalle' || /EMPALME|STUD|ENCUENTRO/i.test(t) ? 'detalle (no se cubica)' : 'sin lectura' });
  }));
  // ---------- Lo que NO se cubicó, con su nombre (apartado final del informe) ----------
  const noCubicado = [], vistoNC = new Set();
  const nc = (nombre, motivo) => { const k = nombre + '|' + motivo; if (vistoNC.has(k)) return; vistoNC.add(k); noCubicado.push({ nombre, motivo }); };
  vistasCls.filter(q => q.estado !== 'leída').forEach(q => nc(q.titulo, q.estado === 'sin lectura' ? 'vista sin lectura automática: sus elementos no se cubicaron' : 'detalle: sus piezas (placas, pernos, soldaduras, conexiones) no se cubican'));
  avisos.filter(a => a.g === 'alta').forEach(a => nc(a.s.split(':')[0], a.s.slice(a.s.indexOf(':') + 1).trim() || a.s));
  if (ntn == null) lineales.filter(E => E.W && E.tramos && E.tramos.length).forEach(E => nc(`Profundidad de excavación de ${E.marca}`, `supuesto: el plano no indica NTN; se excava hasta H + 0,05 m de la corrida (${E.h1 != null ? (E.h1 + 0.05).toFixed(2) : '?'} m). Si el muro va enterrado, la excavación es mayor`));
  largos.forEach(q => nc(q.perfil + ' (' + q.vista + ')', 'línea de más de 30 m: no se tomó su largo'));
  barrasDir.filter(b => b.tensor).forEach(b => nc(`Tensores de ${b.nombre.toLowerCase()} Ø${b.d} (${b.n} u, ${b.vista})`, 'contados; el presupuesto no tiene partida de tensores'));
  (insertos || []).filter(I => I.pernos).forEach(I => nc(`Pernos de ${I.marca}: ${I.pernos}`, `${(I.np || 0) * I.N} u (${I.np || '?'} por inserto × ${I.N})${I.lPerno ? ', largo ' + I.lPerno + ' mm mín.' : ''}; el plano no indica el Ø del perno (solo perforación Ø${I.dAg || '?'}): contados, no pesados`));
  const RX_USADO = /^(ESC\.?|ESCALA|N\.?\s?P\.?|N\.?S\.?F|EL[.:]|VAR\.?|TIP\.?|\(TIP\.?\)|VER\b|NOTA|DET\.?|DETALLE|S\/E|PLANTA|CORTE|ELEVACI|SECCI|VISTA|MARCO|PUNTAL|COST|COLG|ARRIOST|INSERTO|LOSA|VIGA|MURO|COLUMNA|PEDESTAL|FUNDACI|EMPLANTILLADO|HORMIG|[A-Z]{1,2}\d?|\d+[A-Z]?|C\.?C\.?\s?\d+|[FPMCV]\.?\d+[A-Z]?|SIM\.?|TIP\.?)(?![A-Z0-9])/i;
  V.forEach(v => { if (!v.titulos.some(t => /^(PLANTA|CORTE|ELEVACI|SECCI)/i.test(t))) return;
    v.T.forEach(t => { const x = t.s.trim().replace(/^(\\[A-Za-z][^;]*;)+/, '').replace(/[_~]/g, ' ').replace(/^\((TIP|TIPICO)\.?\)$/i, 'TIP'); if (usadosT.has(t) || x.length < 4 || RX_USADO.test(x) || RX_TIT.test(x) || /^[\d.,\s±+\-x×°%]+$/.test(x) || RX_PERFIL.test(x) || /Ø/.test(x)) return;
      nc(x.replace(/\s*\|\s*/g, ' '), RX_EXIST.test(t.capa) || /EXIST/i.test(x) ? 'existente: no se cubica' : /DEMOL|DESMANT|RETIRAR/i.test(x) ? 'demolición o desarme: sin regla de cubicación' : /\d{2,3}\s?[xX×]\s?\d{2,3}/.test(x) ? 'perfil rotulado sin barra asociada: no cubicado' : 'rótulo sin elemento cubicable (equipo, referencia u obra sin regla de cubicación)'); }); });
  return { ntn, napa, placas, fundaciones: fund, lineales, losas, vigasT, barrasDir, insertos, noCubicado, columnas: cols, perfiles, barras, revision, avisos, lecturas, conteo, vistasCls, vistas: V.map(v => ({ id: v.id, hoja: v.hoja, esc: v.esc, titulos: v.titulos, secciones: v.secciones })) };
}

root.LectorDXF = { leer, cubicar, limpiarMText, limpiarTexto };
root.LectorDXF._preparar = preparar;
root.LectorDXF._tramosBanda = tramosBanda; root.LectorDXF._rectsDeLineas = rectsDeLineas; root.LectorDXF.version = '20261223-46';
if (typeof module !== 'undefined') module.exports = root.LectorDXF;
})(typeof window !== 'undefined' ? window : globalThis);
