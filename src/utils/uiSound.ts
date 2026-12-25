const SOUND_ENABLED_STORAGE_KEY = 'silkysolace_ui_sound_enabled_v1';

let audioCtx: AudioContext | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
let thockImpulseBuffer: AudioBuffer | null = null;
let popImpulseBuffer: AudioBuffer | null = null;
let latchNoiseBuffer: AudioBuffer | null = null;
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
      masterCompressor = null;
      audioHardwarePrimed = false;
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
    comp.threshold.setValueAtTime(-14, ctx.currentTime);
    comp.knee.setValueAtTime(18, ctx.currentTime);
    comp.ratio.setValueAtTime(4, ctx.currentTime);
    comp.attack.setValueAtTime(0.002, ctx.currentTime);
    comp.release.setValueAtTime(0.08, ctx.currentTime);
    comp.connect(ctx.destination);
    masterCompressor = comp;
    return comp;
  } catch {
    return ctx.destination;
  }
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

    // เล่นเฟรมเงียบ 1 เฟรมเพื่อปลุกฮาร์ดแวร์เสียงของ iPhone / iPad ในการแตะครั้งแรก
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

function runWithAudioContext(
  render: (ctx: AudioContext, dest: AudioNode) => void
): void {
  if (!isUiSoundEnabled()) return;
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;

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

function getThockImpulseBuffer(ctx: AudioContext): AudioBuffer {
  if (thockImpulseBuffer && thockImpulseBuffer.sampleRate === ctx.sampleRate) {
    return thockImpulseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.044);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate;
    const attack = Math.min(1, t / 0.0008);
    const env = Math.exp(-t / 0.0068) * attack;
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  thockImpulseBuffer = buffer;
  return buffer;
}

function getPopImpulseBuffer(ctx: AudioContext): AudioBuffer {
  if (popImpulseBuffer && popImpulseBuffer.sampleRate === ctx.sampleRate) {
    return popImpulseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.028);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const t = i / ctx.sampleRate;
    const attack = Math.min(1, t / 0.0005);
    const env = Math.exp(-t / 0.0038) * attack;
    channel[i] = (Math.random() * 2 - 1) * env;
  }
  popImpulseBuffer = buffer;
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

/**
 * 1. เสียง Ruby Thock (อ้างอิงจากคลิป Ruby Thock)
 * ทุ้ม แห้ง แน่น ก้องโพรงคีย์แคปแบบไม้/เซรามิก สั้นกระชับ
 * ใช้กับ Mini Calculator, Transaction Keypad และปุ่ม Tactile
 */
export function playRubyThockSound(
  variant: KeycapSoundVariant = 'number'
): void {
  runWithAudioContext((ctx, dest) => {
    const now = ctx.currentTime;
    const pitchScale =
      variant === 'delete'
        ? 0.84
        : variant === 'tactile'
          ? 0.94
          : variant === 'op'
            ? 1.07
            : variant === 'confirm'
              ? 1.02
              : 1.0;
    const jitter = 0.965 + Math.random() * 0.07;
    const scale = pitchScale * jitter;

    // 1. จังหวะกดหลัก: เสียงโพรงคีย์แคปทุ้มแห้ง (Dry Woody/Ceramic Knock ~780 Hz)
    const knockSrc = ctx.createBufferSource();
    knockSrc.buffer = getThockImpulseBuffer(ctx);

    const knockBand = ctx.createBiquadFilter();
    knockBand.type = 'bandpass';
    knockBand.frequency.setValueAtTime(810 * scale, now);
    knockBand.Q.setValueAtTime(3.6, now);

    const knockGain = ctx.createGain();
    knockGain.gain.setValueAtTime(0.0001, now);
    knockGain.gain.linearRampToValueAtTime(0.36, now + 0.0014);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

    knockSrc.connect(knockBand);
    knockBand.connect(knockGain);
    knockGain.connect(dest);
    knockSrc.start(now);
    knockSrc.stop(now + 0.038);

    // 2. เสียงเคสคีย์บอร์ดทุ้มต่ำ (Hollow Case Thock ~310 Hz)
    const caseSrc = ctx.createBufferSource();
    caseSrc.buffer = getThockImpulseBuffer(ctx);

    const caseBand = ctx.createBiquadFilter();
    caseBand.type = 'bandpass';
    caseBand.frequency.setValueAtTime(320 * scale, now);
    caseBand.Q.setValueAtTime(2.8, now);

    const caseGain = ctx.createGain();
    caseGain.gain.setValueAtTime(0.0001, now);
    caseGain.gain.linearRampToValueAtTime(0.34, now + 0.002);
    caseGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    caseSrc.connect(caseBand);
    caseBand.connect(caseGain);
    caseGain.connect(dest);
    caseSrc.start(now);
    caseSrc.stop(now + 0.046);

    // 3. ขอบคมสั้นๆ จากก้านสวิตช์กระทบฐาน (Crisp Stem Bottom-Out ~2350 Hz)
    const edgeSrc = ctx.createBufferSource();
    edgeSrc.buffer = getPopImpulseBuffer(ctx);

    const edgeBand = ctx.createBiquadFilter();
    edgeBand.type = 'bandpass';
    edgeBand.frequency.setValueAtTime(2350 * scale, now);
    edgeBand.Q.setValueAtTime(1.5, now);

    const edgeGain = ctx.createGain();
    edgeGain.gain.setValueAtTime(0.0001, now);
    edgeGain.gain.linearRampToValueAtTime(0.11, now + 0.0009);
    edgeGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.013);

    edgeSrc.connect(edgeBand);
    edgeBand.connect(edgeGain);
    edgeGain.connect(dest);
    edgeSrc.start(now);
    edgeSrc.stop(now + 0.018);

    // 4. น้ำหนักฐานทุ้มสั้นมาก (Micro-Thump ให้ได้ยินความทุ้มชัดบนลำโพงมือถือ/iPad)
    const thumpOsc = ctx.createOscillator();
    thumpOsc.type = 'triangle';
    thumpOsc.frequency.setValueAtTime(178 * scale, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(80 * scale, now + 0.028);

    const thumpLp = ctx.createBiquadFilter();
    thumpLp.type = 'lowpass';
    thumpLp.frequency.setValueAtTime(420, now);

    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.0001, now);
    thumpGain.gain.linearRampToValueAtTime(0.165, now + 0.0018);
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);

    thumpOsc.connect(thumpLp);
    thumpLp.connect(thumpGain);
    thumpGain.connect(dest);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.042);

    // 5. เสียงก้านปุ่มดีดกลับเบาๆ (Subtle Switch Upstroke ~13ms หลังลงสุด)
    const upTime = now + 0.013;
    const upSrc = ctx.createBufferSource();
    upSrc.buffer = getPopImpulseBuffer(ctx);

    const upBand = ctx.createBiquadFilter();
    upBand.type = 'bandpass';
    upBand.frequency.setValueAtTime(1240 * scale, upTime);
    upBand.Q.setValueAtTime(2.6, upTime);

    const upGain = ctx.createGain();
    upGain.gain.setValueAtTime(0.0001, upTime);
    upGain.gain.linearRampToValueAtTime(0.07, upTime + 0.0012);
    upGain.gain.exponentialRampToValueAtTime(0.0001, upTime + 0.015);

    upSrc.connect(upBand);
    upBand.connect(upGain);
    upGain.connect(dest);
    upSrc.start(upTime);
    upSrc.stop(upTime + 0.02);
  });
}

