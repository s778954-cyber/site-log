// 材料數量顯示：有小單位的材料（例如二丁掛 1 箱 = 40 片）會同時顯示換算
const n = (x) => Number(x).toLocaleString('zh-TW', { maximumFractionDigits: 1 });

export function fmtQty(qty, mat, perUnit) {
  if (qty === null || qty === undefined || qty === '') return '—';
  const base = `${n(qty)} ${mat?.unit || ''}`.trim();
  const per = Number(perUnit ?? mat?.per_unit);
  if (mat?.sub_unit && per > 0) return `${base}（約 ${n(Number(qty) * per)} ${mat.sub_unit}）`;
  return base;
}

export function unitHint(mat) {
  if (!mat) return '';
  if (mat.sub_unit && mat.per_unit) return `1 ${mat.unit} ≈ ${n(mat.per_unit)} ${mat.sub_unit}`;
  return '';
}
