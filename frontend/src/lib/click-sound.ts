/**
 * The key click in the preview.
 *
 * The samples in /public/sound are cut from a recording of Y Technologies' own
 * clicker, one for the key going down and one for it coming back up, which is
 * what a real mechanical switch does. The synthesized click below is only a
 * stand-in for the moment before the files have loaded, or if audio is blocked.
 */
export type Click = "down" | "up";

const FILES: Record<Click, string> = { down: "/sound/click-down.wav", up: "/sound/click-up.wav" };
const GAIN: Record<Click, number> = { down: 0.85, up: 0.6 };

let ctx: AudioContext | null = null;
const buffers = new Map<Click, AudioBuffer>();
let loading: Promise<void> | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    return ctx;
  } catch {
    return null;
  }
}

/** Fetch and decode both samples. Safe to call more than once. */
export function primeClicks(): void {
  const c = audio();
  if (!c || loading) return;
  loading = (async () => {
    await Promise.all(
      (Object.keys(FILES) as Click[]).map(async (kind) => {
        try {
          const res = await fetch(FILES[kind]);
          if (!res.ok) return;
          buffers.set(kind, await c.decodeAudioData(await res.arrayBuffer()));
        } catch {
          // keep the synthesized fallback for this one
        }
      }),
    );
  })();
}

function synth(c: AudioContext, kind: Click) {
  const t = c.currentTime;
  const tone = kind === "down" ? [2900, 1500] : [2600, 1300];
  for (const [i, freq] of tone.entries()) {
    const buf = c.createBuffer(1, c.sampleRate * 0.03, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let k = 0; k < d.length; k++) d[k] = (Math.random() * 2 - 1) * Math.exp(-k / (c.sampleRate * 0.004));
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf;
    bp.type = "bandpass";
    bp.frequency.value = freq;
    bp.Q.value = 1.4;
    g.gain.value = (i ? 0.11 : 0.16) * (kind === "up" ? 0.7 : 1);
    src.connect(bp).connect(g).connect(c.destination);
    src.start(t + i * 0.012);
  }
}

export function playClick(kind: Click = "down"): void {
  const c = audio();
  if (!c) return;
  try {
    void c.resume();
    primeClicks();
    const buf = buffers.get(kind);
    if (!buf) return synth(c, kind);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = buf;
    // a touch of variation so a row of keys doesn't sound like a loop
    src.playbackRate.value = 0.97 + Math.random() * 0.06;
    g.gain.value = GAIN[kind];
    src.connect(g).connect(c.destination);
    src.start();
  } catch {
    // no audio device: the key still moves
  }
}
