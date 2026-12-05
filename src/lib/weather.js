// 天氣自動帶入：用 Open-Meteo 免費天氣資料（不用申請金鑰），依案場位置抓上午、下午天氣
const WMO = (c) => {
  if (c == null) return '';
  if (c >= 95) return '大雨';             // 雷雨
  if (c >= 80) return c >= 81 ? '大雨' : '雨'; // 陣雨
  if (c >= 61) return c >= 63 ? (c >= 65 ? '大雨' : '雨') : '雨';
  if (c >= 51) return '雨';               // 毛毛雨
  if (c >= 45) return '陰';               // 霧
  if (c === 3) return '陰';
  if (c === 2 || c === 1) return '多雲';
  return '晴';
};
const RANK = { 晴: 0, 多雲: 1, 陰: 2, 雨: 3, 大雨: 4 };
const worst = (codes) => codes.map(WMO).filter(Boolean).sort((a, b) => RANK[b] - RANK[a])[0] || '';

export async function fetchWeather(lat, lon, date) {
  const base = 'https://api.open-meteo.com/v1/forecast';
  const url = `${base}?latitude=${lat}&longitude=${lon}&hourly=weather_code&timezone=Asia%2FTaipei&start_date=${date}&end_date=${date}`;
  let res = await fetch(url);
  if (!res.ok) {
    // 超過三個月前的日期改用歷史資料
    res = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&hourly=weather_code&timezone=Asia%2FTaipei&start_date=${date}&end_date=${date}`);
  }
  if (!res.ok) throw new Error('天氣資料暫時抓不到');
  const j = await res.json();
  const codes = j.hourly?.weather_code || [];
  // 上午 7～12 點、下午 12～17 點，取最糟的天氣（有下雨就算雨天）
  return { am: worst(codes.slice(7, 12)), pm: worst(codes.slice(12, 17)) };
}

export async function searchPlace(q) {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=zh&countryCode=TW`);
  if (!res.ok) throw new Error('找不到這個地點');
  const j = await res.json();
  return (j.results || []).map((r) => ({ name: [r.name, r.admin2, r.admin1].filter(Boolean).join('，'), lat: r.latitude, lon: r.longitude }));
}

export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('這台裝置不能定位')); return; }
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4) }), () => reject(new Error('沒有取得定位權限')), { timeout: 10000 });
  });
}
