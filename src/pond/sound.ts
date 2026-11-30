/**
 * 純 Web Audio API 合成的極輕水聲（預設靜音、免任何音檔）。
 * 瀏覽器不支援或未解鎖時靜默略過，不影響主畫面。
 */

export interface PondAudio {
  isEnabled(): boolean;
  setEnabled(on: boolean): void;
  playPlop(): void;
  playBite(): void;
  setRain(intensity: number): void;
  dispose(): void;
}

type AudioSessionType = 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';

// iPhone 靜音鍵開著時 Web Audio 預設跟著靜音；開水聲時改 playback，代價是會暫停其他 App 的音樂，關掉就還原
const setAudioSession = (type: AudioSessionType): void => {
  try {
    if (typeof navigator === 'undefined') return;
    const session = (navigator as Navigator & { audioSession?: { type: AudioSessionType } }).audioSession;
    if (session) session.type = type;
  } catch {
    /* 不支援或被拒絕就略過 */
  }
};

export function createPondAudio(): PondAudio {
  let enabled = false;
  let ctx: AudioContext | null = null;
  let rainGain: GainNode | null = null;
  let rainSource: AudioBufferSourceNode | null = null;
  let currentRain = 0;

  const ensureContext = (): AudioContext | null => {
    if (ctx) {
      // iOS Safari 接電話、切背景或鎖屏回來後狀態會是非標準的 'interrupted'，不只 'suspended'；
      // 只要不是 running 就試著喚醒（在點擊裡呼叫時一定成功）。
      if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
      return ctx;
    }
    if (typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      ctx = new AudioCtor();
      return ctx;
    } catch {
      return null;
    }
  };

  const syncRain = () => {
    if (!enabled || currentRain <= 0.05) {
      if (rainGain && ctx) {
        rainGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      }
      return;
    }
    const audio = ensureContext();
    if (!audio) return;
    if (!rainSource) {
      const length = audio.sampleRate * 2;
      const buffer = audio.createBuffer(1, length, audio.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.04 * white) / 1.04;
        data[i] = last * 1.8;
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = audio.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      filter.Q.value = 0.6;

      const gain = audio.createGain();
      gain.gain.value = 0;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(audio.destination);
      source.start();

      rainSource = source;
      rainGain = gain;
    }
    if (rainGain) {
      const target = Math.min(0.055, currentRain * 0.05);
      rainGain.gain.setTargetAtTime(target, audio.currentTime, 0.35);
    }
  };

  const playDrop = (startFreq: number, endFreq: number, duration: number, peakGain: number) => {
    if (!enabled) return;
    const audio = ensureContext();
    if (!audio) return;
    try {
      const now = audio.currentTime;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      /* 播放失敗靜默略過 */
    }
  };

  return {
    isEnabled: () => enabled,
    setEnabled(on) {
      if (on !== enabled) setAudioSession(on ? 'playback' : 'auto');
      enabled = on;
      if (on) ensureContext();
      syncRain();
    },
    playPlop() {
      const jitter = 0.92 + Math.random() * 0.16;
      playDrop(310 * jitter, 580 * jitter, 0.13, 0.06);
    },
    playBite() {
      const jitter = 0.9 + Math.random() * 0.2;
      playDrop(520 * jitter, 260 * jitter, 0.09, 0.028);
    },
    setRain(intensity) {
      currentRain = Math.max(0, Math.min(1, intensity));
      syncRain();
    },
    dispose() {
      if (enabled) setAudioSession('auto');
      enabled = false;
      try {
        rainSource?.stop();
        rainSource?.disconnect();
        rainGain?.disconnect();
        void ctx?.close();
      } catch {
        /* 清理失敗忽略 */
      }
      rainSource = null;
      rainGain = null;
      ctx = null;
    },
  };
}
