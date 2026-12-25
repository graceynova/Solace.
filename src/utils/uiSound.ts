const SOUND_ENABLED_STORAGE_KEY = 'silkysolace_ui_sound_enabled_v1';

type SampleKey = 'rubyThock' | 'alpinePop';

const SAMPLE_URLS: Record<SampleKey, string> = {
  rubyThock: '/sounds/ruby-thock.mp3',
  alpinePop: '/sounds/alpine-pop.mp3',
};

let audioCtx: AudioContext | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
let strikeImpulseBuffer: AudioBuffer | null = null;
let latchNoiseBuffer: AudioBuffer | null = null;
let globalSoundsInitialized = false;
let audioHardwarePrimed = false;
let lastSoundPlayedAt = 0;
let lastPointerKeyEl: Element | null = null;
let lastPointerKeyAt = 0;

// เก็บข้อมูลไฟล์เสียงจริง (.mp3) และ AudioBuffer ที่ถอดรหัส+ตัดช่วงเงียบแล้ว
const rawSampleBytes: Partial<Record<SampleKey, ArrayBuffer | null>> = {};
const decodedSampleBuffers: Partial<Record<SampleKey, AudioBuffer>> = {};
const fetchingSamples: Partial<Record<SampleKey, Promise<void>>> = {};
const decodingSamples: Partial<Record<SampleKey, Promise<void>>> = {};

export type KeycapSoundVariant =
  | 'number'
  | 'op'
  | 'delete'
  | 'tactile'
  | 'confirm';

export function isUiSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(SOUND_ENABLED_STORAGE_KEY);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function setUiSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOUND_ENABLED_STORAGE_KEY, enabled ? '1' : '0');
    window.dispatchEvent(new Event('ss-ui-sound-updated'));
  } catch {
    // ignore storage quota errors
  }
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioCtx();
      masterCompressor = null;
      audioHardwarePrimed = false;
      delete decodedSampleBuffers.rubyThock;
      delete decodedSampleBuffers.alpinePop;
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * โหนดคุมระดับเสียงรวม (กันเสียงแตกเวลาพิมพ์เลขรัวๆ บนลำโพงมือถือ/iPad)
 */
function getMasterOutput(ctx: AudioContext): AudioNode {
  if (masterCompressor && masterCompressor.context === ctx) {
    return masterCompressor;
  }
  try {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.setValueAtTime(-12, ctx.currentTime);
    comp.knee.setValueAtTime(16, ctx.currentTime);
    comp.ratio.setValueAtTime(4, ctx.currentTime);
    comp.attack.setValueAtTime(0.0015, ctx.currentTime);
    comp.release.setValueAtTime(0.07, ctx.currentTime);
    comp.connect(ctx.destination);
    masterCompressor = comp;
    return comp;
  } catch {
    return ctx.destination;
  }
}

/**
 * ตัดช่วงเงียบด้านหน้าไฟล์ .mp3 (รวมถึง MP3 encoder padding) อัตโนมัติ
 * เพื่อให้จังหวะกดปุ่มตรงกับเสียงทันที ไม่มีอาการหน่วง
 */
function trimLeadingSilence(
  ctx: AudioContext,
  buffer: AudioBuffer,
  threshold = 0.012
): AudioBuffer {
  const numChannels = buffer.numberOfChannels;
  const length = buffer.length;
  let startSample = 0;

  outer: for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      if (Math.abs(buffer.getChannelData(ch)[i]) >= threshold) {
        // เผื่อหัวคลื่นไว้ 1ms เพื่อไม่ให้ตัดจังหวะกระแทกแรกหาย
        startSample = Math.max(0, i - Math.floor(buffer.sampleRate * 0.001));
        break outer;
      }
    }
  }

  // จำกัดความยาวสูงสุด 0.35 วินาทีต่อการกด 1 ครั้ง
  const maxSamples = Math.floor(buffer.sampleRate * 0.35);
  const trimmedLength = Math.min(length - startSample, maxSamples);

  if (trimmedLength <= 0 || (startSample === 0 && length <= maxSamples)) {
    return buffer;
  }

  const trimmed = ctx.createBuffer(
    numChannels,
    trimmedLength,
    buffer.sampleRate
  );
  for (let ch = 0; ch < numChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    dst.set(src.subarray(startSample, startSample + trimmedLength));
  }
  return trimmed;
}

