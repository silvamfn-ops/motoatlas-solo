// Evita o corte da primeira sílaba em intercomunicadores Bluetooth (Cardo, Sena, Interphone)
// ao acordar o canal HFP/A2DP com um pulso suave de 320ms antes da voz TTS.

function tocarPulsoAcordarIntercom(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) {
        setTimeout(resolve, 300);
        return;
      }
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      gain.gain.setValueAtTime(0.015, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.25);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);

      setTimeout(() => {
        ctx.close().catch(() => {});
        resolve();
      }, 320);
    } catch {
      setTimeout(resolve, 300);
    }
  });
}

export async function falarComIntercom(texto: string, vozAtiva: boolean): Promise<void> {
  if (!vozAtiva || !texto || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    await tocarPulsoAcordarIntercom();
    const utter = new SpeechSynthesisUtterance(texto);
    utter.lang = 'pt-PT';
    utter.rate = 1.02;
    window.speechSynthesis.speak(utter);
  } catch {}
}
