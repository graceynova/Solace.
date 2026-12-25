const SOUND_ENABLED_STORAGE_KEY = 'silkysolace_ui_sound_enabled_v1';

let audioCtx: AudioContext | null = null;
let thockNoiseBuffer: AudioBuffer | null = null;
let crispNoiseBuffer: AudioBuffer | null = null;
let globalSoundsInitialized = false;
let audioHardwarePrimed = false;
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
      audioHardwarePrimed = false;
    }
    return audioCtx;
  } catch {
    return null;
  }
}

/**
 * ปลดล็อก AudioContext บน iOS / iPadOS Safari (รวมถึง PWA) และ Android / Desktop
 * ต้องเรียกภายใน user gesture (touchstart / pointerdown / mousedown / keydown)
 */
function unlockAudioContext(): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  try {
    if ((ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
    }

    // ส่งคลื่นเงียบ 1 เฟรมเพื่อปลุกฮาร์ดแวร์เสียงของ iOS/iPadOS Safari ในการแตะครั้งแรก
    if (!audioHardwarePrimed) {
      const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
      audioHardwarePrimed = true;
    }
  } catch {
    // ignore unlock errors
  }
}

/**
 * รันฟังก์ชันสร้างเสียงทันทีถ้า AudioContext พร้อมแล้ว หรือรอ resume สั้นๆ บนมือถือ/iPad
 */
function runWithAudioContext(render: (ctx: AudioContext) => void): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

  if (ctx.state === 'running') {
    try {
      render(ctx);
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
            render(ctx);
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

function getThockNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (thockNoiseBuffer && thockNoiseBuffer.sampleRate === ctx.sampleRate) {
    return thockNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.048);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.0085));
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  thockNoiseBuffer = buffer;
  return buffer;
}

function getCrispNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (crispNoiseBuffer && crispNoiseBuffer.sampleRate === ctx.sampleRate) {
    return crispNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.026);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * 0.0042));
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  crispNoiseBuffer = buffer;
  return buffer;
}

/**
 * 1. เสียง Keycap Thock (ทุ้ม ลึก แน่น อบอุ่น)
 * ใช้กับปุ่ม Mini Calculator, Transaction Keypad และปุ่ม Tactile
 */
export function playKeycapSound(variant: KeycapSoundVariant = 'number'): void {
  runWithAudioContext((ctx) => {
    const now = ctx.currentTime;
    const jitter = Math.random() * 14 - 7;

    // ชั้นที่ 1: เสียงโพรงคีย์แคปทุ้มกังวาน (Low-Mid Hollow Cavity Knock)
    const cavityNoise = ctx.createBufferSource();
    cavityNoise.buffer = getThockNoiseBuffer(ctx);

    const cavityFilter = ctx.createBiquadFilter();
    cavityFilter.type = 'bandpass';
    const cavityFreq =
      variant === 'delete'
        ? 580
        : variant === 'op'
          ? 880
          : variant === 'tactile'
            ? 710
            : variant === 'confirm'
              ? 820
              : 760;
    cavityFilter.frequency.setValueAtTime(cavityFreq + jitter * 4, now);
    cavityFilter.Q.setValueAtTime(2.3, now);

    const cavityGain = ctx.createGain();
    const cavityPeak = variant === 'delete' ? 0.24 : 0.2;
    cavityGain.gain.setValueAtTime(0.0001, now);
    cavityGain.gain.linearRampToValueAtTime(cavityPeak, now + 0.0025);
    cavityGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);

    cavityNoise.connect(cavityFilter);
    cavityFilter.connect(cavityGain);
    cavityGain.connect(ctx.destination);
    cavityNoise.start(now);
    cavityNoise.stop(now + 0.044);

    // ชั้นที่ 2: แรงกระแทกฐานทุ้มลึก (Deep Thock Body — จูนให้ได้ยินชัดทั้งลำโพงมือถือและคอม)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'triangle';

    const startFreq =
      variant === 'delete'
        ? 156
        : variant === 'op'
          ? 218
          : variant === 'tactile'
            ? 186
            : variant === 'confirm'
              ? 206
              : 196 + jitter;
    const endFreq =
      variant === 'delete' ? 74 : variant === 'op' ? 108 : 92;

    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.058);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(520, now);

    const bodyGain = ctx.createGain();
    const bodyPeak = variant === 'delete' ? 0.25 : 0.21;
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(bodyPeak, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);

    bodyOsc.connect(lowpass);
    lowpass.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.08);

    // ชั้นที่ 3: สัมผัสก้านสวิตช์คมเล็กน้อยตอนกดลงสุด (Subtle Bottom-Out Tap)
    const tapNoise = ctx.createBufferSource();
    tapNoise.buffer = getCrispNoiseBuffer(ctx);

    const tapFilter = ctx.createBiquadFilter();
    tapFilter.type = 'bandpass';
    tapFilter.frequency.setValueAtTime(1650 + jitter * 6, now);
    tapFilter.Q.setValueAtTime(1.5, now);

    const tapGain = ctx.createGain();
    tapGain.gain.setValueAtTime(0.0001, now);
    tapGain.gain.linearRampToValueAtTime(0.065, now + 0.0015);
    tapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);

    tapNoise.connect(tapFilter);
    tapFilter.connect(tapGain);
    tapGain.connect(ctx.destination);
    tapNoise.start(now);
    tapNoise.stop(now + 0.02);
  });
}

