/* Transcriptor: Whisper dentro del navegador (Transformers.js). El audio no sale del equipo.
   El modelo se descarga una vez y queda en IndexedDB (no en Cache Storage, que la Mesa limpia al actualizarse). */
import {pipeline, env} from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const abrir = () => new Promise((ok, ko) => { const r = indexedDB.open('reuniones-modelos', 1); r.onupgradeneeded = () => r.result.createObjectStore('m'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
const db = abrir(), clave = k => typeof k === 'string' ? k : k.url;
const op = async (modo, f) => { const d = await db; return new Promise((ok, ko) => { const r = f(d.transaction('m', modo).objectStore('m')); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); }); };
env.useBrowserCache = false; env.allowLocalModels = false; env.useCustomCache = true;
env.customCache = {
  async match(k) { try { const v = await op('readonly', s => s.get(clave(k))); return v ? new Response(v.blob, {headers: v.h}) : undefined; } catch (_) { return undefined; } },
  async put(k, res) { const blob = await res.blob(); const h = {'content-type': res.headers.get('content-type') || 'application/octet-stream', 'content-length': String(blob.size)};
    try { await op('readwrite', s => s.put({blob, h}, clave(k))); } catch (_) { postMessage({tipo: 'aviso', txt: 'No hubo espacio para guardar el modelo; se descargará de nuevo la próxima vez.'}); } }
};
let asr = null;
onmessage = async ({data: d}) => {
  try {
    if (d.tipo === 'cargar') {
      const bajadas = {};
      asr = await pipeline('automatic-speech-recognition', d.modelo, {device: d.gpu ? 'webgpu' : 'wasm', dtype: d.dtype,
        progress_callback: p => { if (p.status === 'progress' && p.total) { bajadas[p.file] = [p.loaded, p.total]; const v = Object.values(bajadas); postMessage({tipo: 'bajada', a: v.reduce((s, x) => s + x[0], 0), b: v.reduce((s, x) => s + x[1], 0)}); } }});
      postMessage({tipo: 'listo'});
    } else if (d.tipo === 'tramo') {
      const r = await asr(d.audio, {language: 'spanish', task: 'transcribe', return_timestamps: true});
      postMessage({tipo: 'texto', chunks: r.chunks && r.chunks.length ? r.chunks : [{timestamp: [0, null], text: r.text}]});
    }
  } catch (e) { postMessage({tipo: 'error', txt: String(e && e.message || e)}); }
};
