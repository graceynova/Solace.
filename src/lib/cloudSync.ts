import { FinanceProfile, FinanceState, FinanceTransaction } from '../types/finance';
import {
  CALENDAR_COLORS_STORAGE_PREFIX,
  CalendarThemeColors,
  loadCalendarColors,
  saveCalendarColors,
} from '../utils/calendarColors';
import {
  CustomChartColorSettings,
  loadCustomChartColors,
  saveCustomChartColors,
} from '../utils/chartColors';
import { migrateDataUrlToCloudStorage } from './cloudStorage';
import {
  enqueuePendingTxOp,
  getPendingTxOpsForUser,
  loadLocalSyncMeta,
  PendingTxOperation,
  removePendingTxOps,
  saveLocalSyncMeta,
} from './localDb';
import { isSupabaseConfigured, supabase } from './supabase';

const PIE3D_STORAGE_KEY = 'grace_finance_pie3d_material_v1';
const PIE3D_COLORS_UPDATED_EVENT = 'gf-pie3d-colors-updated';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SyncedThemeColorsPayload {
  chartColors?: CustomChartColorSettings;
  calendarColorsByProfile?: Record<string, CalendarThemeColors>;
  pie3dMaterial?: Record<string, unknown> | null;
}

export type WorkspaceCloudPayload = Omit<FinanceState, 'transactions'> & {
  syncedThemeColors?: SyncedThemeColorsPayload;
};

export interface CloudBackupSummary {
  id: string;
  backupDate: string;
  txCount: number;
  createdAt: string;
}

function isValidCloudUser(userId: string | null | undefined): userId is string {
  return Boolean(
    isSupabaseConfigured &&
      supabase &&
      userId &&
      UUID_REGEX.test(userId)
  );
}

export function collectLocalThemeColors(
  profiles: FinanceProfile[]
): SyncedThemeColorsPayload {
  const calendarColorsByProfile: Record<string, CalendarThemeColors> = {};
  for (const prof of profiles) {
    calendarColorsByProfile[prof.id] = loadCalendarColors(prof.id);
  }

  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CALENDAR_COLORS_STORAGE_PREFIX)) {
        const profId = k.slice(CALENDAR_COLORS_STORAGE_PREFIX.length);
        if (profId && !calendarColorsByProfile[profId]) {
          calendarColorsByProfile[profId] = loadCalendarColors(profId);
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  let pie3dMaterial: Record<string, unknown> | null = null;
  try {
    const rawPie = localStorage.getItem(PIE3D_STORAGE_KEY);
    if (rawPie) {
      const parsed = JSON.parse(rawPie);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        pie3dMaterial = parsed as Record<string, unknown>;
      }
    }
  } catch {
    pie3dMaterial = null;
  }

  return {
    chartColors: loadCustomChartColors(),
    calendarColorsByProfile,
    pie3dMaterial,
  };
}

export function applyCloudThemeColors(
  synced: SyncedThemeColorsPayload | undefined
): void {
  if (!synced || typeof window === 'undefined') return;

  if (synced.chartColors && typeof synced.chartColors === 'object') {
    saveCustomChartColors({
      ...loadCustomChartColors(),
      ...synced.chartColors,
    });
  }

  if (
    synced.calendarColorsByProfile &&
    typeof synced.calendarColorsByProfile === 'object'
  ) {
    for (const [profileId, colors] of Object.entries(
      synced.calendarColorsByProfile
    )) {
      if (colors && typeof colors === 'object') {
        saveCalendarColors(profileId, colors);
      }
    }
  }

  if (synced.pie3dMaterial && typeof synced.pie3dMaterial === 'object') {
    try {
      window.localStorage.setItem(
        PIE3D_STORAGE_KEY,
        JSON.stringify(synced.pie3dMaterial)
      );
      window.dispatchEvent(new Event(PIE3D_COLORS_UPDATED_EVENT));
    } catch {
      // ignore storage errors
    }
  }
}

/**
 * ย้ายรูปภาพที่ยังค้างเป็น data:image/... ในโปรไฟล์/บัญชี/หมวดหมู่/รายการ ขึ้น Supabase Storage อัตโนมัติ
 * เพื่อให้ก้อนข้อมูล JSON เบาและซิงก์รูปข้ามอุปกรณ์ได้จริง
 */
