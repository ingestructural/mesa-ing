/* Captura a 16 kHz para la transcripción: mezcla las dos entradas (0: micrófono, 1: audio de la reunión)
   y mide el volumen de cada una cada 0,1 s, para saber si habla el usuario o los demás. */
class Captura extends AudioWorkletProcessor {
  constructor() { super(); this.on = true; this.nuevo(); this.port.onmessage = e => { if (e.data === 'fin') { this.enviar(); this.port.postMessage({fin: true}); } else this.on = e.data === 'seguir'; }; }
  nuevo() { this.b = new Int16Array(160000); this.em = new Float32Array(100); this.er = new Float32Array(100); this.n = 0; }
  enviar() { if (!this.n) return; const k = Math.ceil(this.n / 1600);
    for (let i = 0; i < k; i++) { this.em[i] = Math.sqrt(this.em[i] / 1600); this.er[i] = Math.sqrt(this.er[i] / 1600); }
    this.port.postMessage({pcm: this.b.slice(0, this.n), em: this.em.slice(0, k), er: this.er.slice(0, k)}); this.nuevo(); }
  process(ent) {
    if (!this.on) return true;
    const a = ent[0], b = ent[1], N = 128;
    for (let i = 0; i < N; i++) {
      let x = 0, y = 0;
      for (const c of a) x += c[i] / a.length;
      for (const c of b) y += c[i] / b.length;
      const f = (this.n / 1600) | 0; this.em[f] += x * x; this.er[f] += y * y;
      this.b[this.n++] = Math.max(-1, Math.min(1, x + y)) * 32767;
      if (this.n === 160000) this.enviar();
    }
    return true;
  }
}
registerProcessor('captura', Captura);