/**
 * 2. เสียง Alpine Pop (อ้างอิงจากคลิป Alpine Pop)
 * ป๊อปมาร์เบิลใส เบา เด้ง คมกระชับแบบสวิตช์ PE-Foam
 * ใช้กับปุ่มอื่นๆ ทุกปุ่มในแอป ไอคอน แท็บ เมนู และการ์ดที่กดได้
 */
export function playAlpinePopSound(): void {
  runWithAudioContext((ctx, dest) => {
    const now = ctx.currentTime;
    const jitter = 0.94 + Math.random() * 0.12;

    // 1. แกนเสียงมาร์เบิลป๊อป (Marbly PE-Foam Pop Resonance ~1260 Hz)
    const popSrc = ctx.createBufferSource();
    popSrc.buffer = getPopImpulseBuffer(ctx);

    const popBand = ctx.createBiquadFilter();
    popBand.type = 'bandpass';
    popBand.frequency.setValueAtTime(1260 * jitter, now);
    popBand.Q.setValueAtTime(4.4, now);

    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, now);
    popGain.gain.linearRampToValueAtTime(0.28, now + 0.001);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.021);

    popSrc.connect(popBand);
    popBand.connect(popGain);
    popGain.connect(dest);
    popSrc.start(now);
    popSrc.stop(now + 0.026);

    // 2. เสียงป๊อปโปร่งคมด้านบน (Crisp Alpine Snap ~2750 Hz)
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = getPopImpulseBuffer(ctx);

    const snapBand = ctx.createBiquadFilter();
    snapBand.type = 'bandpass';
    snapBand.frequency.setValueAtTime(2750 * jitter, now);
    snapBand.Q.setValueAtTime(2.5, now);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.0001, now);
    snapGain.gain.linearRampToValueAtTime(0.145, now + 0.0008);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.015);

    snapSrc.connect(snapBand);
    snapBand.connect(snapGain);
    snapGain.connect(dest);
    snapSrc.start(now);
    snapSrc.stop(now + 0.019);

    // 3. เนื้อเสียงป๊อปเด้งสั้นมาก (Tight Marbly Pop Transient 740 -> 410 Hz ใน 16ms)
    const pingOsc = ctx.createOscillator();
    pingOsc.type = 'sine';
    pingOsc.frequency.setValueAtTime(740 * jitter, now);
    pingOsc.frequency.exponentialRampToValueAtTime(410 * jitter, now + 0.016);

    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(0.0001, now);
    pingGain.gain.linearRampToValueAtTime(0.068, now + 0.0012);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

    pingOsc.connect(pingGain);
    pingGain.connect(dest);
    pingOsc.start(now);
    pingOsc.stop(now + 0.026);

    // 4. จังหวะปลายนิ้วดีดขึ้นเบาๆ (Light Crisp Release ~9ms)
    const relTime = now + 0.009;
    const relSrc = ctx.createBufferSource();
    relSrc.buffer = getPopImpulseBuffer(ctx);

    const relBand = ctx.createBiquadFilter();
    relBand.type = 'bandpass';
    relBand.frequency.setValueAtTime(3850 * jitter, relTime);
    relBand.Q.setValueAtTime(1.8, relTime);

    const relGain = ctx.createGain();
    relGain.gain.setValueAtTime(0.0001, relTime);
    relGain.gain.linearRampToValueAtTime(0.042, relTime + 0.0008);
    relGain.gain.exponentialRampToValueAtTime(0.0001, relTime + 0.011);

    relSrc.connect(relBand);
    relBand.connect(relGain);
    relGain.connect(dest);
    relSrc.start(relTime);
    relSrc.stop(relTime + 0.015);
  });
}