export async function offloadStateImagesToStorage(
  userId: string,
  state: FinanceState
): Promise<FinanceState> {
  if (!isValidCloudUser(userId)) return state;

  let changed = false;

  const nextProfiles = await Promise.all(
    state.profiles.map(async (prof) => {
      const pAny = prof as FinanceProfile & {
        avatarUrl?: string;
        cutoutAvatarUrl?: string;
        bigFloatingAvatarUrl?: string;
      };
      let pChanged = false;
      let avatarUrl = pAny.avatarUrl;
      let cutoutAvatarUrl = pAny.cutoutAvatarUrl;
      let bigFloatingAvatarUrl = pAny.bigFloatingAvatarUrl;

      if (avatarUrl && avatarUrl.startsWith('data:image/')) {
        avatarUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: avatarUrl,
          folder: 'avatars',
          preset: 'avatar',
          fixedName: `${prof.id}_avatar`,
        });
        pChanged = true;
      }
      if (cutoutAvatarUrl && cutoutAvatarUrl.startsWith('data:image/')) {
        cutoutAvatarUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: cutoutAvatarUrl,
          folder: 'cutouts',
          preset: 'cutout',
          fixedName: `${prof.id}_cutout`,
        });
        pChanged = true;
      }
      if (
        bigFloatingAvatarUrl &&
        bigFloatingAvatarUrl.startsWith('data:image/')
      ) {
        bigFloatingAvatarUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: bigFloatingAvatarUrl,
          folder: 'big-avatars',
          preset: 'big_avatar',
          fixedName: `${prof.id}_big`,
        });
        pChanged = true;
      }

      if (pChanged) {
        changed = true;
        return {
          ...prof,
          avatarUrl,
          cutoutAvatarUrl,
          bigFloatingAvatarUrl,
        };
      }
      return prof;
    })
  );

  const nextAccounts = await Promise.all(
    state.accounts.map(async (acc) => {
      const aAny = acc as typeof acc & { artworkUrl?: string };
      let aChanged = false;
      let iconValue = acc.iconValue;
      let artworkUrl = aAny.artworkUrl;

      if (iconValue && iconValue.startsWith('data:image/')) {
        iconValue = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: iconValue,
          folder: 'icons',
          preset: 'icon',
          fixedName: `acc_${acc.id}`,
        });
        aChanged = true;
      }
      if (artworkUrl && artworkUrl.startsWith('data:image/')) {
        artworkUrl = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: artworkUrl,
          folder: 'cards',
          preset: 'card_artwork',
          fixedName: `card_${acc.id}`,
        });
        aChanged = true;
      }

      if (aChanged) {
        changed = true;
        return { ...acc, iconValue, artworkUrl };
      }
      return acc;
    })
  );

  const nextCategories = await Promise.all(
    state.categories.map(async (cat) => {
      if (cat.iconValue && cat.iconValue.startsWith('data:image/')) {
        changed = true;
        const url = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: cat.iconValue,
          folder: 'icons',
          preset: 'icon',
          fixedName: `cat_${cat.id}`,
        });
        return { ...cat, iconValue: url };
      }
      return cat;
    })
  );

  const nextSubCategories = await Promise.all(
    (state.subCategories || []).map(async (sub) => {
      if (sub.iconValue && sub.iconValue.startsWith('data:image/')) {
        changed = true;
        const url = await migrateDataUrlToCloudStorage({
          userId,
          dataUrl: sub.iconValue,
          folder: 'icons',
          preset: 'icon',
          fixedName: `sub_${sub.id}`,
        });
        return { ...sub, iconValue: url };
      }
      return sub;
    })
  );

  if (!changed) return state;

  return {
    ...state,
    profiles: nextProfiles,
    accounts: nextAccounts,
    categories: nextCategories,
    subCategories: nextSubCategories,
  };
}

/**
 * บันทึกเฉพาะ Workspace (โปรไฟล์, บัญชี, หมวดหมู่, งบ, หนี้, ประกัน, สีกราฟ/ปฏิทิน) ขึ้นตาราง finance_workspace
 * ขนาดเล็กเพียง ~10-30 KB ไม่ติด statement timeout
 */
