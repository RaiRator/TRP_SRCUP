// 랭크 매치 연출: 콜로세움 무대, 곡 뽑기 연출, 결과 공개 연출
(function () {
  const REDUCE = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const esc2 = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n).toLocaleString(SRI.loc);
  const seen = k => { try { return sessionStorage.getItem('rkfx:' + k); } catch (_) { return null; } };
  const mark = k => { try { sessionStorage.setItem('rkfx:' + k, '1'); } catch (_) {} };
  let layer = null, tmr = [];
  function open(html, cls) {
    close(); layer = document.createElement('div'); layer.id = 'fxl'; layer.className = cls || ''; layer.innerHTML = html; document.body.appendChild(layer);
    layer.onclick = () => close(); document.body.classList.add('fxon'); return layer;
  }
  function close() { tmr.forEach(clearTimeout); tmr = []; if (layer) { layer.remove(); layer = null; } document.body.classList.remove('fxon'); }
  const at = (ms, f) => tmr.push(setTimeout(f, ms));
  const tick = el => { if (!el) return; };

  // 무대: 왼쪽/오른쪽 선수 패널. side = {n, r, tier, sc, state('wait'|'done'|null), win, delta}
  window.arenaHdr = function (a, b, o) {
    o = o || {};
    const side = (s, cls, dc = window.srDeco && s.p ? srDeco(s.p) : '') => `<div class="fgt ${cls} ${s.win ? 'win' : ''} ${s.lose ? 'lose' : ''}"><div class="fav${dc ? ' hasdeco' : ''}">${s.av && /^https:\/\/cdn\.discordapp\.com\//.test(s.av) ? `<img src="${esc2(s.av)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span class="fin">${esc2([...String(s.n || '?')][0] || '?')}</span>${dc}${s.win ? '<i>👑</i>' : ''}</div><b data-nt>${esc2(s.n)}</b><span class="frt">${s.tier ? esc2(s.tier) + ' · ' : ''}${s.r != null ? num(s.r) : ''}</span>${s.sc !== undefined ? `<div class="fsc">${s.sc}</div>` : ''}${s.delta != null ? `<div class="fdl ${s.delta >= 0 ? 'up' : 'dn'}">${s.delta >= 0 ? '+' : ''}${s.delta}</div>` : ''}</div>`;
    return `<div class="arena"><div class="torch l"></div><div class="torch r"></div><div class="crowd"></div><div class="atitle">ARENA</div>
      <div class="afight">${side(a, 'L')}<div class="avs"><b>VS</b>${o.mid || ''}</div>${side(b, 'R')}</div>${o.song ? `<div class="asong">${o.song}</div>` : ''}${o.foot || ''}</div>`;
  };

  // 곡 뽑기 연출 (사설방과 같은 연출): pool [{song_no,diff}], song {song_no,diff}, card(no,diff) → 곡 카드 HTML
  window.fxDraw = function (key, pool, song, card, done) {
    if (seen('d:' + key)) return done && done(); mark('d:' + key);
    close();
    const w = document.createElement('div'); w.id = 'drawfx'; layer = w;
    w.innerHTML = `<div class="dfbox"><div class="dft">${esc2(SRI.T('선곡 결정!'))}</div><div class="dfr"></div></div>`;
    document.body.appendChild(w); document.body.classList.add('fxon');
    const box = w.querySelector('.dfr'); box.innerHTML = `<div class="dfcard">${card(song.song_no, song.diff)}</div>`;
    const cardEl = box.querySelector('.song-card');
    const show = (no, df) => {
      const t = document.createElement('div'); t.innerHTML = card(no, df); const n = t.firstElementChild;
      const nb = n.querySelector('.song-diff-badge'), ob = cardEl.querySelector('.song-diff-badge'); ob.className = nb.className; ob.innerHTML = nb.innerHTML;
      const oj = cardEl.querySelector('.song-title-jp'); oj.textContent = n.querySelector('.song-title-jp').textContent;
      let kr = cardEl.querySelector('.song-title-kr'); const nk = n.querySelector('.song-title-kr');
      if (nk) { if (!kr) { kr = document.createElement('div'); kr.className = 'song-title-kr'; oj.after(kr); } kr.textContent = nk.textContent; } else if (kr) kr.remove();
      const nd = n.querySelector('.song-cat-dot'), od = cardEl.querySelector('.song-cat-dot'); if (nd && od) od.className = nd.className;
      oj.style.fontSize = ''; let fs = 22; while (oj.scrollWidth > oj.clientWidth + 1 && fs > 9) { fs--; oj.style.fontSize = fs + 'px'; }
    };
    show(song.song_no, song.diff);
    const fin = () => { show(song.song_no, song.diff); w.classList.add('done'); tmr.push(setTimeout(() => { w.classList.add('out'); tmr.push(setTimeout(() => { close(); done && done(); }, 400)); }, 1800)); };
    w.onclick = () => { close(); done && done(); };
    if (REDUCE || !pool.length) return fin();
    let t = 0, step = 55;
    const loop = () => { if (layer !== w) return; if (t >= 1900) return fin(); const x = pool[Math.floor(Math.random() * pool.length)]; show(x.song_no, x.diff); t += step; step = Math.round(step * 1.13) + 2; tmr.push(setTimeout(loop, step)); };
    loop();
  };

  // 결과 공개: 사설방 결과 발표와 같은 연출 (네온 무대 → 타이틀 → 순위 줄 공개)
  // r = {n1,n2,sc1,sc2,w(1|2|0),final,me(1|2|null),d1,d2}
  window.fxReveal = function (key, r, done) {
    if (seen('r:' + key)) return done && done(); mark('r:' + key);
    close();
    const lead = r.w, meLose = r.me && lead && lead !== r.me;
    const rows = [[1, r.n1, r.sc1, r.d1], [2, r.n2, r.sc2, r.d2]]; if (lead === 2) rows.reverse();
    const rowHtml = rows.map((x, i) => `<div class="rankrow big${(!lead || i === 0) ? ' r1' : ''}"><span class="rk">${!lead ? '🤝' : i === 0 ? '🥇' : '🥈'}</span><span class="rn" data-nt>${esc2(x[1])}${r.me === x[0] ? ' <small>(' + esc2(SRI.T('나')) + ')</small>' : ''}</span><span class="rt">${num(x[2])}${x[3] != null ? ` <small style="color:${x[3] >= 0 ? '#5bd68a' : '#ff8a82'}">(${x[3] >= 0 ? '+' : ''}${x[3]})</small>` : ''}</span></div>`).join('');
    const title = SRI.T(r.final ? '결과발표' : '점수공개');
    const stage = `<div class="rstage"><div class="rfx"><div class="rgrid"></div><div class="rlines"></div><div class="rpanel"><div class="rpanel-in"><div class="rzwrap"><img class="rbgin" src="img/logo-bg.webp" alt=""><img class="rfaceimg" src="img/${meLose ? 'mascot-shock' : 'mascot-face'}.webp" alt=""></div><div class="rburst"></div></div></div></div><div class="rtitle"><div class="rkick"><i></i>RESULT<i></i></div><div class="rmain">${[...title].map((c, i) => `<span class="ch" style="animation-delay:${(1.5 + i * 0.075).toFixed(3)}s">${esc2(c)}</span>`).join('')}</div><div class="rbar"></div></div><div class="rfx"><div class="rneon t"></div><div class="rneon b"></div><i class="rspark" style="left:14%;top:24%"></i><i class="rspark" style="left:82%;top:30%;animation-delay:.05s"></i><i class="rspark" style="left:70%;top:62%;animation-delay:.1s"></i></div><div class="rflash"></div></div>`;
    const nm = lead === 1 ? r.n1 : r.n2;
    const head = !lead ? SRI.T('무승부') : r.final ? (r.me ? SRI.T(r.me === lead ? '승리!' : '패배') : SRI.T('{0} 승리!', nm)) : (r.me ? SRI.T(r.me === lead ? '이겼어요!' : '졌어요...') : SRI.T('{0} 우세!', nm));
    const w = document.createElement('div'); w.className = 'rmodal rseqm'; w.id = 'fxl'; layer = w;
    w.innerHTML = `${stage}<div class="rbox rbox-in rseq" style="--n:2"><div class="rhd ${r.me && lead ? (r.me === lead ? 'w' : 'l') : lead ? 'w' : ''}" data-nt>${esc2(head)}</div>${rowHtml}${r.final ? '' : `<div class="mute" style="text-align:center;margin-top:8px">${esc2(SRI.T('(확인이 끝나면 확정돼요)'))}</div>`}${r.final && !r.practice && window.srShare ? `<button class="btn-block ghost" id="fxshare" type="button" style="margin-top:12px;width:100%">📸 ${esc2(SRI.T('결과 이미지 저장·공유'))}</button>` : ''}<button class="btn-block rseqok" id="fxok" style="margin-top:10px;width:100%">${esc2(SRI.T('확인'))}</button></div>`;
    document.body.appendChild(w); document.body.classList.add('fxon');
    w.querySelector('#fxok').onclick = () => { close(); done && done(); };
    const fxs = w.querySelector('#fxshare'); if (fxs) fxs.onclick = () => {
      const d0 = new Date(), won = r.me && lead && r.me === lead, res = !lead ? SRI.T('무승부') : r.me ? SRI.T(won ? '승리!' : '패배') : head, ord = [rows[0], rows[1]];
      const row = (x, i) => ({ rank: !lead ? '=' : i + 1, name: x[1], img: x[0] === 1 ? r.a1 : r.a2, score: num(x[2]), sub: x[3] != null ? (x[3] >= 0 ? '+' : '') + x[3] : '', color: !lead ? '#c0c8d8' : i === 0 ? '#ffd23f' : '#8b91a3', me: r.me === x[0] });
      srShare.open({ title: SRI.T('랭크 매치 결과'), sub: d0.getFullYear() + '.' + String(d0.getMonth() + 1).padStart(2, '0') + '.' + String(d0.getDate()).padStart(2, '0'), file: 'srcup-rank', url: location.origin + location.pathname.replace(/[^/]*$/, ''),
        lines: (r.song ? [r.song] : []).concat([ord[0][1] + ' ' + num(ord[0][2]) + ' vs ' + ord[1][1] + ' ' + num(ord[1][2]) + ' · ' + res]),
        blocks: (r.song ? [{ t: 'text', text: r.song, size: 34, color: '#eceef2', weight: 800 }] : []).concat([{ t: 'players', rows: ord.map(row) }, { t: 'text', text: res, size: 40, color: !lead ? '#c0c8d8' : won ? '#ffd23f' : '#8b91a3', weight: 900, align: 'center' }]) });
    };
  };

  window.fxClose = close;
})();
