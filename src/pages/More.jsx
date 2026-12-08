import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useProject } from '../lib/data';
import { MobileShell } from '../components/Shell';

// 手機「更多」：電腦版才有的頁面，在手機上也找得到
export default function More() {
  const { pid, cfg } = useProject();
  const [admin, setAdmin] = useState(false);
  const [me, setMe] = useState('');
  useEffect(() => {
    supabase.rpc('is_app_admin').then(({ data }) => setAdmin(!!data));
    supabase.auth.getUser().then(({ data }) => setMe(data.user?.user_metadata?.username || ''));
  }, []);
  const groups = [
    ['記錄', [['daily', '每日日誌', '整理當天記錄、天氣、機具、查驗、生成日報'], ['inspections', '查驗／試驗', '全部查驗、試驗紀錄，補結果、列印'], ['photos', '照片查詢', '依棟別、樓層找以前的照片']]],
    ['彙整', [['progress', '進度表', '每一層做到哪裡'], ['weekly', '週報', '本週人力、物料、缺失整理']]],
    ['設定', [['settings', '案場設定', '棟別樓層、工種、材料、成員'], ...(admin ? [['admin', '帳號管理', '建立帳號、重設密碼']] : [])]]
  ];
  return (
    <MobileShell title="更多" sub={cfg.project.name}>
      {groups.map(([g, items]) => (
        <section key={g} className="stack" style={{ gap: 6 }}>
          <div className="tiny muted" style={{ padding: '0 4px' }}>{g}</div>
          <div className="card more-list">
            {items.map(([k, label, hint]) => (
              <Link key={k} to={`/p/${pid}/${k}`}><span className="grow"><b>{label}</b><span className="tiny muted" style={{ display: 'block' }}>{hint}</span></span><span aria-hidden="true">›</span></Link>
            ))}
          </div>
        </section>
      ))}
      <div className="card more-list">
        <Link to="/projects"><span className="grow"><b>切換案場</b></span><span aria-hidden="true">›</span></Link>
        <button onClick={() => supabase.auth.signOut()}><span className="grow" style={{ textAlign: 'left' }}><b>登出</b>{me && <span className="tiny muted" style={{ display: 'block' }}>目前帳號 {me}</span>}</span></button>
      </div>
    </MobileShell>
  );
}