export async function pushWorkspaceToCloud(
  userId: string,
  state: FinanceState,
  updatedAtIso = new Date().toISOString()
): Promise<{ ok: boolean; error?: string; updatedAt: string }> {
  if (!isValidCloudUser(userId) || !supabase) {
    return { ok: false, error: 'Not signed in to Supabase', updatedAt: updatedAtIso };
  }

  const cleanState = await offloadStateImagesToStorage(userId, state);
  const { transactions: _omitTx, ...workspaceOnly } = cleanState;

  const payload: WorkspaceCloudPayload = {
    ...workspaceOnly,
    syncedThemeColors: collectLocalThemeColors(cleanState.profiles),
  };

  const { error } = await supabase.from('finance_workspace').upsert(
    {
      user_id: userId,
      payload,
      updated_at: updatedAtIso,
    },
    { onConflict: 'user_id' }
  );

  if (error) {
    return { ok: false, error: error.message, updatedAt: updatedAtIso };
  }

  const meta = await loadLocalSyncMeta(userId);
  await saveLocalSyncMeta({
    ...meta,
    workspaceUpdatedAt: updatedAtIso,
  });

  return { ok: true, updatedAt: updatedAtIso };
}

/**
 * บันทึก/อัปเดตรายการธุรกรรม 1 แถว (เก็บลงคิว IndexedDB ทันที + ส่งขึ้น finance_transactions)
 */
export async function syncTransactionUpsert(
  userId: string | null | undefined,
  tx: FinanceTransaction
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: true };

  // 1. บันทึกลงคิว IndexedDB ทันที (ต่อให้ปิดแอปหรือเน็ตหลุด รายการนี้ก็ไม่หาย)
  await enqueuePendingTxOp(userId, 'upsert', tx);

  if (!isValidCloudUser(userId) || !supabase) {
    return { ok: true };
  }

  try {
    let txToSend = tx;
    if (
      Array.isArray(tx.receiptImages) &&
      tx.receiptImages.some((img) => img.startsWith('data:image/'))
    ) {
      const migratedReceipts = await Promise.all(
        tx.receiptImages.map((img, idx) =>
          img.startsWith('data:image/')
            ? migrateDataUrlToCloudStorage({
                userId,
                dataUrl: img,
                folder: 'receipts',
                preset: 'receipt',
                fixedName: `rcp_${tx.id}_${idx}`,
              })
            : Promise.resolve(img)
        )
      );
      txToSend = { ...tx, receiptImages: migratedReceipts };
    }

    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('finance_transactions').upsert(
      {
        user_id: userId,
        id: txToSend.id,
        profile_id: txToSend.profileId,
        tx_date: txToSend.date,
        tx_type: txToSend.type,
        payload: txToSend,
        deleted_at: null,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,id' }
    );

    if (error) {
      return { ok: false, error: error.message };
    }

    await removePendingTxOps([`${userId}::${tx.id}`]);
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to sync transaction',
    };
  }
}

/**
 * ลบรายการธุรกรรม 1 แถว (Soft-delete บน Cloud เพื่อให้เครื่องอื่นรับรู้การลบด้วย)
 */
export async function syncTransactionDelete(
  userId: string | null | undefined,
  txId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: true };

  await enqueuePendingTxOp(userId, 'delete', txId);

  if (!isValidCloudUser(userId) || !supabase) {
    return { ok: true };
  }

  try {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('finance_transactions')
      .update({
        deleted_at: nowIso,
        updated_at: nowIso,
      })
      .eq('user_id', userId)
      .eq('id', txId);

    if (error) {
      return { ok: false, error: error.message };
    }

    await removePendingTxOps([`${userId}::${txId}`]);
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to delete transaction',
    };
  }
}

/**
 * ส่งรายการที่ค้างอยู่ในคิว IndexedDB ขึ้น Cloud ให้ครบ (ทำทีละชุดเล็ก 50 รายการ ป้องกัน timeout)
 */
