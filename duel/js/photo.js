async function photoTime(file) {
  try {
    const dv = new DataView(await file.slice(0, 262144).arrayBuffer());
    if (dv.getUint16(0) === 0xFFD8) {
      let o = 2;
      while (o + 4 < dv.byteLength) {
        const mk = dv.getUint16(o), len = dv.getUint16(o + 2);
        if (mk === 0xFFE1 && dv.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = dv.getUint16(t) === 0x4949, u16 = x => dv.getUint16(x, le), u32 = x => dv.getUint32(x, le);
          const rd = (ifd, want) => { const n = u16(t + ifd); for (let i = 0; i < n; i++) { const e = t + ifd + 2 + i * 12; if (u16(e) === want) return { type: u16(e + 2), cnt: u32(e + 4), val: e + 8 }; } return null; };
          const ex = rd(u32(t + 4), 0x8769); if (ex) {
            const ifd = u32(ex.val);
            for (const tag of [0x9003, 0x9004]) { const r = rd(ifd, tag); if (r && r.cnt >= 19) { const so = t + u32(r.val); let str = ''; for (let i = 0; i < 19; i++) str += String.fromCharCode(dv.getUint8(so + i)); const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(str); if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(); } }
          }
          break;
        }
        o += 2 + len;
      }
    }
  } catch (e) {}
  return file.lastModified || null;
}
async function photoStale(file, ord) {
  const row = (window._sl || []).find(x => String(x.ord) === String(ord)); if (!row || !row.revealed_at || !file) return false;
  const t = await photoTime(file); if (!t) return false;
  return t < new Date(row.revealed_at).getTime() - 3 * 60000;
}
async function shrink(file, maxSide = 1600, quality = 0.82) {
  try {
    if (!file || !file.type.startsWith('image/') || file.size < 600 * 1024) return file;
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', quality));
    return blob && blob.size < file.size ? blob : file;
  } catch (e) { return file; }
}
