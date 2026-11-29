let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function unlockAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

export function playOwnerOrderAlert(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const notes = [587.33, 783.99, 1046.5]; // D5 -> G5 -> C6
  const start = ctx.currentTime;

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, start + idx * 0.11);
    gain.gain.setValueAtTime(0.001, start + idx * 0.11);
    gain.gain.exponentialRampToValueAtTime(0.22, start + idx * 0.11 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, start + idx * 0.11 + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start + idx * 0.11);
    osc.stop(start + idx * 0.11 + 0.3);
  });
}

export function playKitchenTicketAlert(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const notes = [880, 880, 1174.66]; // A5 -> A5 -> D6 double bell
  const start = ctx.currentTime;

  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start + idx * 0.14);
    gain.gain.setValueAtTime(0.001, start + idx * 0.14);
    gain.gain.exponentialRampToValueAtTime(0.26, start + idx * 0.14 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, start + idx * 0.14 + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start + idx * 0.14);
    osc.stop(start + idx * 0.14 + 0.24);
  });
}
