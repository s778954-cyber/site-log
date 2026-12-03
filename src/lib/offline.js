// 離線佇列：手機在地下室沒訊號時，記錄和照片先存在手機裡，有網路再自動上傳
import { get, set } from 'idb-keyval';
import { useEffect, useState } from 'react';
import { supabase } from './supabase';

const KEY = 'pending-ops';
let ops = null;
let flushing = false;
let lastError = '';
const listeners = new Set();

async function load() {
  if (ops === null) ops = (await get(KEY)) || [];
  return ops;
}
async function save() { await set(KEY, ops); listeners.forEach((fn) => fn()); }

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
  const [state, setState] = useState({ count: 0, error: '' });
  useEffect(() => {
    const update = async () => { await load(); setState({ count: ops.length, error: lastError }); };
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
