let fabMode = null, fabData = null, fabTick = null;
let fabConfirm = false, fabStarted = null;
function fabRpc(fn, args) { return sb.rpc(fn, args).then(r => { if (r.error) throw r.error; $app.dataset.sig = ''; refreshRoom(); return r; }).catch(e => { fail(e); throw e; }); }
function fabRender() {
  const d = fabData; const fm = document.getElementById('forcemodal');
  if (!d) { if (fm) fm.hidden = true; return; }
  const left = d.forceAt ? Math.ceil((d.forceAt - Date.now()) / 1000) : null, forcing = left !== null && left > -20;
  // 미준비 인원에게 뜨는 빨간 경고
  if (fm) {
    const show = forcing && left > 0 && d.amUnready;
    fm.hidden = !show;
    if (show) { document.getElementById('fmtext').textContent = T('레디를 하지 않으면 관전 모드로 전환됩니다!'); document.getElementById('fmcount').textContent = left; const fb = document.getElementById('fmready'); fb.onclick = async () => { fb.disabled = true; try { await fabRpc('set_ready', { p_room: d.room, p_ready: true }); } catch (e) {} fb.disabled = false; }; }
  }
  // 방장 클라이언트가 자동으로 시작을 호출
  if (d.isHost && forcing && fabStarted !== d.forceAt && (left <= 0 || d.allReady)) {
    fabStarted = d.forceAt;
    sb.rpc('start_play', { p_room: d.room, p_force: left > 0 ? false : true }).then(r => { if (r.error) { setTimeout(() => { fabStarted = null; }, 1500); if (!/too early|not ready/.test(r.error.message)) fail(r.error); } else { $app.dataset.sig = ''; refreshRoom(); } });
  }
  { const fb = document.querySelector('#songmini .sact button'); if (fb && fb.dataset.fc === '1') { if (left !== null && left > 0) fb.textContent = T('⏳ {0}초 뒤 시작', left); else { fb.dataset.fc = ''; } } }
  { const tm = document.querySelector('#songmini .tm'); if (tm) { const sl0 = d.deadline ? Math.max(0, Math.floor((d.deadline - Date.now()) / 1000)) : null; tm.textContent = sl0 == null ? '' : Math.floor(sl0 / 60) + ':' + String(sl0 % 60).padStart(2, '0'); } }
  const sheet = document.getElementById('fabsheet'); if (!sheet || sheet.hidden) return;
  const body = document.getElementById('fabbody'), title = document.getElementById('fabtitle');
  if (fabMode === 'song') {
    title.textContent = T(d.songTitle || '현재 곡');
    const sl = d.deadline ? Math.max(0, Math.floor((d.deadline - Date.now()) / 1000)) : null;
    const shtml = d.songHtml ? d.songHtml + (sl != null ? `<div class="mute stm" style="text-align:center;margin-top:8px">${esc(T('남은 시간'))} <span class="stv">${Math.floor(sl / 60)}:${String(sl % 60).padStart(2, '0')}</span></div>` : '') : `<p class="mute">${esc(T('아직 정해진 곡이 없어요.'))}</p>`, ssig = 'song|' + shtml.replace(/(<span class="stv">)[^<]*/, '$1');
    if (body.dataset.fsig !== ssig) { body.dataset.fsig = ssig; body.innerHTML = shtml; } else { const sv = body.querySelector('.stv'); if (sv && sl != null) sv.textContent = Math.floor(sl / 60) + ':' + String(sl % 60).padStart(2, '0'); }
    return;
  }
  title.textContent = T('준비');
  let act = '';
  if (d.isHost) {
    if (forcing && left > 0) act = `<div class="card forcebox"><b>${esc(T('곧 시작합니다'))}</b><div class="big">${left}</div><div class="mute">${esc(T('준비하지 않은 사람은 관전으로 전환돼요.'))}</div><button id="fabfcancel" class="ghost btn-block" style="margin-top:8px">${esc(T('시작 취소'))}</button></div>`;
    else if (d.allReady && d.canGo) act = `<button id="fabgo" class="btn-block" style="background:linear-gradient(135deg,#2563ff,#38b6ff);font-size:20px;font-weight:800">GO! ${esc(T('시작'))}</button>`;
    else if (!d.canStart) act = `<p class="mute">${esc(T('상대가 있어야 시작할 수 있어요.'))}</p>`;
    else if (fabConfirm) act = `<div class="card forcebox"><b style="color:#ff5a52">${esc(T('레디 하지 않은 플레이어가 있습니다!'))}</b><p>${esc(T('이대로 진행하시겠습니까?'))}</p><button id="fabforce" class="btn-block" ${d.readyCnt < 1 ? 'disabled' : ''}>${esc(T('시작 (10초 뒤 자동 시작)'))}</button><button id="fabfno" class="ghost btn-block" style="margin-top:8px">${esc(T('취소'))}</button>${d.readyCnt < 1 ? `<p class="mute">${esc(T('준비한 사람이 없어요.'))}</p>` : ''}</div>`;
    else act = `<button id="fabstart" class="ghost btn-block">▶ ${esc(T('현재 인원으로 시작'))}</button>`;
  } else if (d.canReady) act = `<button id="fabready" class="btn-block ${d.iReady ? 'ghost' : ''}" ${d.iReady ? '' : 'style="background:linear-gradient(135deg,#2f9d5b,#5bd68a)"'}>${esc(T(d.iReady ? '준비 취소' : '✅ 준비'))}</button>`;
  const rhtml = act + `<div style="margin-top:10px">${d.rows.map(r => `<div class="rowc"><span>${esc(r.name)}${r.host ? ' <span class="chip status">' + esc(T('방장')) + '</span>' : ''}</span><span class="${r.host || r.ready ? 'rc-on' : 'rc-off'}">${esc(T(r.host ? '방장' : r.ready ? '✔ 준비 완료' : '대기 중'))}</span></div>`).join('')}</div>`;
  const rsig = 'ready|' + rhtml.replace(/(<div class="big">)\d+/, '$1');
  if (body.dataset.fsig === rsig) { const bg = body.querySelector('.big'); if (bg && forcing && left > 0) bg.textContent = left; return; }
  body.dataset.fsig = rsig; body.innerHTML = rhtml;
  const go = (id, f) => { const e = document.getElementById(id); if (e) e.onclick = f; };
  go('fabready', async ev => { ev.target.disabled = true; try { await fabRpc('set_ready', { p_room: d.room, p_ready: !d.iReady }); } catch (e) {} });
  go('fabgo', async ev => { ev.target.disabled = true; try { await fabRpc('start_play', { p_room: d.room }); document.getElementById('fabsheet').hidden = true; } catch (e) { ev.target.disabled = false; } });
  go('fabstart', () => { fabConfirm = true; fabRender(); });
  go('fabfno', () => { fabConfirm = false; fabRender(); });
  go('fabforce', async ev => { ev.target.disabled = true; try { fabConfirm = false; await fabRpc('force_start_begin', { p_room: d.room }); } catch (e) {} });
  go('fabfcancel', async () => { try { fabStarted = null; await fabRpc('force_start_cancel', { p_room: d.room }); } catch (e) {} });
}
function fabUpdate(d) {
  fabData = d; const box = document.getElementById('fabs'); if (!box) return;
  box.hidden = false;
  const sf = {}, rf = document.getElementById('readyfab'), sheet = document.getElementById('fabsheet');
  { const sm = document.getElementById('songmini'); sm.hidden = !d.songMini && !d.guide && !d.nav && !d.emo && !(d.isHost && d.forceAt && d.forceAt > Date.now()); { const se = sm.querySelector('.semo'); if (se) { se.hidden = !d.emo; if (d.emo && !se.firstChild) { se.innerHTML = emoBarHtml(); se.querySelectorAll('[data-emo]').forEach(b => b.onclick = () => emoSend(b.dataset.emo)); } } } { const sa = sm.querySelector('.sact'); if (sa) { const fl = d.forceAt ? Math.ceil((d.forceAt - Date.now()) / 1000) : null; if (d.isHost && fl !== null && fl > 0) { sa.hidden = false; const fb = sa.querySelector('button'); fb.textContent = T('⏳ {0}초 뒤 시작', fl); fb.disabled = true; fb.dataset.fc = '1'; } else if (d.nav) { sa.querySelector('button').dataset.fc = ''; sa.hidden = false; const b = sa.querySelector('button'); b.textContent = d.nav.label; b.disabled = !!d.nav.disabled; b.onclick = async () => { b.disabled = true; try { await fabRpc(d.nav.rpc, d.nav.args); } catch (e) { b.disabled = false; } }; } else { sa.hidden = true; } } } { const sg = sm.querySelector('.sg'), sr = sm.querySelector('.sr'); sg.hidden = !d.guide; if (d.guide) { sg.querySelector('b').textContent = d.guide[0]; sg.querySelector('span').textContent = d.guide[1] || ''; } sr.hidden = !d.songMini; } if (d.songMini) { sm.querySelector('.smk').textContent = d.songMini.kind; { const sc = sm.querySelector('.sc'); if (sc.dataset.k !== d.songMini.key) { sc.dataset.k = d.songMini.key; sc.innerHTML = d.songMini.html; } } } }
  rf.hidden = !d.showReady;
  { const gf = document.getElementById('gearfab'); gf.hidden = !d.showGear; gf.onclick = () => { const sc = document.querySelector('.setcard'); if (sc) sc.open = true; }; }
  const isGo = d.isHost && d.allReady && d.canGo;
  rf.classList.toggle('on', !d.isHost && !!d.iReady); rf.classList.toggle('go', isGo);
  const bd = document.getElementById('readybadge'); bd.hidden = !d.showReady || isGo; bd.textContent = d.readyN + '/' + d.readyTot;
  rf.firstChild.nodeValue = isGo ? 'GO!' : d.isHost ? T('▶ 시작') : T('✅ 준비');
  sf.onclick = () => { fabMode = 'song'; sheet.hidden = false; document.getElementById('chatsheet').hidden = true; fabRender(); };
  rf.onclick = async () => {
    if (isGo && !(d.forceAt && d.forceAt > Date.now())) { rf.disabled = true; try { await fabRpc('start_play', { p_room: d.room }); } catch (e) {} rf.disabled = false; return; }
    fabMode = 'ready'; sheet.hidden = false; document.getElementById('chatsheet').hidden = true; fabRender();
  };
  document.getElementById('fabclose').onclick = () => { sheet.hidden = true; fabConfirm = false; };
  if (!fabTick) fabTick = setInterval(fabRender, 1000);
  if (sheet.hidden === false && ((fabMode === 'song' && sf.hidden) || (fabMode === 'ready' && rf.hidden))) sheet.hidden = true;
  fabRender();
}