/**
 * 2. เสียง Keycap Creamy (นุ่ม ละมุน มาร์เบิลครีมมี่)
 * ใช้กับปุ่มอื่นๆ ทั้งหมดในแอป ไอคอน แท็บ เมนู การ์ดที่กดได้
 */
export function playCreamyKeycapSound(): void {
  runWithAudioContext((ctx) => {
    const now = ctx.currentTime;
    const jitter = Math.random() * 24 - 12;

    // ชั้นที่ 1: โทนมาร์เบิลครีมมี่กลางนุ่ม (Creamy Marbly Pop)
    const marblyOsc = ctx.createOscillator();
    marblyOsc.type = 'sine';
    const popStart = 510 + jitter;
    const popEnd = 235 + jitter * 0.4;
    marblyOsc.frequency.setValueAtTime(popStart, now);
    marblyOsc.frequency.exponentialRampToValueAtTime(popEnd, now + 0.036);

    const marblyGain = ctx.createGain();
    marblyGain.gain.setValueAtTime(0.0001, now);
    marblyGain.gain.linearRampToValueAtTime(0.115, now + 0.0035);
    marblyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);

    marblyOsc.connect(marblyGain);
    marblyGain.connect(ctx.destination);
    marblyOsc.start(now);
    marblyOsc.stop(now + 0.055);

    // ชั้นที่ 2: เนื้อเสียงอุ่นรองพื้นให้รู้สึกนุ่มมือเหมือนสวิตช์ลูป (Warm Lubed Body)
    const warmOsc = ctx.createOscillator();
    warmOsc.type = 'triangle';
    warmOsc.frequency.setValueAtTime(295 + jitter * 0.5, now);
    warmOsc.frequency.exponentialRampToValueAtTime(155, now + 0.042);

    const warmFilter = ctx.createBiquadFilter();
    warmFilter.type = 'lowpass';
    warmFilter.frequency.setValueAtTime(680, now);

    const warmGain = ctx.createGain();
    warmGain.gain.setValueAtTime(0.0001, now);
    warmGain.gain.linearRampToValueAtTime(0.075, now + 0.003);
    warmGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

    warmOsc.connect(warmFilter);
    warmFilter.connect(warmGain);
    warmGain.connect(ctx.destination);
    warmOsc.start(now);
    warmOsc.stop(now + 0.058);

    // ชั้นที่ 3: เสียงผิวปุ่มครีมมี่ใสเบาๆ (Soft POM Stem Touch)
    const stemNoise = ctx.createBufferSource();
    stemNoise.buffer = getCrispNoiseBuffer(ctx);

    const stemFilter = ctx.createBiquadFilter();
    stemFilter.type = 'bandpass';
    stemFilter.frequency.setValueAtTime(2250 + jitter * 5, now);
    stemFilter.Q.setValueAtTime(1.4, now);

    const stemGain = ctx.createGain();
    stemGain.gain.setValueAtTime(0.0001, now);
    stemGain.gain.linearRampToValueAtTime(0.055, now + 0.002);
    stemGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.019);

    stemNoise.connect(stemFilter);
    stemFilter.connect(stemGain);
    stemGain.connect(ctx.destination);
    stemNoise.start(now);
    stemNoise.stop(now + 0.024);
  });
}

