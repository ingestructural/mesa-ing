/* Descarga y guardado de los modelos. Quedan en IndexedDB (no en Cache Storage, que la Mesa limpia al actualizarse). */
import {pipeline, env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const abrir = () => new Promise((ok, ko) => { const r = indexedDB.open('reuniones-modelos', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const db = abrir(), clave = k => typeof k === 'string' ? k : k.url;
const op = async (modo, f) => { const d = await db; return new Promise((ok, ko) => { const r = f(d.transaction('m', modo).objectStore('m')); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); };
const GRANDE = /\/resolve\/.*\.onnx(_data(_\d+)?)?$/;
env.useBrowserCache = false; env.allowLocalModels = false; env.useCustomCache = true;
env.customCache = {
  async match(k) { try { const v = await op('readonly', s => s.get(clave(k))); return v ? new Response(v.blob, {headers: v.h}) : undefined; } catch (_) { return undefined; } },
  async put(k, res) { if (GRANDE.test(clave(k))) return;   // los grandes ya quedaron guardados por partes
    const blob = await res.blob(), h = {'content-type': res.headers.get('content-type') || 'application/octet-stream', 'content-length': String(blob.size)}; await op('readwrite', s => s.put({blob, h}, clave(k))).catch(() => {}); }
};
/* descarga de los archivos grandes por partes de 16 MB: reintenta cada parte y, si se corta, sigue desde la última guardada */
const PARTE = 16 * 1024 * 1024, total = {}, hecho = {}, esperar = ms => new Promise(ok => setTimeout(ok, ms));
const avance = () => { const s = o => Object.values(o).reduce((x, y) => x + y, 0); postMessage({tipo: 'bajada', a: s(hecho), b: s(total)}); };
async function insistir(f) { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i >= 7) throw new Error('se cortó la conexión durante la descarga del modelo'); postMessage({tipo: 'corte'}); await esperar(Math.min(20000, 1000 * 2 ** i)); } }
env.fetch = async (u, o = {}) => {
  const url = String(u && u.url || u), h = new Headers(o.headers || {});
  if (!GRANDE.test(url) || (o.method || 'GET') !== 'GET' || h.has('Range')) return insistir(() => fetch(u, o));
  let n = await op('readonly', s => s.get(url + '#n')).catch(() => 0);
  if (!n) { n = await insistir(async () => { const r = await fetch(url, {method: 'HEAD'}); if (!r.ok) throw new Error(r.status); return +r.headers.get('content-length'); });
    if (!n) return fetch(u, o); await op('readwrite', s => s.put(n, url + '#n')).catch(() => {}); }
  total[url] = n; hecho[url] = 0; const partes = [];
  for (let i = 0, a = 0; a < n; i++, a += PARTE) { const k = `${url}#${i}`, b = Math.min(n, a + PARTE) - 1; let p = await op('readonly', s => s.get(k)).catch(() => null);
    if (!p || p.size !== b - a + 1) { p = await insistir(async () => { const r = await fetch(url, {headers: {Range: `bytes=${a}-${b}`}, cache: 'no-store'}); if (r.status !== 206) throw new Error(r.status); const x = await r.blob(); if (x.size !== b - a + 1) throw new Error('incompleta'); return x; }); await op('readwrite', s => s.put(p, k)).catch(() => {}); }
    partes.push(p); hecho[url] += p.size; avance(); }
  return new Response(new Blob(partes), {headers: {'content-type': 'application/octet-stream', 'content-length': String(n)}});
};
export {pipeline};