// 곡이 정해질 때 모두에게 뜨는 추첨 연출
function fxClose(w) { try { if (w && w.parentNode) w.remove(); } catch (e) {} if (!document.getElementById('drawfx')) document.body.classList.remove('fxon'); }
function drawFx(pre) {
  try {
    const old = document.getElementById('drawfx'); if (old) old.remove();
    const nos = [...songs.keys()]; if (!nos.length) return;
    const w = document.createElement('div'); w.id = 'drawfx';
    w.innerHTML = `<div class="dfbox"><div class="dft">${esc(T('선곡 결정!'))}</div><div class="dfr"></div></div>`;
    document.body.appendChild(w); document.body.classList.add('fxon'); setTimeout(() => fxClose(w), 9000);
    const box = w.querySelector('.dfr'), reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    box.innerHTML = `<div class="dfcard">${songCard(pre.song_no, pre.difficulty, '')}</div>`;
    const cardEl = box.querySelector('.song-card');
    const show = (no, df) => { const t = document.createElement('div'); t.innerHTML = songCard(no, df, ''); const n = t.firstElementChild, nb = n.querySelector('.song-diff-badge'), ob = cardEl.querySelector('.song-diff-badge'); ob.className = nb.className; ob.innerHTML = nb.innerHTML; cardEl.querySelector('.song-body').innerHTML = n.querySelector('.song-body').innerHTML; cardEl.querySelectorAll('.song-title-jp,.song-title-kr').forEach(el => { let f = parseFloat(getComputedStyle(el).fontSize) || 18; while (el.scrollWidth > el.clientWidth + 1 && f > 9) { f -= 1; el.style.fontSize = f + 'px'; } }); };
    show(pre.song_no, pre.difficulty);
    w.onclick = () => fxClose(w);
    const done = () => { show(pre.song_no, pre.difficulty); w.classList.add('done'); setTimeout(() => { w.classList.add('out'); setTimeout(() => fxClose(w), 400); }, 1800); };
    if (reduce) { done(); return; }
    let t = 0, step = 55;
    const tick = () => {
      if (!document.getElementById('drawfx')) return;
      if (t >= 1900) return done();
      const no = nos[Math.floor(Math.random() * nos.length)], s0 = songs.get(no);
      show(no, s0 && s0.ura && Math.random() < .3 ? 'ura' : 'oni');
      t += step; step = Math.round(step * 1.13) + 2; setTimeout(tick, step);
    };
    tick();
  } catch (e) {}
}
