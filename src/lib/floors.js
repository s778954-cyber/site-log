// 依棟別設定產生樓層清單：B3, B2, B1, 1F … 15F, R1, RF
export function buildingFloors(b) {
  if (!b) return [];
  const list = [];
  for (let i = b.basement || 0; i >= 1; i--) list.push(`B${i}`);
  for (let i = 1; i <= (b.floors || 0); i++) list.push(`${i}F`);
  (b.roof || '').split(/[,，、\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean).forEach((r) => list.push(r));
  return list;
}

// 工作的「哪幾層要做」：空白 = 全部；"1F~15F"、"RF"、"B3~B1, RF" 都可以
export function scopeFloors(scope, floors) {
  const s = (scope || '').trim();
  if (!s) return new Set(floors);
  const out = new Set();
  s.split(/[,，、]+/).forEach((part) => {
    const [a, b] = part.split(/[~～\-–]/).map((x) => x.trim().toUpperCase());
    if (!a) return;
    if (!b) { if (floors.includes(a)) out.add(a); return; }
    const i = floors.indexOf(a); const j = floors.indexOf(b);
    if (i < 0 || j < 0) return;
    floors.slice(Math.min(i, j), Math.max(i, j) + 1).forEach((f) => out.add(f));
  });
  return out;
}

export function floorLabel(buildingName, floor) {
  return [buildingName, floor].filter(Boolean).join(' ');
}
