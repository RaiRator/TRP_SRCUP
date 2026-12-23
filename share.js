// SRCUP 결과 이미지 저장·공유 (랜덤 선곡 / 사설방 / 랭크 공용).
// 사용: srShare.open({ title, sub, blocks:[...], lines:[...], url, file })
//  blocks: {t:'song',level,diff,diffColor,main,sub,catColor} {t:'goals',items:[{label,value,color}]}
//          {t:'players',rows:[{rank,name,sub,score,color,img,me}]} {t:'text',text,size,color,align} {t:'gap',h}
(function () {
  'use strict';
  const SITE = 'https://rairator.github.io/TRP_SRCUP/hub/';   // 모든 공유 링크는 허브로 (허브에서 랜덤 선곡·사설방으로 이동)
  const TAGS = ['#SRCUP', '#SR컵', '#태고의달인'];
  const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  const W = 1080, PAD = 64;
  const L = {
    ko: { save: '이미지 저장', share: '공유', copy: '이미지 복사', copyTxt: '글 복사', site: '사이트 열기', close: '닫기', saved: '저장했어요', copied: '이미지와 해시태그를 복사했어요', copiedImg: '이미지를 복사했어요', copiedTxt: '해시태그·링크를 복사했어요', nocopy: '이 브라우저는 이미지 복사를 지원하지 않아요. 저장을 이용해 주세요', making: '이미지를 만드는 중…', fail: '이미지를 만들지 못했어요' },
    en: { save: 'Save image', share: 'Share', copy: 'Copy image', copyTxt: 'Copy text', site: 'Open site', close: 'Close', saved: 'Saved', copied: 'Copied image and hashtags', copiedImg: 'Copied image', copiedTxt: 'Copied hashtags & link', nocopy: 'Image copy is not supported here. Please use Save', making: 'Creating image…', fail: 'Could not create the image' },
    ja: { save: '画像を保存', share: '共有', copy: '画像をコピー', copyTxt: 'テキストをコピー', site: 'サイトを開く', close: '閉じる', saved: '保存しました', copied: '画像とハッシュタグをコピーしました', copiedImg: '画像をコピーしました', copiedTxt: 'ハッシュタグとリンクをコピーしました', nocopy: 'このブラウザは画像コピーに対応していません。保存をご利用ください', making: '画像を作成中…', fail: '画像を作成できませんでした' }
  };
  const lang = () => { const g = (window.SRI && SRI.lang) || document.documentElement.lang || 'ko'; return L[String(g).slice(0, 2)] ? String(g).slice(0, 2) : 'ko'; };
  const T = k => L[lang()][k];

  function css() {
    if (document.getElementById('srshare-css')) return;
    const s = document.createElement('style'); s.id = 'srshare-css';
    s.textContent = '.srsh{position:fixed;inset:0;z-index:99999;background:rgba(5,7,12,.82);display:flex;align-items:center;justify-content:center;padding:12px;overflow:auto}'
      + '.srsh .bx{width:100%;max-width:440px;background:#1c1f28;border:1px solid #2e3340;border-radius:16px;padding:12px;color:#eceef2;font-family:' + FONT + '}'
      + '.srsh img{display:block;width:100%;height:auto;border-radius:10px;background:#14161c;min-height:80px}'
      + '.srsh .ld{padding:40px 0;text-align:center;color:#8b91a3;font-size:14px}'
      + '.srsh .bt{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}'
      + '.srsh button,.srsh a.b{font:inherit;font-size:14px;font-weight:700;min-height:44px;border-radius:12px;border:1px solid #2e3340;background:#232733;color:#eceef2;cursor:pointer;display:flex;align-items:center;justify-content:center;text-decoration:none;padding:0 8px}'
      + '.srsh .pr{background:linear-gradient(135deg,#6d3bff,#3aa0e3);border-color:transparent;color:#fff}'
      + '.srsh .wd{grid-column:1/3}.srsh .tx{margin-top:8px;text-align:center;font-size:13px;color:#8b91a3;min-height:18px}';
    document.head.appendChild(s);
  }

  const loadImg = u => new Promise(r => { if (!u) return r(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = u; });
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function wrap(c, text, maxW) {
    const out = []; let line = '';
    for (const ch of String(text || '')) { if (ch === '\n') { out.push(line); line = ''; continue; } const t = line + ch; if (c.measureText(t).width > maxW && line) { out.push(line); line = ch; } else line = t; }
    out.push(line); return out;
  }

  async function render(o) {
    const imgs = new Map();
    await Promise.all((o.blocks || []).filter(b => b.t === 'photo' && b.src).map(async b => { try { imgs.set(b, await loadImg(b.src)); } catch (e) {} }));
    await Promise.all((o.blocks || []).filter(b => b.t === 'players').flatMap(b => b.rows).filter(r => r.img).map(async r => imgs.set(r, await loadImg(r.img))));
    const cv = document.createElement('canvas'), c = cv.getContext('2d');
    cv.width = W; cv.height = 4000;
    const IW = W - PAD * 2;
    // ── 높이 계산
    const meas = b => {
      if (b.t === 'song') { c.font = '800 54px ' + FONT; const a = wrap(c, b.main, IW - 290).slice(0, 3); c.font = '600 32px ' + FONT; const s = b.sub ? wrap(c, b.sub, IW - 290).slice(0, 2) : []; b._a = a; b._s = s; return Math.max(170, 60 + a.length * 64 + s.length * 42); }
      if (b.t === 'goals') return 150 + 0;
      if (b.t === 'players') return b.rows.length * 112 + 8;
      if (b.t === 'text') { c.font = (b.weight || 600) + ' ' + (b.size || 30) + 'px ' + FONT; b._l = wrap(c, b.text, IW); return b._l.length * ((b.size || 30) * 1.45) + 10; }
      if (b.t === 'gap') return b.h || 20;
      if (b.t === 'photo') { const im = imgs.get(b); if (!im) return 0; const k = Math.min(IW / im.width, 760 / im.height, 1.6); b._pw = im.width * k; b._ph = im.height * k; return b._ph; }
      return 0;
    };
    const HEAD = 196, FOOT = 170;
    let H = HEAD; (o.blocks || []).forEach(b => { b._h = meas(b); H += b._h + 22; }); H += FOOT;
    cv.height = Math.max(H, 640);
    // ── 배경
    const g = c.createLinearGradient(0, 0, W, cv.height); g.addColorStop(0, '#171a24'); g.addColorStop(1, '#0f1117'); c.fillStyle = g; c.fillRect(0, 0, W, cv.height);
    const glow = (x, y, r, col) => { const q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(0, 0, W, cv.height); };
    glow(0, 0, 700, 'rgba(109,59,255,.30)'); glow(W, cv.height, 760, 'rgba(58,160,227,.26)');
    // ── 헤더
    c.textBaseline = 'alphabetic';
    const hg = c.createLinearGradient(PAD, 0, PAD + 300, 0); hg.addColorStop(0, '#8b6bff'); hg.addColorStop(1, '#3aa0e3');
    c.fillStyle = hg; c.font = '900 64px ' + FONT; c.fillText('SRCUP', PAD, 100);
    c.fillStyle = '#eceef2'; c.font = '800 36px ' + FONT; c.fillText(o.title || '', PAD, 152);
    if (o.sub) { c.fillStyle = '#8b91a3'; c.font = '600 26px ' + FONT; c.textAlign = 'right'; c.fillText(o.sub, W - PAD, 152); c.textAlign = 'left'; }
    c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(PAD, 172, IW, 2);
    // ── 본문
    let y = HEAD;
    for (const b of o.blocks || []) {
      if (b.t === 'song') {
        c.fillStyle = '#1c1f28'; rr(c, PAD, y, IW, b._h, 28); c.fill(); c.strokeStyle = '#2e3340'; c.lineWidth = 2; c.stroke();
        c.fillStyle = b.diffColor || '#e0559c'; rr(c, PAD + 20, y + 20, 190, b._h - 40, 22); c.fill();
        c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '900 72px ' + FONT; c.fillText(String(b.level || '?'), PAD + 115, y + b._h / 2 + 6);
        c.font = '800 28px ' + FONT; c.fillText(b.diff || '', PAD + 115, y + b._h / 2 + 50); c.textAlign = 'left';
        let ty = y + 70; c.fillStyle = '#eceef2'; c.font = '800 54px ' + FONT; b._a.forEach(l => { c.fillText(l, PAD + 240, ty); ty += 64; });
        c.fillStyle = '#8b91a3'; c.font = '600 32px ' + FONT; ty -= 14; b._s.forEach(l => { c.fillText(l, PAD + 240, ty); ty += 42; });
      } else if (b.t === 'goals') {
        const n = b.items.length || 1, gw = (IW - 16 * (n - 1)) / n;
        b.items.forEach((it, i) => {
          const x = PAD + i * (gw + 16); c.fillStyle = '#1c1f28'; rr(c, x, y, gw, b._h, 24); c.fill(); c.strokeStyle = it.border || '#2e3340'; c.lineWidth = 2; c.stroke();
          c.textAlign = 'center'; c.fillStyle = '#8b91a3'; c.font = '700 26px ' + FONT; c.fillText(it.label, x + gw / 2, y + 48);
          c.fillStyle = it.color || '#eceef2'; let fs = 44; c.font = '900 ' + fs + 'px ' + FONT; while (c.measureText(it.value).width > gw - 24 && fs > 22) { fs -= 2; c.font = '900 ' + fs + 'px ' + FONT; }
          c.fillText(it.value, x + gw / 2, y + 110); c.textAlign = 'left';
        });
      } else if (b.t === 'players') {
        b.rows.forEach((r, i) => {
          const yy = y + i * 112; c.fillStyle = r.me ? 'rgba(109,59,255,.22)' : '#1c1f28'; rr(c, PAD, yy, IW, 100, 24); c.fill(); c.strokeStyle = r.me ? '#8b6bff' : '#2e3340'; c.lineWidth = 2; c.stroke();
          c.fillStyle = r.color || '#8b91a3'; c.font = '900 44px ' + FONT; c.textAlign = 'center'; c.fillText(String(r.rank), PAD + 52, yy + 66); c.textAlign = 'left';
          const im = imgs.get(r), ax = PAD + 104, ay = yy + 14;
          c.save(); rr(c, ax, ay, 72, 72, 18); c.clip(); if (im) c.drawImage(im, ax, ay, 72, 72); else { c.fillStyle = '#2e3340'; c.fillRect(ax, ay, 72, 72); c.fillStyle = '#8b91a3'; c.font = '800 36px ' + FONT; c.textAlign = 'center'; c.fillText(Array.from(r.name || '?')[0], ax + 36, ay + 50); c.textAlign = 'left'; } c.restore();
          c.fillStyle = '#eceef2'; c.font = '800 34px ' + FONT; let nm = r.name || ''; while (c.measureText(nm).width > 380 && nm.length > 2) nm = nm.slice(0, -1); if (nm !== r.name) nm += '…'; c.fillText(nm, ax + 92, yy + (r.sub ? 46 : 62));
          if (r.sub) { c.fillStyle = '#8b91a3'; c.font = '600 24px ' + FONT; let sb = r.sub; while (c.measureText(sb).width > 380 && sb.length > 2) sb = sb.slice(0, -1); c.fillText(sb, ax + 92, yy + 82); }
          if (r.score != null) { c.textAlign = 'right'; c.fillStyle = r.scoreColor || '#eceef2'; c.font = '900 40px ' + FONT; c.fillText(String(r.score), W - PAD - 28, yy + 64); c.textAlign = 'left'; }
        });
      } else if (b.t === 'photo') {
        const im = imgs.get(b);
        if (im) { const x = (W - b._pw) / 2; c.save(); rr(c, x, y, b._pw, b._ph, 20); c.clip(); c.drawImage(im, x, y, b._pw, b._ph); c.restore(); c.strokeStyle = '#2e3340'; c.lineWidth = 2; rr(c, x, y, b._pw, b._ph, 20); c.stroke(); }
      } else if (b.t === 'text') {
        c.fillStyle = b.color || '#8b91a3'; c.font = (b.weight || 600) + ' ' + (b.size || 30) + 'px ' + FONT; c.textAlign = b.align === 'center' ? 'center' : 'left';
        b._l.forEach((l, i) => c.fillText(l, b.align === 'center' ? W / 2 : PAD, y + (b.size || 30) + i * (b.size || 30) * 1.45)); c.textAlign = 'left';
      }
      y += b._h + 22;
    }
    // ── 푸터: 해시태그 + 사이트 주소
    const fy = cv.height - FOOT + 30; c.fillStyle = 'rgba(255,255,255,.10)'; c.fillRect(PAD, fy - 22, IW, 2);
    c.fillStyle = '#9fb4ff'; c.font = '800 32px ' + FONT; c.fillText(TAGS.join('  '), PAD, fy + 40);
    c.fillStyle = '#8b91a3'; c.font = '600 26px ' + FONT; c.fillText((o.url || SITE).replace(/^https?:\/\//, ''), PAD, fy + 88);
    return new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('toBlob')), 'image/png'));
  }

  function textOf(o) { return [o.title + (o.sub ? ' · ' + o.sub : '')].concat(o.lines || []).filter(Boolean).join('\n') + '\n\n' + TAGS.join(' ') + '\n' + (o.url || SITE); }

  async function open(o) {
    css(); o = Object.assign({ file: 'srcup-result' }, o || {}, { url: SITE });
    const ov = document.createElement('div'); ov.className = 'srsh';
    ov.innerHTML = '<div class="bx"><div class="ld">' + T('making') + '</div></div>';
    document.body.appendChild(ov);
    const bx = ov.firstChild, close = () => ov.remove();
    ov.addEventListener('click', e => { if (e.target === ov) close(); });
    let blob, url;
    try { blob = await render(o); url = URL.createObjectURL(blob); } catch (e) { bx.innerHTML = '<div class="ld">' + T('fail') + '</div><div class="bt"><button class="wd" id="x">' + T('close') + '</button></div>'; bx.querySelector('#x').onclick = close; return; }
    const txt = textOf(o), file = new File([blob], o.file + '.png', { type: 'image/png' });
    const canFile = !!(navigator.canShare && navigator.canShare({ files: [file] })), canShare = !!navigator.share;
    bx.innerHTML = '<img alt="">' + '<div class="bt">'
      + '<button class="pr" id="sv">💾 ' + T('save') + '</button>'
      + (canShare ? '<button class="pr" id="sh">📤 ' + T('share') + '</button>' : '<button id="ct">🏷️ ' + T('copyTxt') + '</button>')
      + '<button id="cp">📋 ' + T('copy') + '</button>'
      + (canShare ? '<button id="ct">🏷️ ' + T('copyTxt') + '</button>' : '<a class="b" id="st" href="' + o.url + '" target="_blank" rel="noopener">🔗 ' + T('site') + '</a>')
      + (canShare ? '<a class="b" id="st" href="' + o.url + '" target="_blank" rel="noopener">🔗 ' + T('site') + '</a><button id="x">' + T('close') + '</button>' : '<button class="wd" id="x">' + T('close') + '</button>')
      + '</div><div class="tx" id="msg"></div>';
    bx.querySelector('img').src = url;
    const msg = m => { bx.querySelector('#msg').textContent = m; };
    const done = () => { try { URL.revokeObjectURL(url); } catch (_) {} ov.remove(); };
    bx.querySelector('#x').onclick = done; ov.onclick = e => { if (e.target === ov) done(); };
    bx.querySelector('#sv').onclick = () => { const a = document.createElement('a'); a.href = url; a.download = o.file + '.png'; document.body.appendChild(a); a.click(); a.remove(); msg(T('saved')); };
    const sh = bx.querySelector('#sh'); if (sh) sh.onclick = async () => { try { await navigator.share(canFile ? { files: [file], text: txt } : { text: txt, url: o.url }); } catch (e) { /* 사용자가 닫음 */ } };
    bx.querySelector('#cp').onclick = async () => {
      try {
        try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob, 'text/plain': new Blob([txt], { type: 'text/plain' }) })]); msg(T('copied')); }
        catch (_) { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); msg(T('copiedImg')); }
      } catch (_) { msg(T('nocopy')); }
    };
    bx.querySelector('#ct').onclick = async () => { try { await navigator.clipboard.writeText(txt); msg(T('copiedTxt')); } catch (_) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); msg(T('copiedTxt')); } catch (e) { msg(T('nocopy')); } ta.remove(); } };
  }
  window.srShare = { open, SITE, TAGS, render };
})();
