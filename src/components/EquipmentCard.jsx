import { useState } from 'react';

const PRESET = ['挖土機', '移動式吊車', '塔吊', '混凝土泵浦車', '預拌車', '發電機', '施工電梯', '高空作業車', '傾卸卡車'];
// 常用規格（噸數、型號、臂長），選不到可以選「自行輸入」
export const SPECS = {
  '挖土機': ['30型', '60型', '120型', '200型', '300型'],
  '移動式吊車': ['25 噸', '35 噸', '50 噸', '80 噸', '120 噸'],
  '塔吊': ['6 噸', '8 噸', '10 噸', '12 噸'],
  '混凝土泵浦車': ['臂長 36 m', '臂長 42 m', '臂長 52 m', '地泵'],
  '預拌車': ['6 m³', '8 m³'],
  '發電機': ['20 kW', '50 kW', '100 kW'],
  '高空作業車': ['10 m', '12 m', '16 m', '20 m'],
  '傾卸卡車': ['3.5 噸', '15 噸', '35 噸']
};
// 日報、週報顯示用：「挖土機 120型」
export const equipLabel = (x) => `${x.name}${x.spec ? ` ${x.spec}` : ''}`;

// 今日機具：點常用機具加進來，再選規格（噸數）、調台數；同一種機具不同規格可以各加一列
export default function EquipmentCard({ log, locked, update }) {
  const list = Array.isArray(log.equipment) ? log.equipment : [];
  const [other, setOther] = useState('');
  const [custom, setCustom] = useState({}); // 哪幾列正在「自行輸入」規格
  const save = (next) => update({ equipment: next.filter((x) => x.count > 0) });
  const patch = (i, p) => save(list.map((y, j) => (j === i ? { ...y, ...p } : y)));
  const add = (name) => {
    const n = name.trim(); if (!n) return;
    // 已經有一列同名、還沒選規格的，就直接加一台；否則新增一列（可以選不同規格）
    const i = list.findIndex((x) => x.name === n && !x.spec);
    if (i >= 0) patch(i, { count: list[i].count + 1 });
    else save([...list, { name: n, count: 1 }]);
    setOther('');
  };
  const specUi = (x, i) => {
    const opts = SPECS[x.name] || [];
    const isCustom = custom[i] || (x.spec && !opts.includes(x.spec)) || !opts.length;
    if (isCustom) {
      return (
        <div className="row" style={{ gap: 6 }}>
          <input className="input sm grow" aria-label={`${x.name}規格`} placeholder="規格／噸數，例如：120型、50 噸" defaultValue={x.spec || ''} key={`${i}-${x.spec || ''}`} autoFocus={!!custom[i] && !x.spec}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== (x.spec || '')) patch(i, { spec: v || undefined }); }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          {opts.length > 0 && <button className="btn sm" onClick={() => { setCustom({ ...custom, [i]: false }); patch(i, { spec: undefined }); }}>選常用</button>}
        </div>
      );
    }
    return (
      <select className="select sm" aria-label={`${x.name}規格`} value={x.spec || ''} onChange={(e) => {
        if (e.target.value === '__custom') { setCustom({ ...custom, [i]: true }); return; }
        patch(i, { spec: e.target.value || undefined });
      }}>
        <option value="">規格／噸數（選填）</option>
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value="__custom">自行輸入…</option>
      </select>
    );
  };
  return (
    <section className="card pad stack" style={{ gap: 10 }}>
      <div className="row between"><div className="title" style={{ fontSize: 16 }}>機具</div><span className="tiny muted">{list.length ? `${list.reduce((a, b) => a + b.count, 0)} 台` : '選填'}</span></div>
      {list.length === 0 && <div className="small muted">今天沒有機具{locked ? '' : '，點下面的機具加入'}</div>}
      {list.map((x, i) => (
        <div key={`${x.name}-${i}`} className="equip-row">
          <div className="row between">
            <span className="bold">{locked ? equipLabel(x) : x.name}</span>
            {locked ? <b className="num" style={{ fontSize: 18 }}>{x.count} 台</b> : (
              <span className="row" style={{ gap: 4 }}>
                <button className="btn sm" style={{ width: 36, padding: 0 }} aria-label={`減少${x.name}`} onClick={() => patch(i, { count: x.count - 1 })}>−</button>
                <span className="num" style={{ width: 34, textAlign: 'center', fontSize: 18 }}>{x.count}</span>
                <button className="btn sm" style={{ width: 36, padding: 0 }} aria-label={`增加${x.name}`} onClick={() => patch(i, { count: x.count + 1 })}>＋</button>
              </span>
            )}
          </div>
          {!locked && specUi(x, i)}
          {locked
            ? (x.note ? <div className="small muted">用在：{x.note}</div> : null)
            : <input className="input sm" aria-label={`${x.name}用在哪`} placeholder="用在哪，例如：A 棟 B3 開挖" defaultValue={x.note || ''} key={`${i}-${x.note || ''}`}
                onBlur={(e) => { const v = e.target.value.trim(); if (v !== (x.note || '')) patch(i, { note: v || undefined }); }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />}
        </div>
      ))}
      {!locked && (
        <>
          <div className="row wrap" style={{ gap: 6 }}>{PRESET.map((p) => <button key={p} className="chip" onClick={() => add(p)}>＋ {p}</button>)}</div>
          <div className="tiny muted">同一種機具有不同噸數，再點一次就會多一列，各自選規格</div>
          <div className="row"><input className="input sm grow" placeholder="其他機具" value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(other)} /><button className="btn sm" onClick={() => add(other)} disabled={!other.trim()}>加入</button></div>
        </>
      )}
    </section>
  );
}