/**
 * ดาวน์โหลดไฟล์เสียงจริงใน public/sounds/ มารอไว้ล่วงหน้า
 */
function fetchSampleBytes(key: SampleKey): Promise<void> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return Promise.resolve();
  }
  if (rawSampleBytes[key] !== undefined) {
    return Promise.resolve();
  }
  if (fetchingSamples[key]) {
    return fetchingSamples[key]!;
  }

  const task = fetch(SAMPLE_URLS[key], { cache: 'force-cache' })
    .then(async (res) => {
      if (!res.ok) {
        rawSampleBytes[key] = null;
        return;
      }
      // ป้องกันกรณี SPA fallback ส่งหน้า index.html กลับมาแทนไฟล์เสียง
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        rawSampleBytes[key] = null;
        return;
      }
      const bytes = await res.arrayBuffer();
      rawSampleBytes[key] = bytes.byteLength > 128 ? bytes : null;
    })
    .catch(() => {
      rawSampleBytes[key] = null;
    })
    .finally(() => {
      delete fetchingSamples[key];
    });

  fetchingSamples[key] = task;
  return task;
}

function decodeSampleBuffer(ctx: AudioContext, key: SampleKey): void {
  if (decodedSampleBuffers[key] || decodingSamples[key]) return;

  const startDecode = () => {
    const bytes = rawSampleBytes[key];
    if (!bytes) return;
    if (decodedSampleBuffers[key] || decodingSamples[key]) return;

    const decodeTask = ctx
      .decodeAudioData(bytes.slice(0))
      .then((decoded) => {
        decodedSampleBuffers[key] = trimLeadingSilence(ctx, decoded);
      })
      .catch(() => {
        rawSampleBytes[key] = null;
      })
      .finally(() => {
        delete decodingSamples[key];
      });

    decodingSamples[key] = decodeTask;
  };

  if (rawSampleBytes[key] !== undefined) {
    startDecode();
  } else {
    void fetchSampleBytes(key).then(startDecode);
  }
}

function ensureAllSamplesReady(ctx: AudioContext): void {
  decodeSampleBuffer(ctx, 'rubyThock');
  decodeSampleBuffer(ctx, 'alpinePop');
}

/**
 * ปลดล็อก AudioContext บน iOS / iPadOS Safari (รวมถึง PWA) และ Android / Desktop
 */
function unlockAudioContext(): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if ((ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
    }

    if (!audioHardwarePrimed) {
      const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
      audioHardwarePrimed = true;
    }

    ensureAllSamplesReady(ctx);
  } catch {
    // ignore unlock errors
  }
}

function runWithAudioContext(
  render: (ctx: AudioContext, dest: AudioNode) => void
): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  ensureAllSamplesReady(ctx);
  const dest = getMasterOutput(ctx);

  if (ctx.state === 'running') {
    try {
      render(ctx, dest);
    } catch {
      // ignore Web Audio errors
    }
    return;
  }

  const startedAt = Date.now();
  try {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running' && Date.now() - startedAt < 260) {
          try {
            render(ctx, dest);
          } catch {
            // ignore Web Audio errors
          }
        }
      })
      .catch(() => {});
  } catch {
    // ignore
  }
}

function playDecodedSample(
  ctx: AudioContext,
  dest: AudioNode,
  buffer: AudioBuffer,
  playbackRate: number,
  volume: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.setValueAtTime(playbackRate, ctx.currentTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(volume, ctx.currentTime);

  src.connect(gain);
  gain.connect(dest);
  src.start(ctx.currentTime);
}

/**
 * คลื่นแรงกระแทกสั้นสำหรับ Fallback กรณียังไม่ได้วางไฟล์ .mp3
 */
function getStrikeImpulseBuffer(ctx: AudioContext): AudioBuffer {
  if (strikeImpulseBuffer && strikeImpulseBuffer.sampleRate === ctx.sampleRate) {
    return strikeImpulseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.012);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate;
    const attack = Math.min(1, t / 0.00035);
    const env = Math.exp(-t / 0.0014) * attack;
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  strikeImpulseBuffer = buffer;
  return buffer;
}

function getLatchNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (latchNoiseBuffer && latchNoiseBuffer.sampleRate === ctx.sampleRate) {
    return latchNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.032);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate;
    const env = Math.exp(-t / 0.0045);
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  latchNoiseBuffer = buffer;
  return buffer;
}

