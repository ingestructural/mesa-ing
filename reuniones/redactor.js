/* Redactor: modelo de lenguaje dentro del navegador. El texto no sale del equipo. */
import {pipeline} from './descarga.js';
let gen = null;
onmessage = async ({data: d}) => {
  try {
    if (d.tipo === 'cargar') { gen = await pipeline('text-generation', d.modelo, {device: 'webgpu', dtype: 'q4f16'}); postMessage({tipo: 'listo'}); }
    else { const r = await gen(d.mensajes, {max_new_tokens: d.max || 1200, do_sample: false, repetition_penalty: 1.05, tokenizer_encode_kwargs: {enable_thinking: false}});
      postMessage({tipo: 'texto', texto: r[0].generated_text.at(-1).content}); }
  } catch (e) { postMessage({tipo: 'error', txt: String(e && e.message || e)}); }
};
