import { useState } from 'react';

const PRESET = ['挖土機', '移動式吊車', '塔吊', '混凝土泵浦車', '預拌車', '發電機', '施工電梯', '高空作業車', '傾卸卡車'];

// 今日機具：點常用機具加進來，再調台數
export default function EquipmentCard({ log, locked, update }) {
  const list = Array.isArray(log.equipment) ? log.equipment : [];
  const [other, setOther] = useState('');
  const save = (next) => update({ equipment: next.filter((x) => x.count > 0) });
  const add = (name) => {
    const n = name.trim(); if (!n) return;
    if (list.some((x) => x.name === n)) save(list.map((x) => (x.name === n ? { ...x, count: x.count + 1 } : x)));
    else save([...list, { name: n, count: 1 }]);
    setOther('');
  };
  const left = PRESET.filter((p) => !list.some((x) => x.name === p));
  return (
    <section className="card pad stack" style={{ gap: 10 }}>
      <div className="row between"><div className="title" style={{ fontSize: 16 }}>機具</div><span className="tiny muted">{list.length ? `${list.reduce((a, b) => a + b.count, 0)} 台` : '選填'}</span></div>
      {list.length === 0 && <div className="small muted">今天沒有機具{locked ? '' : '，點下面的機具加入'}</div>}
      {list.map((x) => (
        <div key={x.name} className="equip-row">
          <div className="row between">
            <span>{x.name}</span>
            {locked ? <b className="num" style={{ fontSize: 18 }}>{x.count} 台</b> : (
              <span className="row" style={{ gap: 4 }}>
                <button className="btn sm" style={{ width: 36, padding: 0 }} aria-label={`減少${x.name}`} onClick={() => save(list.map((y) => (y.name === x.name ? { ...y, count: y.count - 1 } : y)))}>−</button>
                <span className="num" style={{ width: 34, textAlign: 'center', fontSize: 18 }}>{x.count}</span>
                <button className="btn sm" style={{ width: 36, padding: 0 }} aria-label={`增加${x.name}`} onClick={() => save(list.map((y) => (y.name === x.name ? { ...y, count: y.count + 1 } : y)))}>＋</button>
              </span>
            )}
          </div>
          {locked
            ? (x.note ? <div className="small muted">用在：{x.note}</div> : null)
            : <input className="input sm" aria-label={`${x.name}用在哪`} placeholder="用在哪，例如：A 棟 B3 開挖" defaultValue={x.note || ''} key={`${x.name}-${x.note || ''}`}
                onBlur={(e) => { const v = e.target.value.trim(); if (v !== (x.note || '')) save(list.map((y) => (y.name === x.name ? { ...y, note: v || undefined } : y))); }}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />}
        </div>
      ))}
      {!locked && (
        <>
          <div className="row wrap" style={{ gap: 6 }}>{left.slice(0, 4).map((p) => <button key={p} className="chip" onClick={() => add(p)}>＋ {p}</button>)}</div>
          <div className="row"><input className="input sm grow" placeholder="其他機具" value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add(other)} /><button className="btn sm" onClick={() => add(other)} disabled={!other.trim()}>加入</button></div>
        </>
      )}
    </section>
  );
}