export async function flushPendingTxOps(
  userId: string
): Promise<{ ok: boolean; flushedCount: number; error?: string }> {
  if (!isValidCloudUser(userId) || !supabase) {
    return { ok: true, flushedCount: 0 };
  }

  const pending = await getPendingTxOpsForUser(userId);
  if (pending.length === 0) {
    return { ok: true, flushedCount: 0 };
  }

  const upserts = pending.filter((p) => p.op === 'upsert' && p.tx);
  const deletes = pending.filter((p) => p.op === 'delete');
  const clearedKeys: string[] = [];

  // แบ่งส่งทีละ 50 แถว
  for (let i = 0; i < upserts.length; i += 50) {
    const chunk = upserts.slice(i, i + 50);
    const nowIso = new Date().toISOString();
    const rows = chunk.map((item) => ({
      user_id: userId,
      id: item.tx!.id,
      profile_id: item.tx!.profileId,
      tx_date: item.tx!.date,
      tx_type: item.tx!.type,
      payload: item.tx!,
      deleted_at: null,
      updated_at: nowIso,
    }));

    const { error } = await supabase
      .from('finance_transactions')
      .upsert(rows, { onConflict: 'user_id,id' });

    if (error) {
      if (clearedKeys.length > 0) await removePendingTxOps(clearedKeys);
      return {
        ok: false,
        flushedCount: clearedKeys.length,
        error: error.message,
      };
    }

    for (const item of chunk) {
      clearedKeys.push(item.key);
    }
  }

  for (const delItem of deletes) {
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('finance_transactions')
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .eq('user_id', userId)
      .eq('id', delItem.txId);

    if (error) {
      if (clearedKeys.length > 0) await removePendingTxOps(clearedKeys);
      return {
        ok: false,
        flushedCount: clearedKeys.length,
        error: error.message,
      };
    }
    clearedKeys.push(delItem.key);
  }

  await removePendingTxOps(clearedKeys);
  return { ok: true, flushedCount: clearedKeys.length };
}

/**
 * ดึงธุรกรรมทั้งหมดจากตาราง finance_transactions (รองรับข้อมูลหลักหมื่นรายการด้วยการดึงทีละ 1,000 แถว)
 */
export async function fetchAllCloudTransactions(
  userId: string
): Promise<{
  ok: boolean;
  transactions: FinanceTransaction[];
  deletedIds: Set<string>;
  error?: string;
}> {
  if (!isValidCloudUser(userId) || !supabase) {
    return { ok: false, transactions: [], deletedIds: new Set() };
  }

  const allActive: FinanceTransaction[] = [];
  const deletedIds = new Set<string>();
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('finance_transactions')
      .select('id, payload, deleted_at')
      .eq('user_id', userId)
      .order('tx_date', { ascending: false })
      .range(from, from + pageSize - 1);

    if (error) {
      return {
        ok: false,
        transactions: allActive,
        deletedIds,
        error: error.message,
      };
    }

    const rows = data || [];
    for (const row of rows) {
      if (row.deleted_at) {
        deletedIds.add(String(row.id));
      } else if (row.payload && typeof row.payload === 'object') {
        allActive.push(row.payload as FinanceTransaction);
      }
    }

    if (rows.length < pageSize) break;
    from += pageSize;
  }

  return { ok: true, transactions: allActive, deletedIds };
}

/**
 * นำรายการที่ยังค้างอยู่ในคิวเครื่อง (Pending Ops) มาผสานทับข้อมูลที่ดึงมาจาก Cloud
 * ทำให้การกดรีเฟรชหน้าจอไม่มีทางทำรายการที่เพิ่งเพิ่มใหม่หายไป
 */