/**
 * 3. เสียง Cash Register แบบเบาๆ นุ่มละมุน
 * ลิ้นชักเครื่องคิดเงินกลไกเบาๆ ("กึ๊ก-กริ๊ก") + กระดิ่งทองเหลืองใสๆ ละมุนหู ("ติ๊ง~")
 * ใช้กับปุ่มบันทึกเงิน, ปุ่ม Save / Confirm และปุ่ม ✦✦✦
 */
export function playSaveConfirmSound(): void {
  runWithAudioContext((ctx, dest) => {
    const now = ctx.currentTime;

    // 1. เสียงกลไกลิ้นชักคิดเงินเปิดเบาๆ 2 จังหวะ (Soft Mechanical Drawer "ka-chk")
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

    // 2. เสียงกระดิ่ง Cash Register ทองเหลืองแบบเบาๆ นุ่มใส (Soft Vintage Register Bell)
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

    // โน้ตกระดิ่งหลัก (F#6 / ~1480 Hz) + ฮาร์โมนิกโลหะระฆังนุ่มๆ ที่เบาลงตามธรรมชาติ
    scheduleBellPartial(1479.98, 0.062, 0.36); // เสียงกระดิ่งหลักนุ่มๆ
    scheduleBellPartial(2959.96, 0.024, 0.24); // ประกายใส 2x
    scheduleBellPartial(4080.0, 0.011, 0.14); // สีสันโลหะระฆัง ~2.76x (เอกลักษณ์กระดิ่งเครื่องคิดเงิน)
    scheduleBellPartial(1975.53, 0.032, 0.26, 0.068); // โน้ตหางใสเบาๆ (B6) เพิ่มความน่ารักละมุน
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

  // ปุ่มลบ ล้าง หรือยกเลิก ไม่เล่นเสียง Cash Register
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

  // กู้คืนเสียงบน iOS / iPadOS เมื่อกลับมาเปิดหน้าแอป PWA จากพื้นหลัง
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      audioHardwarePrimed = false;
      if (audioCtx && (audioCtx.state as string) !== 'running') {
        void audioCtx.resume().catch(() => {});
      }
    }
  });

  // ปลดล็อกเสียงล่วงหน้าบนมือถือ/iPad และคอมพิวเตอร์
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

  // 1. pointerdown: เล่นเสียง Ruby Thock บนปุ่มเครื่องคิดเลขแบบไร้ดีเลย์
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

  // 2. click: แยกเสียง Ruby Thock (Tactile) / Cash Register เบาๆ (Save) / Alpine Pop (ปุ่มอื่นๆ ทั้งหมด)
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

      // ปุ่มคีย์แคปที่ถูกกดผ่านคีย์บอร์ด (Enter / Space)
      if (interactiveEl.classList.contains('gf-mech-key')) {
        playMechKeyElementSound(interactiveEl);
        return;
      }

      // ปุ่ม Tactile (.gf-tactile-dark / .gf-tactile-light) -> Cash Register เบาๆ (ถ้าเป็นปุ่มบันทึก) หรือ Ruby Thock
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

      // ปุ่ม Submit / บันทึกทั่วไป -> Cash Register เบาๆ
      if (isSaveLikeButton(interactiveEl)) {
        lastSoundPlayedAt = nowMs;
        playSaveConfirmSound();
        return;
      }

      // ปุ่มอื่นๆ ทุกปุ่ม ไอคอน แท็บ เมนู ลิงก์ และการ์ดที่กดได้ -> Alpine Pop
      lastSoundPlayedAt = nowMs;
      playAlpinePopSound();
    },
    { capture: true }
  );
}