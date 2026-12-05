// 離線佇列：手機在地下室沒訊號時，記錄和照片先存在手機裡，有網路再自動上傳
import { get, set } from 'idb-keyval';
import { useEffect, useState } from 'react';
import { supabase } from './supabase';

const KEY = 'pending-ops';
const FKEY = 'failed-ops';
let ops = null;
let failed = null;
let flushing = false;
let lastError = '';
const listeners = new Set();

async function load() {
  if (ops === null) ops = (await get(KEY)) || [];
  if (failed === null) failed = (await get(FKEY)) || [];
  return ops;
}
async function save() { await set(KEY, ops); await set(FKEY, failed); listeners.forEach((fn) => fn()); }

// 網路斷掉之類的錯誤：之後再試；資料本身有問題（例如工種被刪掉）：移到「上傳失敗」，不要卡住後面的記錄
const isNetworkError = (e) => !navigator.onLine || /fetch|network|timeout|load failed/i.test(e?.message || '') || (e?.status && e.status >= 500);

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// 存一筆資料（新增或修改），附帶照片 [{ id, path, blob, row }]
export async function saveOffline(table, row, photos = []) {
  await load();
  const i = ops.findIndex((o) => o.table === table && o.row.id === row.id);
  if (i >= 0) ops[i] = { ...ops[i], row, photos: [...ops[i].photos, ...photos] };
  else ops.push({ table, row, photos, at: Date.now() });
  await save();
  flush();
}

export async function pendingRows(table, projectId, logDate) {
  await load();
  return ops.filter((o) => o.table === table && o.row.project_id === projectId && (!logDate || o.row.log_date === logDate))
    .map((o) => ({ ...o.row, _pending: true, _photoCount: o.photos.length }));
}

export async function flush() {
  await load();
  if (flushing || !ops.length || !navigator.onLine || !supabase) return;
  flushing = true;
  lastError = '';
  try {
    while (ops.length) {
      const op = ops[0];
      try {
        for (const p of op.photos) {
          if (!p.uploaded) {
            const { error } = await supabase.storage.from('photos').upload(p.path, p.blob, { contentType: 'image/jpeg', upsert: true });
            if (error && !/exists/i.test(error.message)) throw error;
            p.uploaded = true;
            await set(KEY, ops);
          }
        }
        const { error } = await supabase.from(op.table).upsert(op.row);
        if (error) throw error;
        if (op.photos.length) {
          const { error: e2 } = await supabase.from('photos').upsert(op.photos.map((p) => p.row));
          if (e2) throw e2;
        }
        ops.shift();
      } catch (e) {
        if (isNetworkError(e)) throw e;
        ops.shift();
        failed.push({ ...op, error: e?.message || String(e) });
      }
      await save();
    }
  } catch (e) {
    lastError = e?.message || String(e);
    listeners.forEach((fn) => fn());
  } finally {
    flushing = false;
  }
}

export function usePending() {
  const [state, setState] = useState({ count: 0, error: '', failed: [] });
  useEffect(() => {
    const update = async () => { await load(); setState({ count: ops.length, error: lastError, failed: [...failed] }); };
    listeners.add(update);
    update();
    const onOnline = () => flush();
    window.addEventListener('online', onOnline);
    const timer = setInterval(() => flush(), 30000);
    return () => { listeners.delete(update); window.removeEventListener('online', onOnline); clearInterval(timer); };
  }, []);
  return state;
}

export function onPendingChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

// 上傳失敗的記錄：重試（放回佇列）或捨棄
export async function retryFailed(i) {
  await load();
  const [op] = failed.splice(i, 1);
  if (op) { delete op.error; ops.push(op); }
  await save(); flush();
}
export async function discardFailed(i) {
  await load();
  failed.splice(i, 1);
  await save();
}
