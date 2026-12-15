export type ImageCompressPreset =
  | 'icon'
  | 'avatar'
  | 'cutout'
  | 'big_avatar'
  | 'card_artwork'
  | 'receipt';

export interface CompressedImageResult {
  blob: Blob;
  dataUrl: string;
  mimeType: string;
  extension: 'webp' | 'png' | 'jpg';
  width: number;
  height: number;
  byteSize: number;
}

interface PresetSpec {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  preserveTransparency: boolean;
}

const PRESET_SPECS: Record<ImageCompressPreset, PresetSpec> = {
  icon: {
    maxWidth: 160,
    maxHeight: 160,
    quality: 0.85,
    preserveTransparency: true,
  },
  avatar: {
    maxWidth: 256,
    maxHeight: 256,
    quality: 0.84,
    preserveTransparency: false,
  },
  cutout: {
    maxWidth: 320,
    maxHeight: 320,
    quality: 0.86,
    preserveTransparency: true,
  },
  big_avatar: {
    maxWidth: 640,
    maxHeight: 640,
    quality: 0.86,
    preserveTransparency: true,
  },
  card_artwork: {
    maxWidth: 720,
    maxHeight: 460,
    quality: 0.84,
    preserveTransparency: false,
  },
  receipt: {
    maxWidth: 1200,
    maxHeight: 1200,
    quality: 0.82,
    preserveTransparency: false,
  },
};

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to convert blob to data URL'));
      }
    };
    reader.onerror = () => reject(reader.error || new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const parts = dataUrl.split(',');
  const header = parts[0] || '';
  const base64Body = parts[1] || '';
  const mimeMatch = header.match(/data:([^;]+);base64/i);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

  const binary = window.atob(base64Body);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function loadHtmlImageFromUrl(objectUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image'));
    img.src = objectUrl;
  });
}

function detectCanvasHasAlpha(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): boolean {
  try {
    const imgData = ctx.getImageData(0, 0, width, height).data;
    // สุ่มตรวจพิกเซลแบบก้าวกระโดดเพื่อความเร็วสูง
    const step = Math.max(4, Math.floor((width * height) / 4000) * 4);
    for (let i = 3; i < imgData.length; i += step) {
      if (imgData[i] < 250) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * ย่อความละเอียดและบีบอัดไฟล์รูปภาพอัตโนมัติตาม Preset ที่กำหนด
 * - คงพื้นหลังใส 100% หากเป็นรูปไดคัท / PNG โปร่งใส
 * - แปลงเป็น WebP หรือ JPEG ขนาดเบาสำหรับภาพทั่วไป
 */
export async function compressImageFile(
  file: File | Blob,
  preset: ImageCompressPreset
): Promise<CompressedImageResult> {
  const spec = PRESET_SPECS[preset];
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await loadHtmlImageFromUrl(objectUrl);
    const srcW = img.naturalWidth || img.width || spec.maxWidth;
    const srcH = img.naturalHeight || img.height || spec.maxHeight;

    const scale = Math.min(
      1,
      spec.maxWidth / Math.max(1, srcW),
      spec.maxHeight / Math.max(1, srcH)
    );
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      const fallbackDataUrl = await blobToDataUrl(file);
      return {
        blob: file,
        dataUrl: fallbackDataUrl,
        mimeType: file.type || 'image/png',
        extension: 'png',
        width: srcW,
        height: srcH,
        byteSize: file.size,
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const hasTransparency =
      spec.preserveTransparency && detectCanvasHasAlpha(ctx, targetW, targetH);

    let outBlob: Blob | null = null;
    let outMime = 'image/webp';
    let outExt: 'webp' | 'png' | 'jpg' = 'webp';

    if (hasTransparency) {
      // ลองบีบอัดเป็น WebP แบบโปร่งใสก่อน (ไฟล์เล็กกว่า PNG มากและรองรับบน Safari/Chrome รุ่นใหม่ทั้งหมด)
      outBlob = await canvasToBlobAsync(canvas, 'image/webp', spec.quality);
      if (outBlob && outBlob.type === 'image/webp') {
        outMime = 'image/webp';
        outExt = 'webp';
      } else {
        outBlob = await canvasToBlobAsync(canvas, 'image/png', 1);
        outMime = 'image/png';
        outExt = 'png';
      }
    } else {
      // ถ้าไม่ต้องการพื้นหลังใส ให้เติมพื้นขาวกันขอบดำแล้วบีบอัดเป็น WebP / JPEG
      if (!spec.preserveTransparency) {
        const opaqueCanvas = document.createElement('canvas');
        opaqueCanvas.width = targetW;
        opaqueCanvas.height = targetH;
        const oCtx = opaqueCanvas.getContext('2d');
        if (oCtx) {
          oCtx.fillStyle = '#FFFFFF';
          oCtx.fillRect(0, 0, targetW, targetH);
          oCtx.drawImage(canvas, 0, 0);
          outBlob = await canvasToBlobAsync(
            opaqueCanvas,
            'image/webp',
            spec.quality
          );
          if (!outBlob || outBlob.type !== 'image/webp') {
            outBlob = await canvasToBlobAsync(
              opaqueCanvas,
              'image/jpeg',
              spec.quality
            );
            outMime = 'image/jpeg';
            outExt = 'jpg';
          }
        }
      }

      if (!outBlob) {
        outBlob = await canvasToBlobAsync(canvas, 'image/webp', spec.quality);
        if (!outBlob || outBlob.type !== 'image/webp') {
          outBlob = await canvasToBlobAsync(canvas, 'image/jpeg', spec.quality);
          outMime = 'image/jpeg';
          outExt = 'jpg';
        }
      }
    }

    const finalBlob = outBlob || file;
    const finalDataUrl = await blobToDataUrl(finalBlob);

    return {
      blob: finalBlob,
      dataUrl: finalDataUrl,
      mimeType: outMime,
      extension: outExt,
      width: targetW,
      height: targetH,
      byteSize: finalBlob.size,
    };
  } catch {
    const fallbackDataUrl = await blobToDataUrl(file);
    return {
      blob: file,
      dataUrl: fallbackDataUrl,
      mimeType: file.type || 'image/png',
      extension: 'png',
      width: spec.maxWidth,
      height: spec.maxHeight,
      byteSize: file.size,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function compressImageDataUrl(
  dataUrl: string,
  preset: ImageCompressPreset
): Promise<CompressedImageResult> {
  const blob = dataUrlToBlob(dataUrl);
  return compressImageFile(blob, preset);
}