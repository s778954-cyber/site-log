// 匯入「缺失單」Excel：一個工作表一個工種，表頭有「戶別」「缺失說明」
// 戶別寫法像「C3-1」＝ C 棟、3 樓、1 號戶
const cell = (v) => (v == null ? '' : String(v).trim());
export const UNIT_RE = /^\s*([A-Za-z]+)\s*(\d+)\s*[-－—]\s*([0-9A-Za-z]+)\s*$/;

function findDate(rows, year) {
  for (const row of rows) {
    for (const v of row || []) {
      if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
      const s = cell(v);
      if (/^\d{4}-\d{2}-\d{2}T/.test(s)) return s.slice(0, 10);
      const m = s.match(/日期[:：]?\s*(\d{1,2})[/／.-](\d{1,2})/);
      if (m) return `${year}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    }
  }
  return '';
}

// sheets：[{ sheet: 名稱, data: [[...], ...] }]
export function parseIssueWorkbook(sheets, year = new Date().getFullYear()) {
  const items = []; const bad = [];
  for (const { sheet, data } of sheets) {
    const seen = new Set();
    data.forEach((row, r) => {
      (row || []).forEach((v, c) => {
        if (cell(v) !== '戶別') return;
        // 缺失說明在戶別右邊
        let dc = -1;
        for (let k = c + 1; k < Math.min(row.length, c + 4); k++) if (cell(row[k]).includes('缺失')) { dc = k; break; }
        if (dc < 0) return;
        const date = findDate(data.slice(Math.max(0, r - 2), r).map((x) => (x || []).slice(Math.max(0, c - 1), c + 9)), year);
        for (let i = r + 1; i < data.length; i++) {
          const rr = data[i] || [];
          if (cell(rr[c]) === '戶別') break;
          const raw = cell(rr[c]); const desc = cell(rr[dc]);
          if (!raw && !desc) continue;
          const key = `${raw}|${desc}`;
          if (seen.has(key)) continue;
          seen.add(key);
          const m = raw.match(UNIT_RE);
          if (!m || !desc) { bad.push({ sheet, raw, desc, why: !desc ? '沒有缺失說明' : raw ? `看不懂戶別「${raw}」` : '沒有填戶別' }); continue; }
          items.push({ sheet, raw, letter: m[1].toUpperCase(), floor: `${Number(m[2])}F`, unit: m[3], content: desc, date });
        }
      });
    });
  }
  // 表頭沒寫日期的，用同一張工作表裡其他表頭的日期
  const sheetDate = {};
  items.forEach((i) => { if (i.date && !sheetDate[i.sheet]) sheetDate[i.sheet] = i.date; });
  items.forEach((i) => { if (!i.date) i.date = sheetDate[i.sheet] || ''; });
  return { items, bad };
}

// 系統棟名「A棟」「A 棟」「A」都對到字母 A
export const buildingKey = (name) => String(name || '').replace(/棟|\s/g, '').toUpperCase();
