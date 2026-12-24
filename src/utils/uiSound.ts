const SOUND_ENABLED_STORAGE_KEY = 'silkysolace_ui_sound_enabled_v1';

let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let globalSoundsInitialized = false;
let lastSoundPlayedAt = 0;
let lastPointerKeyEl: Element | null = null;
let lastPointerKeyAt = 0;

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

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function unlockAudioContext(): void {
  if (!isUiSoundEnabled()) return;
  getAudioContext();
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.04);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.006));
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * เสียงกดคีย์แคปเซรามิก (Thock) สำหรับ Mini Calculator, Keypad และปุ่ม Tactile
 */
export function playKeycapSound(variant: KeycapSoundVariant = 'number'): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const jitter = Math.random() * 16 - 8;

    // 1. ชั้นเสียงกระแทกสั้นๆ (Transient Keycap Click)
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);

    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    const filterFreq =
      variant === 'delete'
        ? 940
        : variant === 'op'
          ? 1680
          : variant === 'tactile'
            ? 1360
            : variant === 'confirm'
              ? 1520
              : 1450;
    bandpass.frequency.setValueAtTime(filterFreq + jitter * 4, now);
    bandpass.Q.setValueAtTime(1.65, now);

    const noiseGain = ctx.createGain();
    const noisePeak = variant === 'confirm' ? 0.14 : 0.11;
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.linearRampToValueAtTime(noisePeak, now + 0.002);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

    noise.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.032);

    // 2. ชั้นเสียงฐานทุ้มนุ่มแบบคีย์แคปเซรามิก (Body Thock)
    const osc = ctx.createOscillator();
    osc.type = 'triangle';

    const startFreq =
      variant === 'delete'
        ? 152
        : variant === 'op'
          ? 240
          : variant === 'tactile'
            ? 198
            : variant === 'confirm'
              ? 258
              : 214 + jitter;
    const endFreq =
      variant === 'delete' ? 62 : variant === 'confirm' ? 124 : 78;

    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.056);

    const oscGain = ctx.createGain();
    const oscPeak = variant === 'confirm' ? 0.16 : 0.125;
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(oscPeak, now + 0.003);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.068);

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);
  } catch {
    // ignore Web Audio errors
  }
}

/**
 * เสียงบันทึก/ยืนยัน (Keycap + เสียงยืนยันใสนุ่มเบาๆ)
 */
export function playSaveConfirmSound(): void {
  playKeycapSound('confirm');
  if (!isUiSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime + 0.034;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.088);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.145);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.155);
  } catch {
    // ignore Web Audio errors
  }
}

/**
 * เสียงฟองสบู่ (Bubble Pop) นุ่มใส สำหรับปุ่มทั่วไป ไอคอน แท็บ และรายการที่แตะได้
 */
export function playBubbleSound(): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const baseFreq = 375 + (Math.random() * 54 - 27);
    const peakFreq = baseFreq * 2.15;

    // 1. เสียงฟองสบู่ปุ๋งหลัก (Upward Sine Pitch Sweep)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(peakFreq, now + 0.048);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(0.075, now + 0.006);
    masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.064);

    osc.connect(masterGain);
    masterGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.072);

    // 2. เสียงประกายฟองบางๆ ปลายเสียง
    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.setValueAtTime(baseFreq * 1.95, now + 0.01);
    shimmerOsc.frequency.exponentialRampToValueAtTime(
      peakFreq * 1.4,
      now + 0.054
    );

    const shimmerGain = ctx.createGain();
    shimmerGain.gain.setValueAtTime(0.0001, now + 0.01);
    shimmerGain.gain.linearRampToValueAtTime(0.02, now + 0.018);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);

    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(ctx.destination);
    shimmerOsc.start(now + 0.01);
    shimmerOsc.stop(now + 0.066);
  } catch {
    // ignore Web Audio errors
  }
}

/**
 * Alias เพื่อรองรับไฟล์เดิมที่ import playUiTapSound (เล่นเป็นเสียงฟองสบู่นุ่มใส)
 */
export function playUiTapSound(): void {
  playBubbleSound();
}

function isElementDisabled(el: Element): boolean {
  if (el.hasAttribute('disabled')) return true;
  if (el.getAttribute('aria-disabled') === 'true') return true;
  if ((el as HTMLButtonElement).disabled === true) return true;
  return false;
}

