// 上傳前壓縮照片（最長邊 1600px），並在左下角加上日期與位置浮水印
export async function compressPhoto(file, label) {
  const img = await loadImage(file);
  const max = 1600;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);

  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const text = `${now.getFullYear()}/${p(now.getMonth() + 1)}/${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}  ${label || ''}`.trim();
  const fs = Math.max(18, Math.round(w / 40));
  ctx.font = `bold ${fs}px sans-serif`;
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(0, h - fs * 1.9, tw + fs * 1.4, fs * 1.9);
  ctx.fillStyle = '#fff';
  ctx.fillText(text, fs * 0.7, h - fs * 0.6);

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.72));
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = reject;
    img.src = url;
  });
}
