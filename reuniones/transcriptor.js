/* Transcriptor: Whisper dentro del navegador. El audio no sale del equipo. */
import {pipeline} from './descarga.js';
let asr = null;
onmessage = async ({data: d}) => {
  try {
    if (d.tipo === 'cargar') {
      asr = await pipeline('automatic-speech-recognition', d.modelo, {device: d.gpu ? 'webgpu' : 'wasm', dtype: d.dtype});
      postMessage({tipo: 'listo'});
    } else if (d.tipo === 'tramo') {
      const r = await asr(d.audio, {language: 'spanish', task: 'transcribe', return_timestamps: true});
      postMessage({tipo: 'texto', chunks: r.chunks && r.chunks.length ? r.chunks : [{timestamp: [0, null], text: r.text}]});
    }
  } catch (e) { postMessage({tipo: 'error', txt: String(e && e.message || e)}); }
};
