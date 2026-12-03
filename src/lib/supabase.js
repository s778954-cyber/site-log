import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configured = Boolean(url && key);
export const supabase = configured ? createClient(url, key) : null;

// 取得照片的臨時網址（照片空間是私人的，需要簽名網址）
const urlCache = new Map();
export async function signedUrls(paths) {
  const need = paths.filter((p) => p && !urlCache.has(p));
  if (need.length) {
    const { data } = await supabase.storage.from('photos').createSignedUrls(need, 60 * 60 * 6);
    (data || []).forEach((d) => d.signedUrl && urlCache.set(d.path, d.signedUrl));
  }
  const out = {};
  paths.forEach((p) => { if (urlCache.has(p)) out[p] = urlCache.get(p); });
  return out;
}
