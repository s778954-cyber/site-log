// 依棟別設定產生樓層清單：B3, B2, B1, 1F … 15F, RF, R1F, R2F
export function buildingFloors(b) {
  if (!b) return [];
  const list = [];
  for (let i = b.basement || 0; i >= 1; i--) list.push(`B${i}`);
  for (let i = 1; i <= (b.floors || 0); i++) list.push(`${i}F`);
  (b.roof || '').split(/[,，、\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean).forEach((r) => list.push(r));
  return list;
}

// 屋頂＋屋突層的選項（下拉選單用）
export const ROOF_OPTIONS = [
  { value: '', label: '無' },
  { value: 'RF', label: 'RF' },
  ...[1, 2, 3, 4, 5].map((n) => ({
    value: ['RF', ...Array.from({ length: n }, (_, i) => `R${i + 1}F`)].join(','),
    label: `RF～R${n}F（屋突 ${n} 層）`
  }))
];
export function roofLabel(roof) {
  const parts = (roof || '').split(',').filter(Boolean);
  if (!parts.length) return '無';
  if (parts.length === 1) return parts[0];
  return `${parts[0]}～${parts[parts.length - 1]}`;
}

// 舊版文字格式："1F~15F"、"RF"、"B3~B1, RF"；空白 = 全部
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

// 某項工作在某一棟要做哪幾層
// task.scope = { [buildingId]: { from: '1F', to: '15F' } 或 { none: true } }；沒設定的棟 = 全部樓層
export function taskFloorsFor(task, building) {
  const floors = buildingFloors(building);
  const s = task?.scope?.[building?.id];
  if (s) {
    if (s.none) return new Set();
    const i = floors.indexOf(s.from); const j = floors.indexOf(s.to);
    if (i >= 0 && j >= 0) return new Set(floors.slice(Math.min(i, j), Math.max(i, j) + 1));
    return new Set(floors);
  }
  return scopeFloors(task?.floors, floors);
}

// 顯示用：「全部樓層」或「A 棟 1F～15F｜B 棟 不用做」
export function scopeLabel(task, buildings) {
  const parts = [];
  buildings.forEach((b) => {
    const s = task?.scope?.[b.id];
    if (!s) return;
    parts.push(s.none ? `${b.name} 不用做` : `${b.name} ${s.from}～${s.to}`);
  });
  if (!parts.length) return task?.floors || '';
  return parts.join('｜');
}

export function floorLabel(buildingName, floor) {
  return [buildingName, floor].filter(Boolean).join(' ');
}
