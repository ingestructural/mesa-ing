/* Descarga y guardado de los modelos, en el sistema de archivos privado del navegador (OPFS).
   Los archivos grandes van en partes de 16 MB: cada una se reintenta y, si se corta, se sigue desde la última guardada.
   Se entregan por flujo, sin pasar por Blob: en algunos equipos Chrome no logra volver a leerlos («Failed to fetch»). */
import {pipeline, env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
try { indexedDB.deleteDatabase('reuniones-modelos'); } catch (_) {}   // almacén de versiones anteriores
const PARTE = 16 * 1024 * 1024, GRANDE = /\/resolve\/.*\.onnx(_data(_\d+)?)?$/, total = {}, hecho = {}, esperar = ms => new Promise(ok => setTimeout(ok, ms));
const dir = (async () => (await navigator.storage.getDirectory()).getDirectoryHandle('modelos', {create: true}))(); dir.catch(() => {});
const nombre = u => { let a = 5381, b = 52711; for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 33 ^ c) >>> 0; } return a.toString(36) + b.toString(36); };
const leer = async n => { try { return new Uint8Array(await (await (await (await dir).getFileHandle(n)).getFile()).arrayBuffer()); } catch (_) { return null; } };
let sinGuardar = false;
async function guardar(n, datos) { try { const h = await (await (await dir).getFileHandle(n, {create: true})).createSyncAccessHandle(); try { h.truncate(0); h.write(datos, {at: 0}); h.flush(); } finally { h.close(); } } catch (e) { if (!sinGuardar) { sinGuardar = true; postMessage({tipo: 'nota', txt: 'guardar: ' + e.message}); } } }
const clave = k => typeof k === 'string' ? k : k.url, txt = new TextEncoder(), detxt = new TextDecoder();
env.useBrowserCache = false; env.allowLocalModels = false; env.useCustomCache = true;
env.customCache = {
  async match(k) { const u = clave(k); if (GRANDE.test(u)) return undefined; const d = await leer(nombre(u)); if (!d || d.length < 5) return undefined; const n = new DataView(d.buffer).getUint32(0); if (d.length !== n + 4) return undefined;
    return new Response(d.slice(4), {headers: {'content-type': /\.wasm$/.test(u) ? 'application/wasm' : /\.m?js$/.test(u) ? 'text/javascript' : 'application/json', 'content-length': String(n)}}); },
  async put(k, res) { const u = clave(k); if (GRANDE.test(u)) return; const b = new Uint8Array(await res.arrayBuffer()), d = new Uint8Array(b.length + 4); new DataView(d.buffer).setUint32(0, b.length); d.set(b, 4); await guardar(nombre(u), d); }
};
const avance = () => { const s = o => Object.values(o).reduce((x, y) => x + y, 0); postMessage({tipo: 'bajada', a: s(hecho), b: s(total)}); };
async function insistir(que, f) { for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i >= 7) throw new Error(`no se pudo descargar ${que} (${e.message})`); postMessage({tipo: 'corte'}); await esperar(Math.min(20000, 1000 * 2 ** i)); } }
env.fetch = async (u, o = {}) => {
  const url = String(u && u.url || u), h = new Headers(o.headers || {}), corto = url.split('/').pop().split('?')[0];
  if (!GRANDE.test(url) || (o.method || 'GET') !== 'GET' || h.has('Range')) return insistir(corto, () => fetch(u, o));
  const id = nombre(url); let n = +detxt.decode(await leer(id + '-n') || new Uint8Array());
  if (!n) { n = await insistir(corto, async () => { const r = await fetch(url, {method: 'HEAD'}); if (!r.ok) throw new Error(r.status); const x = +r.headers.get('content-length'); if (!x) throw new Error('sin tamaño'); return x; }); await guardar(id + '-n', txt.encode(String(n))); }
  total[url] = n; hecho[url] = 0; const N = Math.ceil(n / PARTE), pend = new Map();
  const parte = async i => { const a = i * PARTE, b = Math.min(n, a + PARTE) - 1; let d = await leer(`${id}-${i}`);
    if (!d || d.length !== b - a + 1) { d = await insistir(corto, async () => { const r = await fetch(url, {headers: {Range: `bytes=${a}-${b}`}, cache: 'no-store'}); if (r.status !== 206) throw new Error(r.status); const x = new Uint8Array(await r.arrayBuffer()); if (x.length !== b - a + 1) throw new Error('incompleto'); return x; }); await guardar(`${id}-${i}`, d); }
    hecho[url] += d.length; avance(); return d; };
  let i = 0; const pedir = k => { if (k < N && !pend.has(k)) { const p = parte(k); p.catch(() => {}); pend.set(k, p); } };
  return new Response(new ReadableStream({async pull(c) { if (i >= N) return c.close(); for (let k = i; k < i + 3; k++) pedir(k); const d = await pend.get(i); pend.delete(i); i++; c.enqueue(d); if (i >= N) c.close(); }}, {highWaterMark: 0}), {headers: {'content-type': 'application/octet-stream', 'content-length': String(n)}});
};
export {pipeline};