export function applyPendingOpsOverTransactions(
  baseTransactions: FinanceTransaction[],
  pendingOps: PendingTxOperation[]
): FinanceTransaction[] {
  if (pendingOps.length === 0) return baseTransactions;

  const map = new Map<string, FinanceTransaction>();
  for (const tx of baseTransactions) {
    map.set(tx.id, tx);
  }

  for (const op of pendingOps) {
    if (op.op === 'delete') {
      map.delete(op.txId);
    } else if (op.op === 'upsert' && op.tx) {
      map.set(op.txId, op.tx);
    }
  }

  return Array.from(map.values()).sort((a, b) => {
    const dateCmp = (b.date || '').localeCompare(a.date || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

/**
 * ดึงข้อมูลเก่าจากตารางเดิม (grace_finance_states / user_finance_states) กรณีเพิ่งอัปเกรดระบบครั้งแรก
 */
export async function fetchLegacyMonolithicState(
  userId: string
): Promise<FinanceState | null> {
  if (!isValidCloudUser(userId) || !supabase) return null;

  const tables: Array<{
    table: 'grace_finance_states' | 'user_finance_states';
    col: 'payload' | 'state_json';
  }> = [
    { table: 'grace_finance_states', col: 'payload' },
    { table: 'user_finance_states', col: 'state_json' },
  ];

  for (const item of tables) {
    const { data, error } = await supabase
      .from(item.table)
      .select(item.col)
      .eq('user_id', userId)
      .maybeSingle();

    if (!error && data) {
      const payload = (data as Record<string, unknown>)[item.col] as
        | FinanceState
        | undefined;
      if (
        payload &&
        Array.isArray(payload.profiles) &&
        payload.profiles.length > 0
      ) {
        return payload;
      }
    }
  }

  return null;
}

/**
 * บันทึก Auto Backup รายวันลงตาราง finance_backups (เก็บย้อนหลัง 7 วันอัตโนมัติ)
 */
export async function ensureDailyCloudBackup(
  userId: string,
  state: FinanceState,
  todayIso: string
): Promise<void> {
  if (!isValidCloudUser(userId) || !supabase) return;

  const meta = await loadLocalSyncMeta(userId);
  if (meta.lastBackupDate === todayIso) return;

  // ไม่สำรองทับหากเป็นข้อมูลเริ่มต้นที่ยังไม่มีรายการจริง
  if (!state.transactions || state.transactions.length === 0) return;

  const { transactions, ...workspaceOnly } = state;
  const { error } = await supabase.from('finance_backups').upsert(
    {
      user_id: userId,
      backup_date: todayIso,
      tx_count: transactions.length,
      workspace_payload: workspaceOnly,
      transactions_payload: transactions,
    },
    { onConflict: 'user_id,backup_date' }
  );

  if (error) return;

  await saveLocalSyncMeta({
    ...meta,
    lastBackupDate: todayIso,
  });

  // ลบ Backup ที่เก่าเกิน 7 วันล่าสุดออกอัตโนมัติเพื่อประหยัดพื้นที่
  const { data: oldRows } = await supabase
    .from('finance_backups')
    .select('id, backup_date')
    .eq('user_id', userId)
    .order('backup_date', { ascending: false });

  if (oldRows && oldRows.length > 7) {
    const idsToDelete = oldRows.slice(7).map((r) => r.id);
    await supabase.from('finance_backups').delete().in('id', idsToDelete);
  }
}

export async function listCloudBackups(
  userId: string
): Promise<CloudBackupSummary[]> {
  if (!isValidCloudUser(userId) || !supabase) return [];

  const { data, error } = await supabase
    .from('finance_backups')
    .select('id, backup_date, tx_count, created_at')
    .eq('user_id', userId)
    .order('backup_date', { ascending: false })
    .limit(7);

  if (error || !data) return [];

  return data.map((row) => ({
    id: String(row.id),
    backupDate: String(row.backup_date),
    txCount: Number(row.tx_count) || 0,
    createdAt: String(row.created_at),
  }));
}

export async function restoreCloudBackup(
  userId: string,
  backupId: string
): Promise<FinanceState | null> {
  if (!isValidCloudUser(userId) || !supabase) return null;

  const { data, error } = await supabase
    .from('finance_backups')
    .select('workspace_payload, transactions_payload')
    .eq('user_id', userId)
    .eq('id', backupId)
    .maybeSingle();

  if (error || !data) return null;

  const ws = (data.workspace_payload || {}) as Partial<FinanceState>;
  const txs = Array.isArray(data.transactions_payload)
    ? (data.transactions_payload as FinanceTransaction[])
    : [];

  if (!Array.isArray(ws.profiles) || ws.profiles.length === 0) {
    return null;
  }

  return {
    ...(ws as FinanceState),
    transactions: txs,
  };
}