/**
 * 3. เสียงคิดตังแบบน่ารักๆ (Cute Cash Register / Coin Chime)
 * ใช้กับปุ่มบันทึก ปุ่มยืนยัน และปุ่ม ✦✦✦
 */
export function playSaveConfirmSound(): void {
  runWithAudioContext((ctx) => {
    const now = ctx.currentTime;

    // 1. สัมผัสกดปุ่มเครื่องคิดเงินเบาๆ ที่จังหวะแรก
    const clickOsc = ctx.createOscillator();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(210, now);
    clickOsc.frequency.exponentialRampToValueAtTime(105, now + 0.036);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.0001, now);
    clickGain.gain.linearRampToValueAtTime(0.11, now + 0.002);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    clickOsc.connect(clickGain);
    clickGain.connect(ctx.destination);
    clickOsc.start(now);
    clickOsc.stop(now + 0.048);

    // ฟังก์ชันช่วยสร้างโน้ตกระดิ่งเหรียญใสๆ น่ารักๆ
    const scheduleBellNote = (
      startOffset: number,
      freq: number,
      duration: number,
      volume: number
    ) => {
      const t0 = now + startOffset;

      // โน้ตหลักเสียงกระดิ่งใส
      const mainOsc = ctx.createOscillator();
      mainOsc.type = 'sine';
      mainOsc.frequency.setValueAtTime(freq, t0);

      const mainGain = ctx.createGain();
      mainGain.gain.setValueAtTime(0.0001, t0);
      mainGain.gain.linearRampToValueAtTime(volume, t0 + 0.006);
      mainGain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      mainOsc.connect(mainGain);
      mainGain.connect(ctx.destination);
      mainOsc.start(t0);
      mainOsc.stop(t0 + duration + 0.015);

      // ฮาร์โมนิกประกายกระดิ่ง (Overtone 2x) ให้ความรู้สึกเหมือนเครื่องคิดตังน่ารักๆ
      const chimeOsc = ctx.createOscillator();
      chimeOsc.type = 'sine';
      chimeOsc.frequency.setValueAtTime(freq * 2, t0);

      const chimeGain = ctx.createGain();
      chimeGain.gain.setValueAtTime(0.0001, t0);
      chimeGain.gain.linearRampToValueAtTime(volume * 0.24, t0 + 0.004);
      chimeGain.gain.exponentialRampToValueAtTime(
        0.0001,
        t0 + duration * 0.58
      );

      chimeOsc.connect(chimeGain);
      chimeGain.connect(ctx.destination);
      chimeOsc.start(t0);
      chimeOsc.stop(t0 + duration * 0.65);
    };

    // 2. เสียงกระดิ่งคิดตัง 2 โน้ตสดใส "ติ๊ง-ปิ๊ง!" (B5 -> E6)
    scheduleBellNote(0.018, 987.77, 0.145, 0.11);
    scheduleBellNote(0.095, 1318.51, 0.31, 0.125);

    // 3. เสียงกระทบเหรียญเบาๆ ปลายจังหวะที่ 2 (Sparkle Clink)
    const clinkNoise = ctx.createBufferSource();
    clinkNoise.buffer = getCrispNoiseBuffer(ctx);

    const clinkFilter = ctx.createBiquadFilter();
    clinkFilter.type = 'highpass';
    clinkFilter.frequency.setValueAtTime(4200, now + 0.095);

    const clinkGain = ctx.createGain();
    clinkGain.gain.setValueAtTime(0.0001, now + 0.095);
    clinkGain.gain.linearRampToValueAtTime(0.022, now + 0.098);
    clinkGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.118);

    clinkNoise.connect(clinkFilter);
    clinkFilter.connect(clinkGain);
    clinkGain.connect(ctx.destination);
    clinkNoise.start(now + 0.095);
    clinkNoise.stop(now + 0.124);
  });
}

