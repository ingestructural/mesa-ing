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
        if (e.t === 'LWPOLYLINE') e.p.push([+v, 0]); else e.x = +v; break;
      case 20:
        if (e.t === 'LWPOLYLINE') { if (e.p.length) e.p[e.p.length - 1][1] = +v; } else e.y = +v; break;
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
  const T = [], D = [], P = [], B = [];
  M.ms.forEach(e => {
    switch (e.t) {
      case 'TEXT': T.push({ s: limpiarTexto(e.txt).trim(), x: e.x, y: e.y, h: e.h40 || 0, capa: e.capa }); break;
      case 'MTEXT': T.push({ s: limpiarMText(e.txt), x: e.x, y: e.y, h: e.h40 || 0, capa: e.capa }); break;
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
      case 'LWPOLYLINE': case 'POLYLINE': {
        const p = e.p; if (p.length < 3) break;
        const cerr = (e.f70 & 1) || (Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 1);
        if (!cerr) break;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        p.forEach(q => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
        P.push({ p, x0, y0, x1, y1, w: x1 - x0, hh: y1 - y0, capa: e.capa, ex: RX_EXIST.test(e.capa) });
        break;
      }
      case 'INSERT': if (e.at && Object.keys(e.at).length) B.push({ bloque: e.bloque, at: e.at, x: e.x, y: e.y, capa: e.capa }); break;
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
    // títulos: atributos de bloques de título y textos que parten como título
    const tit = [];
    v.B.forEach(b => Object.values(b.at).forEach(s => { s = limpiarTexto(s).trim(); if (RX_TIT.test(s)) tit.push(s); }));
    if (!tit.length) v.T.forEach(t => { if (RX_TIT.test(t.s) && t.s.length < 60) tit.push(t.s); });
    v.titulos = tit;
    // letra de sección/corte dibujada en la vista (bloque de título de sección)
    v.secciones = v.B.filter(b => /secci|corte/i.test(b.bloque)).map(b => String(Object.values(b.at)[0] || '').trim()).filter(Boolean);
    // llamados de corte (bloques con una letra o número corto) que NO son títulos de sección
    v.llamados = v.B.filter(b => !/secci|corte|titulo|nivel/i.test(b.bloque)).flatMap(b => Object.values(b.at)).map(s => String(s).trim()).filter(s => /^[A-Z]{1,2}\d?$|^\d{1,2}$/.test(s));
  });
  return { M, T, D, P, B, V, dup };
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
    if (!F.N) avisos.push({ g: 'alta', s: `${marca}: no aparece en la planta de fundaciones (N° = 0).` });
    if (!(F.L > 0 && F.B > 0)) avisos.push({ g: 'alta', s: `${marca}: no se pudieron leer L y B en la planta del tipo.` });
    if (F.H == null) avisos.push({ g: 'alta', s: `${marca}: no se pudo leer la altura H en sus cortes (${F.cortes.join(', ') || 'sin cortes'}).` });
    if (v.D.some(d => d.forzada != null)) F.notas.push('la planta del tipo tiene cotas con texto escrito a mano (no se usaron)');
    fund.push(F);
  });
  Object.keys(conteo).filter(k => !vistosTipo.has(k)).forEach(k => avisos.push({ g: 'alta', s: `${k} aparece ${conteo[k]} veces en la planta, pero no hay vista «FUNDACIÓN ${k}» con su detalle.` }));
  // Armaduras de fundaciones (mallas): «Ø16@200; 4900» con «Lt=5800» cercano; «DM» = doble malla
  const barras = [];
  fund.forEach(F => {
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
  return { fundaciones: fund, barras, avisos, lecturas, conteo, vistas: V.map(v => ({ id: v.id, hoja: v.hoja, esc: v.esc, titulos: v.titulos, secciones: v.secciones })) };
}

root.LectorDXF = { leer, cubicar, limpiarMText, limpiarTexto };
if (typeof module !== 'undefined') module.exports = root.LectorDXF;
})(typeof window !== 'undefined' ? window : globalThis);
