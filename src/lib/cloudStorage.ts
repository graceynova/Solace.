import {
  compressImageDataUrl,
  compressImageFile,
  ImageCompressPreset,
} from '../utils/imageCompress';
import { isSupabaseConfigured, supabase } from './supabase';

export type MediaFolder =
  | 'avatars'
  | 'cutouts'
  | 'big-avatars'
  | 'icons'
  | 'cards'
  | 'receipts';

const MEDIA_BUCKET = 'finance-media';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeFileSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'item';
}

/**
 * บีบอัดรูปภาพตาม Preset แล้วอัปโหลดขึ้น Supabase Storage (finance-media)
 * คืนค่าเป็น Public URL สั้นๆ เพื่อให้ซิงก์ข้ามคอม-iPad-มือถือได้จริงและไม่กินพื้นที่ฐานข้อมูล
 * (หากออฟไลน์หรือยังไม่ได้ล็อกอิน จะคืนค่าเป็น dataUrl ที่บีบอัดแล้วแทน)
 */
export async function uploadCompressedMediaFile(params: {
  userId: string | null | undefined;
  file: File | Blob;
  folder: MediaFolder;
  preset: ImageCompressPreset;
  fixedName?: string;
}): Promise<{ url: string; isCloudUrl: boolean; byteSize: number }> {
  const compressed = await compressImageFile(params.file, params.preset);

  const userId = params.userId || '';
  if (
    !isSupabaseConfigured ||
    !supabase ||
    !userId ||
    !UUID_REGEX.test(userId)
  ) {
    return {
      url: compressed.dataUrl,
      isCloudUrl: false,
      byteSize: compressed.byteSize,
    };
  }

  try {
    const baseName = params.fixedName
      ? sanitizeFileSegment(params.fixedName)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const storagePath = `${userId}/${params.folder}/${baseName}.${compressed.extension}`;

    const { error: uploadError } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(storagePath, compressed.blob, {
        contentType: compressed.mimeType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      return {
        url: compressed.dataUrl,
        isCloudUrl: false,
        byteSize: compressed.byteSize,
      };
    }

    const { data: pubData } = supabase.storage
      .from(MEDIA_BUCKET)
      .getPublicUrl(storagePath);

    if (pubData?.publicUrl) {
      // เพิ่ม cache-buster เล็กน้อยเมื่อเขียนทับชื่อไฟล์เดิม เพื่อให้รูปใหม่อัปเดตทันทีทุกเครื่อง
      const finalUrl = params.fixedName
        ? `${pubData.publicUrl}?v=${Date.now()}`
        : pubData.publicUrl;
      return {
        url: finalUrl,
        isCloudUrl: true,
        byteSize: compressed.byteSize,
      };
    }
  } catch {
    // fallback to compressed dataUrl if network fails
  }

  return {
    url: compressed.dataUrl,
    isCloudUrl: false,
    byteSize: compressed.byteSize,
  };
}

/**
 * แปลงรูปเก่าที่ค้างอยู่เป็น data:image/... ให้บีบอัดและย้ายขึ้น Supabase Storage อัตโนมัติ
 */
export async function migrateDataUrlToCloudStorage(params: {
  userId: string | null | undefined;
  dataUrl: string;
  folder: MediaFolder;
  preset: ImageCompressPreset;
  fixedName?: string;
}): Promise<string> {
  const raw = (params.dataUrl || '').trim();
  if (!raw || !raw.startsWith('data:image/')) {
    return raw;
  }

  const userId = params.userId || '';
  if (
    !isSupabaseConfigured ||
    !supabase ||
    !userId ||
    !UUID_REGEX.test(userId)
  ) {
    const compressed = await compressImageDataUrl(raw, params.preset);
    return compressed.dataUrl;
  }

  try {
    const compressed = await compressImageDataUrl(raw, params.preset);
    const baseName = params.fixedName
      ? sanitizeFileSegment(params.fixedName)
      : `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const storagePath = `${userId}/${params.folder}/${baseName}.${compressed.extension}`;

    const { error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(storagePath, compressed.blob, {
        contentType: compressed.mimeType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (error) {
      return compressed.dataUrl;
    }

    const { data: pubData } = supabase.storage
      .from(MEDIA_BUCKET)
      .getPublicUrl(storagePath);

    if (pubData?.publicUrl) {
      return params.fixedName
        ? `${pubData.publicUrl}?v=${Date.now()}`
        : pubData.publicUrl;
    }
    return compressed.dataUrl;
  } catch {
    return raw;
  }
}