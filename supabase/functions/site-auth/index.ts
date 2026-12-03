// 工地日誌：帳號密碼註冊（不需要 Email）＋系統管理者重設密碼
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// 帳號轉成背後用的 Email（要和前端 src/lib/auth.js 一致）
function toEmail(username: string): string | null {
  const u = username.trim().toLowerCase();
  if (u.length < 2 || u.length > 20) return null;
  if (/^[a-z0-9_.]+$/.test(u)) return `${u}@site-log.app`;
  const hex = Array.from(new TextEncoder().encode(u)).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hex.length > 60) return null;
  return `x-${hex}@site-log.app`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  let body: Record<string, string> = {};
  try { body = await req.json(); } catch { return json({ error: '格式錯誤' }, 400); }
  const { action } = body;

  // ---- 註冊：直接建立已確認的帳號 ----
  if (action === 'signup') {
    const username = (body.username || '').trim();
    const password = body.password || '';
    const email = toEmail(username);
    if (!email) return json({ error: '帳號需要 2～20 個字（中文最多 20 個字）' }, 400);
    if (password.length < 6) return json({ error: '密碼至少 6 個字' }, 400);
    const { error } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { username, app: 'site-log' },
    });
    if (error) {
      if (/already|registered|exists/i.test(error.message)) return json({ error: '這個帳號已經有人使用' }, 400);
      return json({ error: error.message }, 400);
    }
    return json({ ok: true, email });
  }

  // ---- 以下只有系統管理者可以用 ----
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: me } = await admin.auth.getUser(token);
  if (!me?.user) return json({ error: '請先登入' }, 401);
  const { data: isAdmin } = await admin.from('app_admins').select('user_id').eq('user_id', me.user.id).maybeSingle();
  if (!isAdmin) return json({ error: '只有系統管理者可以使用' }, 403);

  if (action === 'list') {
    const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
    if (error) return json({ error: error.message }, 400);
    const users = data.users
      .filter((u) => u.user_metadata?.app === 'site-log' || u.email?.endsWith('@site-log.app'))
      .map((u) => ({ id: u.id, username: u.user_metadata?.username || u.email, created_at: u.created_at, last_sign_in_at: u.last_sign_in_at }));
    return json({ users });
  }

  if (action === 'reset') {
    const password = body.password || '';
    if (password.length < 6) return json({ error: '新密碼至少 6 個字' }, 400);
    const { data: target } = await admin.auth.admin.getUserById(body.user_id || '');
    if (!target?.user || !(target.user.user_metadata?.app === 'site-log' || target.user.email?.endsWith('@site-log.app'))) {
      return json({ error: '找不到這個帳號' }, 404);
    }
    const { error } = await admin.auth.admin.updateUserById(target.user.id, { password });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: '不支援的動作' }, 400);
});