function triggerResonator(
  ctx: AudioContext,
  dest: AudioNode,
  buffer: AudioBuffer,
  startTime: number,
  freq: number,
  q: number,
  gainAmount: number,
  stopAfterSec: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(freq, startTime);
  filter.Q.setValueAtTime(q, startTime);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(gainAmount, startTime);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);

  src.start(startTime);
  src.stop(startTime + stopAfterSec);
}

/**
 * 1. เสียง Ruby Thock (เล่นจาก /sounds/ruby-thock.mp3 เป็นหลัก + มี Fallback อัตโนมัติ)
 * ใช้กับ Mini Calculator, Transaction Keypad และปุ่ม Tactile
 */
export function playRubyThockSound(
  variant: KeycapSoundVariant = 'number'
): void {
  runWithAudioContext((ctx, dest) => {
    const sample = decodedSampleBuffers.rubyThock;
    if (sample) {
      const baseRate =
        variant === 'delete'
          ? 0.91
          : variant === 'tactile'
            ? 0.96
            : variant === 'op'
              ? 1.04
              : variant === 'confirm'
                ? 1.01
                : 1.0;
      const jitter = 0.975 + Math.random() * 0.05;
      const volume = variant === 'delete' ? 0.92 : 0.85;
      playDecodedSample(ctx, dest, sample, baseRate * jitter, volume);
      return;
    }

    // Fallback (กรณียังไม่ได้วางไฟล์ public/sounds/ruby-thock.mp3)
    const now = ctx.currentTime;
    const impulse = getStrikeImpulseBuffer(ctx);
    const pitchScale =
      variant === 'delete'
        ? 0.87
        : variant === 'tactile'
          ? 0.94
          : variant === 'op'
            ? 1.06
            : 1.0;
    const scale = pitchScale * (0.94 + Math.random() * 0.12);

    triggerResonator(ctx, dest, impulse, now, 3450 * scale, 1.35, 0.34, 0.014);
    triggerResonator(ctx, dest, impulse, now, 1080 * scale, 9.0, 1.35, 0.036);
    triggerResonator(ctx, dest, impulse, now, 445 * scale, 5.2, 1.15, 0.04);
    triggerResonator(ctx, dest, impulse, now, 2180 * scale, 4.6, 0.72, 0.024);
  });
}

/**
 * 2. เสียง Alpine Pop (เล่นจาก /sounds/alpine-pop.mp3 เป็นหลัก + มี Fallback อัตโนมัติ)
 * ใช้กับปุ่มอื่นๆ ทุกปุ่มในแอป ไอคอน แท็บ เมนู และการ์ดที่กดได้
 */
export function playAlpinePopSound(): void {
  runWithAudioContext((ctx, dest) => {
    const sample = decodedSampleBuffers.alpinePop;
    if (sample) {
      const jitter = 0.965 + Math.random() * 0.07;
      playDecodedSample(ctx, dest, sample, jitter, 0.78);
      return;
    }

    // Fallback (กรณียังไม่ได้วางไฟล์ public/sounds/alpine-pop.mp3)
    const now = ctx.currentTime;
    const impulse = getStrikeImpulseBuffer(ctx);
    const jitter = 0.95 + Math.random() * 0.1;

    triggerResonator(ctx, dest, impulse, now, 4750 * jitter, 1.5, 0.42, 0.012);
    triggerResonator(ctx, dest, impulse, now, 3150 * jitter, 3.6, 0.78, 0.016);
    triggerResonator(ctx, dest, impulse, now, 1780 * jitter, 7.2, 0.92, 0.022);
    triggerResonator(ctx, dest, impulse, now, 690 * jitter, 3.2, 0.3, 0.016);
  });
}

/**
 * 3. เสียง Cash Register แบบเบาๆ นุ่มละมุน (คงเดิม 100%)
 * ใช้กับปุ่มบันทึกเงิน, ปุ่ม Save / Confirm และปุ่ม ✦✦✦
 */
