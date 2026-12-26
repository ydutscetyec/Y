/** A short synthesized key click, played only when someone presses a key in the preview. */
let ctx: AudioContext | null = null;
export function playClick() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    const t = ctx.currentTime;
    for (const [at, freq, gain] of [[0, 2600, 0.16], [0.012, 1300, 0.11]]) {
      const buf = ctx.createBuffer(1, ctx.sampleRate * 0.03, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.004));
      const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf;
      bp.type = "bandpass";
      bp.frequency.value = freq * (0.94 + Math.random() * 0.12);
      bp.Q.value = 1.4;
      g.gain.value = gain;
      src.connect(bp).connect(g).connect(ctx.destination);
      src.start(t + at);
    }
  } catch {
    // no audio device: the key still moves
  }
}
