// 결과 사진에서 점수 후보를 읽어 칩으로 제안하는 보조 도구 (휴대폰 안에서 실행, 사진은 밖으로 나가지 않음).
// 자동 입력은 하지 않고, 사용자가 칩을 눌러야 입력됨. 실패해도 제출에는 영향 없음.
(function () {
  let loading = null;
  function lib() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return loading || (loading = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      s.onload = () => res(window.Tesseract); s.onerror = () => { loading = null; rej(new Error('ocr lib')); }; document.head.appendChild(s);
    }));
  }
  async function prep(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const mk = f => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(bmp, 0, 0, w, h); if (f) { const d = x.getImageData(0, 0, w, h), p = d.data; for (let i = 0; i < p.length; i += 4) { const g = f === 'inv' ? 255 - (p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11) : (p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11); p[i] = p[i + 1] = p[i + 2] = g; } x.putImageData(d, 0, 0); } return c; };
    return [mk('gray'), mk('inv'), mk(null)];
  }
  async function read(file) {
    const T = await lib(), imgs = await prep(file), votes = new Map();
    const worker = await T.createWorker('eng');
    try {
      for (const [i, psm] of [[0, '11'], [1, '11'], [2, '11'], [0, '6']]) {
        await worker.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: psm });
        const { data } = await worker.recognize(imgs[i]);
        (data.words || []).forEach(w => { const t = (w.text || '').replace(/\D/g, ''); if (/^\d{5,7}$/.test(t) && +t <= 1100000 && +t % 10 === 0) { const hgt = (w.bbox ? w.bbox.y1 - w.bbox.y0 : 0) / 100; votes.set(+t, (votes.get(+t) || 0) + 1 + hgt); } });
      }
    } finally { try { await worker.terminate(); } catch (_) {} }
    return [...votes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
  }
  document.addEventListener('change', async ev => {
    const inp = ev.target; if (!inp || inp.type !== 'file' || !/^ph(-|$)/.test(inp.id || '')) return;
    const sc = document.getElementById(inp.id.replace(/^ph/, 'sc')); if (!sc || !inp.files[0]) return;
    let box = document.getElementById('ocr-' + inp.id); if (box) box.remove();
    box = document.createElement('div'); box.id = 'ocr-' + inp.id; box.className = 'ocrhint'; box.style.cssText = 'margin:6px 0;font-size:13px;color:var(--dim)';
    box.textContent = (window.SRI ? SRI.T('📷 사진에서 점수를 읽는 중…') : '📷 사진에서 점수를 읽는 중…'); sc.insertAdjacentElement('afterend', box);
    const file = inp.files[0];
    try {
      const c = await read(file); if (inp.files[0] !== file) return;
      const t = s => (window.SRI ? SRI.T(s) : s);
      if (!c.length) { box.textContent = t('점수를 읽지 못했어요. 직접 입력해 주세요.'); return; }
      box.innerHTML = ''; const lb = document.createElement('span'); lb.textContent = t('사진에서 읽은 점수 (눌러서 입력):') + ' '; box.appendChild(lb);
      c.forEach(n => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.style.cssText = 'min-height:34px;font-size:14px;padding:4px 10px;margin:2px 4px 2px 0;border-radius:999px'; b.textContent = n.toLocaleString(); b.onclick = () => { sc.value = n; sc.dispatchEvent(new Event('input', { bubbles: true })); }; box.appendChild(b); });
      const n = document.createElement('div'); n.textContent = t('틀릴 수 있어요. 사진과 꼭 비교해 보세요.'); box.appendChild(n);
    } catch (e) { box.remove(); }
  });

  // 결과 화면에서 읽은 숫자 집합 (가/불가 자동 확인용). 휴대폰 안에서만 처리된다.
  async function tokens(file) {
    const T = await lib(), imgs = await prep(file), set = new Set();
    const worker = await T.createWorker('eng');
    try {
      for (const [i, psm] of [[0, '11'], [1, '11'], [2, '11'], [0, '6']]) {
        await worker.setParameters({ tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: psm });
        const { data } = await worker.recognize(imgs[i]);
        (data.words || []).forEach(w => { const t = (w.text || '').replace(/\D/g, ''); if (t && t.length <= 7) set.add(+t); });
      }
    } finally { try { await worker.terminate(); } catch (_) {} }
    return set;
  }
  // 良(=노트 수-가-불가)·가·불가 세 숫자가 모두 사진에서 읽히면 통과. 못 읽으면 운영진 확인으로 넘어간다.
  window.SROcr = {
    check: async function (file, notes, ok, ng) {
      try {
        const good = notes - ok - ng; if (!(notes > 0) || good < 0) return false;
        const set = await tokens(file);
        return set.has(good) && set.has(ok) && set.has(ng);
      } catch (_) { return false; }
    }
  };
})();