export function playSaveConfirmSound(): void {
  runWithAudioContext((ctx, dest) => {
    const now = ctx.currentTime;

    const scheduleLatchClick = (
      offset: number,
      centerFreq: number,
      peakGain: number
    ) => {
      const t0 = now + offset;
      const src = ctx.createBufferSource();
      src.buffer = getLatchNoiseBuffer(ctx);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(centerFreq, t0);
      bp.Q.setValueAtTime(2.4, t0);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peakGain, t0 + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.022);

      src.connect(bp);
      bp.connect(g);
      g.connect(dest);
      src.start(t0);
      src.stop(t0 + 0.028);
    };

    scheduleLatchClick(0.0, 1750, 0.065);
    scheduleLatchClick(0.026, 2950, 0.055);

    const bellStart = now + 0.048;
    const bellFilter = ctx.createBiquadFilter();
    bellFilter.type = 'lowpass';
    bellFilter.frequency.setValueAtTime(5200, bellStart);
    bellFilter.connect(dest);

    const scheduleBellPartial = (
      freq: number,
      volume: number,
      decaySec: number,
      delayOffset = 0
    ) => {
      const t0 = bellStart + delayOffset;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decaySec);

      osc.connect(gain);
      gain.connect(bellFilter);
      osc.start(t0);
      osc.stop(t0 + decaySec + 0.02);
    };

    scheduleBellPartial(1479.98, 0.062, 0.36);
    scheduleBellPartial(2959.96, 0.024, 0.24);
    scheduleBellPartial(4080.0, 0.011, 0.14);
    scheduleBellPartial(1975.53, 0.032, 0.26, 0.068);
  });
}

/**
 * Alias รองรับไฟล์เดิมที่ import ชื่อฟังก์ชันชุดก่อน
 */
export function playKeycapSound(variant: KeycapSoundVariant = 'number'): void {
  playRubyThockSound(variant);
}

export function playCreamyKeycapSound(): void {
  playAlpinePopSound();
}

export function playBubbleSound(): void {
  playAlpinePopSound();
}

export function playUiTapSound(): void {
  playAlpinePopSound();
}

function isElementDisabled(el: Element): boolean {
  if (el.hasAttribute('disabled')) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if ((el as HTMLButtonElement).disabled === true) return true;
  return false;
}

function isSaveLikeButton(el: Element): boolean {
  const text = (
    (el.textContent || '') +
    ' ' +
    (el.getAttribute('aria-label') || '')
  )
    .trim()
    .toLowerCase();

  if (
    text.includes('ลบ') ||
    text.includes('ล้าง') ||
    text.includes('delete') ||
    text.includes('clear') ||
    text.includes('remove') ||
    text.includes('cancel') ||
    text.includes('ยกเลิก')
  ) {
    return false;
  }

  if (el.tagName === 'BUTTON' && el.getAttribute('type') === 'submit') {
    return true;
  }

  return (
    text.includes('บันทึก') ||
    text.includes('ยืนยัน') ||
    text.includes('save') ||
    text.includes('confirm') ||
    text.includes('apply') ||
    text.includes('✦✦✦')
  );
}

function playMechKeyElementSound(mechEl: Element): void {
  if (isElementDisabled(mechEl)) return;
  if (mechEl.getAttribute('data-sound') === 'none') return;

  const nowMs = Date.now();
  if (nowMs - lastSoundPlayedAt < 18) return;
  lastSoundPlayedAt = nowMs;

  if (mechEl.classList.contains('gf-mech-key-confirm')) {
    const labelText = (mechEl.textContent || '').trim();
    if (labelText === '=') {
      playRubyThockSound('op');
    } else {
      playSaveConfirmSound();
    }
    return;
  }

  if (
    mechEl.classList.contains('gf-mech-key-delete') ||
    mechEl.classList.contains('gf-mech-key-date')
  ) {
    playRubyThockSound('delete');
    return;
  }

  if (mechEl.classList.contains('gf-mech-key-op')) {
    playRubyThockSound('op');
    return;
  }

  playRubyThockSound('number');
}

function findInteractiveTarget(rawTarget: EventTarget | null): Element | null {
  if (!(rawTarget instanceof Element)) return null;

  const tag = rawTarget.tagName;
  if (tag === 'TEXTAREA') return null;
  if (tag === 'INPUT') {
    const inputType = (
      rawTarget.getAttribute('type') || 'text'
    ).toLowerCase();
    if (
      inputType !== 'checkbox' &&
      inputType !== 'radio' &&
      inputType !== 'button' &&
      inputType !== 'submit' &&
      inputType !== 'file' &&
      inputType !== 'color'
    ) {
      return null;
    }
  }

  const semanticMatch = rawTarget.closest(
    '.gf-mech-key, .gf-tactile-dark, .gf-tactile-light, button, a, summary, select, label, [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="option"], [data-sound]'
  );
  if (semanticMatch) {
    if (semanticMatch.tagName === 'LABEL') {
      const hasClickableInput = Boolean(
        semanticMatch.querySelector(
          'input[type="file"], input[type="checkbox"], input[type="radio"], input[type="color"]'
        )
      );
      const isCursorPointer =
        semanticMatch.classList.contains('cursor-pointer');
      if (!hasClickableInput && !isCursorPointer) {
        return null;
      }
    }
    return semanticMatch;
  }

  let current: Element | null = rawTarget;
  let depth = 0;
  while (current && depth < 4) {
    if (current.getAttribute('role') === 'dialog') return null;
    if (
      current.classList.contains('fixed') &&
      current.classList.contains('inset-0')
    ) {
      return null;
    }
    if (current.classList.contains('cursor-pointer')) {
      return current;
    }
    current = current.parentElement;
    depth += 1;
  }

  return null;
}

