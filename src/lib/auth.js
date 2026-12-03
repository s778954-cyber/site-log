import { supabase } from './supabase';

// 帳號轉成背後用的 Email（要和 supabase/functions/site-auth 一致）
export function toEmail(username) {
  const raw = (username || '').trim();
  if (raw.includes('@')) return raw; // 舊的 Email 帳號照樣可以登入
  const u = raw.toLowerCase();
  if (u.length < 2 || u.length > 20) return null;
  if (/^[a-z0-9_.]+$/.test(u)) return `${u}@site-log.app`;
  const hex = Array.from(new TextEncoder().encode(u)).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length > 60) return null;
  return `x-${hex}@site-log.app`;
}

export function displayName(user) {
  return user?.user_metadata?.username || user?.email || '';
}

async function call(body) {
  const { data, error } = await supabase.functions.invoke('site-auth', { body });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* 保留原訊息 */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function signUp(username, password) {
  await call({ action: 'signup', username, password });
  return signIn(username, password);
}

export async function signIn(username, password) {
  const email = toEmail(username);
  if (!email) throw new Error('帳號需要 2～20 個字');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid/i.test(error.message) ? '帳號或密碼錯誤' : error.message);
}

export const adminList = () => call({ action: 'list' });
export const adminReset = (user_id, password) => call({ action: 'reset', user_id, password });