function isSaveLikeButton(el: Element): boolean {
  if (el.tagName === 'BUTTON' && el.getAttribute('type') === 'submit') {
    return true;
  }
  const text = (
    (el.textContent || '') +
    ' ' +
    (el.getAttribute('aria-label') || '')
  )
    .trim()
    .toLowerCase();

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
      playKeycapSound('op');
    } else {
      playSaveConfirmSound();
    }
    return;
  }

  if (
    mechEl.classList.contains('gf-mech-key-delete') ||
    mechEl.classList.contains('gf-mech-key-date')
  ) {
    playKeycapSound('delete');
    return;
  }

  if (mechEl.classList.contains('gf-mech-key-op')) {
    playKeycapSound('op');
    return;
  }

  playKeycapSound('number');
}

function findInteractiveTarget(rawTarget: EventTarget | null): Element | null {
  if (!(rawTarget instanceof Element)) return null;

  // ไม่เล่นเสียงเวลาแตะช่องพิมพ์ข้อความปกติ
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

  // 1. ปุ่มคีย์แคปเครื่องคิดเลข / ปุ่ม Tactile / ปุ่มและองค์ประกอบมาตรฐาน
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

  // 2. ไอคอนหรือการ์ดที่กำหนด cursor-pointer ไว้ (ไม่รวมฉากหลัง Modal dialog)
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
 * เริ่มต้นระบบเสียงคลิกทั่วทั้งแอป (เรียกครั้งเดียวใน src/main.tsx)
 */
export function initGlobalUiSounds(): void {
  if (typeof window === 'undefined' || globalSoundsInitialized) return;
  globalSoundsInitialized = true;

  // 1. pointerdown: ปลดล็อกเสียงบน iOS Safari ทันที + เล่นเสียงคีย์แคปเครื่องคิดเลขแบบไร้ดีเลย์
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

  // 2. click: เล่นเสียงปุ่ม Tactile (คีย์แคป/บันทึก) และปุ่ม/ไอคอนอื่นๆ ทั้งหมด (ฟองสบู่)
  document.addEventListener(
    'click',
    (event: MouseEvent) => {
      if (!isUiSoundEnabled()) return;

      const interactiveEl = findInteractiveTarget(event.target);
      if (!interactiveEl || isElementDisabled(interactiveEl)) return;

      // ข้ามถ้าถูกเล่นไปแล้วจาก pointerdown บนคีย์แคป
      if (
        lastPointerKeyEl &&
        (interactiveEl === lastPointerKeyEl ||
          interactiveEl.contains(lastPointerKeyEl)) &&
        Date.now() - lastPointerKeyAt < 450
      ) {
        lastPointerKeyEl = null;
        return;
      }

      // รองรับการกำหนดเสียงเฉพาะจุดด้วย data-sound="keycap" | "save" | "bubble" | "none"
      const explicitSound = interactiveEl.getAttribute('data-sound');
      if (explicitSound === 'none') return;

      const nowMs = Date.now();
      if (nowMs - lastSoundPlayedAt < 45) return;

      if (explicitSound === 'save') {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }
      if (explicitSound === 'keycap') {
        lastSoundPlayedAt = nowMs;
        playKeycapSound('tactile');
        return;
      }
      if (explicitSound === 'bubble') {
        lastSoundPlayedAt = nowMs;
        playBubbleSound();
        return;
      }

      // ปุ่มคีย์แคปที่ถูกกดผ่านคีย์บอร์ด (Enter / Space)
      if (interactiveEl.classList.contains('gf-mech-key')) {
        playMechKeyElementSound(interactiveEl);
        return;
      }

      // ปุ่ม Tactile (.gf-tactile-dark / .gf-tactile-light) -> เสียงคีย์แคป (หรือเสียงบันทึกถ้าเป็นปุ่ม Save/Confirm)
      if (
        interactiveEl.classList.contains('gf-tactile-dark') ||
        interactiveEl.classList.contains('gf-tactile-light')
      ) {
        lastSoundPlayedAt = nowMs;
        if (isSaveLikeButton(interactiveEl)) {
          playSaveConfirmSound();
        } else {
          playKeycapSound('tactile');
        }
        return;
      }

      // ปุ่ม Submit / Save ทั่วไป -> เสียงบันทึก
      if (
        interactiveEl.tagName === 'BUTTON' &&
        interactiveEl.getAttribute('type') === 'submit'
      ) {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }

      // ปุ่มอื่นๆ ไอคอน แท็บ เมนู ลิงก์ และการ์ดที่กดได้ทั้งหมด -> เสียงฟองสบู่
      lastSoundPlayedAt = nowMs;
      playBubbleSound();
    },
    { capture: true }
  );
}