/**
 * เริ่มต้นระบบเสียงคลิกทั่วทั้งแอป (รองรับ Desktop, iPad และ Mobile / PWA)
 */
export function initGlobalUiSounds(): void {
  if (typeof window === 'undefined' || globalSoundsInitialized) return;
  globalSoundsInitialized = true;

  // โหลดไฟล์เสียงจริงมารอไว้ทันทีตั้งแต่เปิดเว็บ
  void fetchSampleBytes('rubyThock');
  void fetchSampleBytes('alpinePop');

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      audioHardwarePrimed = false;
      if (audioCtx && (audioCtx.state as string) !== 'running') {
        void audioCtx.resume().catch(() => {});
      }
    }
  });

  document.addEventListener('touchstart', unlockAudioContext, {
    capture: true,
    passive: true,
  });
  document.addEventListener('mousedown', unlockAudioContext, {
    capture: true,
    passive: true,
  });
  document.addEventListener('keydown', unlockAudioContext, {
    capture: true,
    passive: true,
  });

  document.addEventListener(
    'pointerdown',
    (event: PointerEvent) => {
      unlockAudioContext();
      if (!isUiSoundEnabled()) return;
      if (!(event.target instanceof Element)) return;

      const mechEl = event.target.closest('.gf-mech-key');
      if (mechEl && mechEl.getAttribute('data-sound') !== 'none') {
        lastPointerKeyEl = mechEl;
        lastPointerKeyAt = Date.now();
        playMechKeyElementSound(mechEl);
      }
    },
    { capture: true, passive: true }
  );

  document.addEventListener(
    'click',
    (event: MouseEvent) => {
      unlockAudioContext();
      if (!isUiSoundEnabled()) return;

      const interactiveEl = findInteractiveTarget(event.target);
      if (!interactiveEl || isElementDisabled(interactiveEl)) return;

      if (
        lastPointerKeyEl &&
        (interactiveEl === lastPointerKeyEl ||
          interactiveEl.contains(lastPointerKeyEl)) &&
        Date.now() - lastPointerKeyAt < 450
      ) {
        lastPointerKeyEl = null;
        return;
      }

      const explicitSound = interactiveEl.getAttribute('data-sound');
      if (explicitSound === 'none') return;

      const nowMs = Date.now();
      if (nowMs - lastSoundPlayedAt < 45) return;

      if (explicitSound === 'save' || explicitSound === 'cash') {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }
      if (
        explicitSound === 'keycap' ||
        explicitSound === 'thock' ||
        explicitSound === 'ruby'
      ) {
        lastSoundPlayedAt = nowMs;
        playRubyThockSound('tactile');
        return;
      }
      if (
        explicitSound === 'alpine' ||
        explicitSound === 'creamy' ||
        explicitSound === 'bubble'
      ) {
        lastSoundPlayedAt = nowMs;
        playAlpinePopSound();
        return;
      }

      if (interactiveEl.classList.contains('gf-mech-key')) {
        playMechKeyElementSound(interactiveEl);
        return;
      }

      if (
        interactiveEl.classList.contains('gf-tactile-dark') ||
        interactiveEl.classList.contains('gf-tactile-light')
      ) {
        lastSoundPlayedAt = nowMs;
        if (isSaveLikeButton(interactiveEl)) {
          playSaveConfirmSound();
        } else {
          playRubyThockSound('tactile');
        }
        return;
      }

      if (isSaveLikeButton(interactiveEl)) {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }

      lastSoundPlayedAt = nowMs;
      playAlpinePopSound();
    },
    { capture: true }
  );
}