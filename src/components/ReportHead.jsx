import { useEffect, useState } from 'react';
import { signedUrls } from '../lib/supabase';
import { useProject } from '../lib/data';

// 報表頁首：公司 LOGO、公司名稱、案場名稱
export default function ReportHead({ title, right }) {
  const { cfg } = useProject();
  const p = cfg.project || {};
  const [logo, setLogo] = useState('');
  useEffect(() => {
    if (!p.logo_path) { setLogo(''); return; }
    signedUrls([p.logo_path]).then((u) => setLogo(u[p.logo_path] || ''));
  }, [p.logo_path]);
  return (
    <div className="r-head">
      <div className="row" style={{ gap: 14, alignItems: 'flex-end' }}>
        {logo && <img src={logo} alt={p.company_name || '公司 LOGO'} width="56" style={{ width: 56, height: 56, objectFit: 'contain' }} />}
        <div>
          <div className="small muted">{[p.company_name, p.name].filter(Boolean).join('｜')}</div>
          <div className="r-title">{title}</div>
        </div>
      </div>
      <div className="small muted" style={{ textAlign: 'right', lineHeight: 1.6 }}>{right}</div>
    </div>
  );
}
