// 材料的三種算法：
//  simple   一般：包、桶、支、噸…
//  pack     整箱裝：1 箱裡面有幾片（磁磚、二丁掛）
//  concrete 混凝土：立方米（米）＋磅數
const n = (x) => Number(x).toLocaleString('zh-TW', { maximumFractionDigits: 1 });

export const KINDS = [
  { value: 'simple', label: '一般', hint: '包、桶、支、噸…' },
  { value: 'pack', label: '整箱裝', hint: '磁磚、二丁掛…（1 箱有幾片）' },
  { value: 'concrete', label: '混凝土', hint: '立方米（米）＋磅數' }
];
export const DEFAULT_SPECS = '2000,3000,4000,5000';
export const specList = (m) => (m?.specs || DEFAULT_SPECS).split(/[,，、\s]+/).filter(Boolean);

export function fmtQty(qty, mat, perUnit, spec) {
  if (qty === null || qty === undefined || qty === '') return '—';
  if (mat?.kind === 'concrete') return `${n(qty)} 米${spec ? `（${spec} 磅）` : ''}`;
  const base = `${n(qty)} ${mat?.unit || ''}`.trim();
  const per = Number(perUnit ?? mat?.per_unit);
  if (mat?.kind === 'pack' && mat?.sub_unit && per > 0) return `${base}（約 ${n(Number(qty) * per)} ${mat.sub_unit}）`;
  return base;
}

export function unitHint(mat) {
  if (!mat) return '';
  if (mat.kind === 'concrete') return `米／${specList(mat).join('、')} 磅`;
  if (mat.kind === 'pack' && mat.sub_unit && mat.per_unit) return `1 ${mat.unit} ${n(mat.per_unit)} ${mat.sub_unit}`;
  return mat.unit;
}

// 某天的庫存 = 最近一次盤點 ＋ 之後進場 － 之後使用（沒盤點過就從 0 開始算）
// 混凝土進場就澆置，不算庫存
export function stockAt(mat, date, counts, ins, uses) {
  if (mat?.kind === 'concrete') return null;
  const c = counts.filter((x) => x.material_id === mat.id && x.count_date <= date).pop();
  const after = (d) => (c ? d > c.count_date : true) && d <= date;
  const inSum = ins.filter((i) => i.material_id === mat.id && after(i.log_date)).reduce((s, i) => s + Number(i.qty), 0);
  const useSum = uses.filter((u) => u.material_id === mat.id && after(u.log_date)).reduce((s, u) => s + Number(u.qty), 0);
  if (!c && !inSum && !useSum) return null;
  return Math.round(((c ? Number(c.qty) : 0) + inSum - useSum) * 10) / 10;
}
