import { useEffect, useRef, useState } from 'react';

// 可以打字搜尋的選單：最近用過的排最上面，找不到可以直接新增
// items: [{ id, name, hint }]
export default function SearchPicker({ label, items, value, onChange, recentKey, onCreate, placeholder = '打字搜尋，或點一下看全部', size }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const selected = items.find((x) => x.id === value);

  useEffect(() => {
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  const recentIds = (() => { try { return JSON.parse(localStorage.getItem(recentKey)) || []; } catch { return []; } })();
  const pick = (id) => {
    if (recentKey) localStorage.setItem(recentKey, JSON.stringify([id, ...recentIds.filter((x) => x !== id)].slice(0, 6)));
    onChange(id); setQ(''); setOpen(false);
  };

  const kw = q.trim().toLowerCase();
  const matched = kw ? items.filter((x) => `${x.name} ${x.hint || ''}`.toLowerCase().includes(kw)) : items;
  const recent = kw ? [] : recentIds.map((id) => items.find((x) => x.id === id)).filter(Boolean);
  const exact = items.some((x) => x.name.toLowerCase() === kw);
  const h = size === 'sm' ? 38 : 46;

  const Row = ({ x }) => (
    <button type="button" onClick={() => pick(x.id)} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, width: '100%', textAlign: 'left', padding: '11px 12px', border: 'none', background: x.id === value ? '#EFF4FA' : '#fff', cursor: 'pointer', fontSize: 15 }}>
      <span>{x.name}</span>{x.hint && <span className="tiny muted">{x.hint}</span>}
    </button>
  );
  const Group = ({ title }) => <div className="tiny muted" style={{ padding: '8px 12px 4px', background: 'var(--soft2)' }}>{title}</div>;

  return (
    <div className="label" ref={box} style={{ position: 'relative' }}>
      {label}
      <input
        className={`input ${size === 'sm' ? 'sm' : ''}`}
        style={{ height: h, fontWeight: selected && !open ? 600 : 400 }}
        placeholder={selected ? selected.name : placeholder}
        value={open ? q : selected?.name || ''}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
      />
      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, minWidth: 220, marginTop: 4, background: '#fff', border: '1px solid var(--line2)', borderRadius: 10, boxShadow: '0 8px 24px rgba(15,23,42,.12)', maxHeight: 320, overflowY: 'auto', zIndex: 20 }}>
          {recent.length > 0 && <><Group title="最近用過" />{recent.map((x) => <Row key={'r' + x.id} x={x} />)}</>}
          <Group title={kw ? `找到 ${matched.length} 項` : `全部（${items.length}）`} />
          {matched.slice(0, 60).map((x) => <Row key={x.id} x={x} />)}
          {matched.length > 60 && <div className="tiny muted" style={{ padding: 10 }}>還有 {matched.length - 60} 項，請打字縮小範圍</div>}
          {!matched.length && !onCreate && <div className="tiny muted" style={{ padding: 12 }}>找不到</div>}
          {onCreate && kw && !exact && (
            <button type="button" onClick={() => { setOpen(false); onCreate(q.trim()); setQ(''); }} style={{ width: '100%', textAlign: 'left', padding: '11px 12px', border: 'none', borderTop: '1px solid var(--line)', background: '#fff', color: 'var(--navy)', fontWeight: 700, cursor: 'pointer', fontSize: 15 }}>
              ＋ 新增「{q.trim()}」
            </button>
          )}
          {onCreate && !kw && (
            <button type="button" onClick={() => { setOpen(false); onCreate(''); }} style={{ width: '100%', textAlign: 'left', padding: '11px 12px', border: 'none', borderTop: '1px solid var(--line)', background: '#fff', color: 'var(--navy)', fontWeight: 700, cursor: 'pointer', fontSize: 15 }}>
              ＋ 新增材料
            </button>
          )}
        </div>
      )}
    </div>
  );
}