/**
 * Alias รองรับไฟล์เดิมที่ import playBubbleSound / playUiTapSound (เปลี่ยนเป็น Keycap Creamy ทั้งหมด)
 */
export function playBubbleSound(): void {
  playCreamyKeycapSound();
}

export function playUiTapSound(): void {
  playCreamyKeycapSound();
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

  // ปุ่มลบหรือล้างข้อมูลให้เล่นเสียง Thock/Creamy แทนเสียงคิดตัง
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
 * เริ่มต้นระบบเสียงคลิกทั่วทั้งแอป (รองรับ Desktop, iPad และ Mobile / PWA)
 */
export function initGlobalUiSounds(): void {
  if (typeof window === 'undefined' || globalSoundsInitialized) return;
  globalSoundsInitialized = true;

  // ปลดล็อกเสียงบน iOS / iPadOS เมื่อกลับมาเปิดหน้าแอปจากพื้นหลัง
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      audioHardwarePrimed = false;
      if (audioCtx && (audioCtx.state as string) !== 'running') {
        void audioCtx.resume().catch(() => {});
      }
    }
  });

  // ปลดล็อกเสียงล่วงหน้าบนมือถือ/iPad ตั้งแต่ touchstart และบนคอมตั้งแต่ mousedown/keydown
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

  // 1. pointerdown: เล่นเสียงคีย์แคป Thock บนเครื่องคิดเลขแบบไร้ดีเลย์ทั้งคอม iPad และมือถือ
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

  // 2. click: แยกเสียง Thock (Tactile) / คิดตังน่ารักๆ (Save) / Keycap Creamy (ปุ่มและไอคอนอื่นๆ ทั้งหมด)
  document.addEventListener(
    'click',
    (event: MouseEvent) => {
      unlockAudioContext();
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

      const explicitSound = interactiveEl.getAttribute('data-sound');
      if (explicitSound === 'none') return;

      const nowMs = Date.now();
      if (nowMs - lastSoundPlayedAt < 45) return;

      if (explicitSound === 'save') {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }
      if (explicitSound === 'keycap' || explicitSound === 'thock') {
        lastSoundPlayedAt = nowMs;
        playKeycapSound('tactile');
        return;
      }
      if (explicitSound === 'creamy' || explicitSound === 'bubble') {
        lastSoundPlayedAt = nowMs;
        playCreamyKeycapSound();
        return;
      }

      // ปุ่มคีย์แคปที่ถูกกดผ่านคีย์บอร์ด (Enter / Space)
      if (interactiveEl.classList.contains('gf-mech-key')) {
        playMechKeyElementSound(interactiveEl);
        return;
      }

      // ปุ่ม Tactile (.gf-tactile-dark / .gf-tactile-light) -> เสียงคิดตังน่ารักๆ (ถ้าเป็นปุ่มบันทึก) หรือ Keycap Thock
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

      // ปุ่ม Submit / บันทึกทั่วไป -> เสียงคิดตังน่ารักๆ
      if (isSaveLikeButton(interactiveEl)) {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }

      // ปุ่มอื่นๆ ไอคอน แท็บ เมนู ลิงก์ และการ์ดที่กดได้ทั้งหมด -> เสียง Keycap Creamy
      lastSoundPlayedAt = nowMs;
      playCreamyKeycapSound();
    },
    { capture: true }
  );
}