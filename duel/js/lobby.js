let mkCap = 2;
async function renderMatches() {
  clearInterval(timer);
  $app.innerHTML = `<div class="row"><a class="pill" href="./">← 로비</a></div><h1><span>대전</span> 내역</h1><div class="mute" style="margin-bottom:8px">끝난 대전의 순위와 점수입니다. 결과 사진은 참가자와 운영진만 볼 수 있습니다.</div><div id="ml" class="mute">불러오는 중…</div>`;
  const box = document.getElementById('ml');
  try {
    const { data, error } = await sb.rpc('public_matches', { p_limit: 50 }); if (error) throw error;
    if (!data.length) { box.textContent = '끝난 대전이 없습니다.'; return; }
    box.className = ''; box.innerHTML = groupMatches(data).map(matchCard).join('');
  } catch (e) { box.textContent = '불러오지 못했습니다: ' + (e.message || e); }
}
async function renderLobby() {
  { const qs = new URLSearchParams(location.search); if (qs.get('match')) return renderMatch(qs.get('match')); if (qs.get('matches')) return renderMatches(); }
  clearInterval(timer);
  $app.innerHTML = `<div class="hello"><div class="who">${window.srAv ? srAv(me, 40, 'hav') : ''}<b>${esc(me.display_name)}</b><span> 님</span> <em class="devtag ${IS_PC ? 'pc' : 'mo'}">${window.SRCUP && SRCUP.icon ? SRCUP.icon(IS_PC ? 'monitor' : 'phone') : ''} ${IS_PC ? 'PC 사용 중' : '모바일 사용 중'}</em></div>${pcBlock() ? `<div class="mute" style="font-size:12px;margin-top:2px">${esc(T('PC 사용자는 성과 촬영에 대한 공정성을 위해 관전 모드만 지원합니다.'))}</div>` : `<div class="mute">방을 만들거나 열린 방에 참가하세요.</div>`}</div>
  <button id="mkopen" class="btn-block mkbig">＋ 방 만들기</button><div class="lbtiles"><a class="lbt hot" id="rkpill" href="rank.html"><span>${window.SRCUP && SRCUP.icon ? SRCUP.icon('trophy') : ''}</span><b>랭크 매치</b><small>${esc(T('1:1 정식 대전'))}</small></a><a class="lbt" href="?matches=1"><span>${window.SRCUP && SRCUP.icon ? SRCUP.icon('scroll') : ''}</span><b>대전 내역</b><small>${esc(T('지난 결과'))}</small></a><a class="lbt" href="songs.html"><span>${window.SRCUP && SRCUP.icon ? SRCUP.icon('music') : ''}</span><b>곡 열람</b><small>${esc(T('서열표·검색'))}</small></a>${me.role === 'admin' ? '<a class="lbt" href="admin.html"><span>' + (window.SRCUP && SRCUP.icon ? SRCUP.icon('wrench') : '') + '</span><b>운영</b><small>admin</small></a>' : ''}</div><div class="rmodal" id="mkmodal" hidden><div class="rbox mkcard"><b>방 만들기</b>
    <div class="mkmodes">
      <label class="mkm"><input type="radio" name="mode" value="random" ${mkMode === 'random' ? 'checked' : ''}><span class="mi">${window.SRCUP && SRCUP.icon ? SRCUP.icon('dice') : ''}</span><span class="mt"><b>랜덤 선곡</b><small>곡을 랜덤으로 뽑아서 진행합니다.</small></span></label>
      <label class="mkm"><input type="radio" name="mode" value="queue" ${mkMode === 'queue' ? 'checked' : ''}><span class="mi">${window.SRCUP && SRCUP.icon ? SRCUP.icon('clipboard') : ''}</span><span class="mt"><b>대기열 모드</b><small>곡을 예약해 순서대로 진행합니다. 기본은 모두 예약 가능.</small></span></label>
      <label class="checkrow" id="mkho" style="margin:4px 4px 0 40px;${mkMode === 'queue' ? '' : 'display:none'}"><input type="checkbox" id="mkhoc"> ${esc(T('방장만 곡 선택'))}</label>
    </div>
    <div class="mkcap"><div><b>인원수</b><small>방 안에서도 바꿀 수 있어요</small></div><div class="stepper"><button type="button" id="capm" aria-label="줄이기">−</button><b id="capv">${mkCap}</b><button type="button" id="capp" aria-label="늘리기">+</button></div><input id="cap" type="hidden" value="${mkCap}"></div>
    <details class="mkopt"><summary>방 이름 · 비밀번호 (선택)</summary>
      <label class="field"><span>방 이름</span><input id="nm" placeholder="예: 편하게 한 판" maxlength="30"></label>
      <label class="field" style="margin-top:10px"><span>비밀번호 (비우면 누구나 참가)</span><input id="pw" placeholder="비밀번호" maxlength="20"></label>
    </details>
    <button id="mk" class="btn-block">방 만들기</button><button id="mkx" class="ghost btn-block" style="margin-top:8px">닫기</button></div></div>
  <h2>열린 방</h2><div id="rooms" class="mute">불러오는 중…</div>
  <h2>${window.SRCUP && SRCUP.icon ? SRCUP.icon('trophy') : ''}랭크 매치 라이브</h2><div id="rklive" class="mute">불러오는 중…</div>
  <div class="lbfoot"><button class="ghost" id="out">로그아웃</button></div>`;
  sb.rpc('site_status').then(r => { const pl = document.getElementById('rkpill'); if (pl && r.data && r.data.rank_open === false && me.role !== 'admin') pl.remove(); }).catch(() => {});
  clearInterval(window._rkt);
  const loadRk = async () => {
    const el = document.getElementById('rklive'); if (!el) return clearInterval(window._rkt);
    try {
      const { data, error } = await sb.rpc('rank_live'); if (error) throw error;
      const l = data.filter(x => !x.mine); if (!songs.size && l.length) await loadSongs();
      el.className = ''; el.innerHTML = l.length ? l.map(x => `<a class="card" href="rank.html?watch=${esc(x.id)}" style="display:block;text-decoration:none;color:inherit"><div class="roomcard"><div class="grow"><b data-nt>${esc(x.n1)}</b> <span class="mute">${x.r1}</span> vs <b data-nt>${esc(x.n2)}</b> <span class="mute">${x.r2}</span><div class="mute"><span data-nt>${esc(songName(x.song_no))}</span> · <span>${x.status === 'playing' ? '플레이 중' : x.status === 'confirming' ? '결과 확인 중' : x.status === 'disputed' ? '운영진 검토 중' : '방금 종료'}</span></div></div><span class="pill">${window.SRCUP && SRCUP.icon ? SRCUP.icon('eye') : ''}관전하기</span></div></a>`).join('') : '<div class="card mute" style="text-align:center">지금 진행 중인 랭크 매치가 없어요.</div>';
    } catch (e) { el.className = 'mute'; el.textContent = ''; }
  };
  loadRk(); window._rkt = setInterval(loadRk, 8000);
  document.getElementById('out').onclick = async () => { sessionStorage.clear(); await sb.auth.signOut(); location.reload(); };
  document.querySelectorAll('input[name=mode]').forEach(r => { r.onchange = () => { mkMode = r.value; const h = document.getElementById('mkho'); if (h) h.style.display = mkMode === 'queue' ? '' : 'none'; }; });
  { const cv = document.getElementById('capv'), ci = document.getElementById('cap'), mv = d => { mkCap = Math.max(2, Math.min(16, mkCap + d)); cv.textContent = mkCap; ci.value = mkCap; }; document.getElementById('capm').onclick = () => mv(-1); document.getElementById('capp').onclick = () => mv(1); }
  if (pcBlock()) { const mkc = document.getElementById('mkmodal'), mkh = document.getElementById('mkopen'); if (mkc) mkc.remove(); if (mkh) mkh.remove(); }
  { const mm = document.getElementById('mkmodal'), mo = document.getElementById('mkopen'), mx = document.getElementById('mkx'); if (mm && mo) { mo.onclick = () => { mm.hidden = false; }; mx.onclick = () => { mm.hidden = true; }; mm.onclick = e => { if (e.target === mm) mm.hidden = true; }; } }
  let mkBusy = false; const mkEl0 = document.getElementById('mk'); if (mkEl0) mkEl0.onclick = async () => { if (mkBusy) return; mkBusy = true; const mkb = document.getElementById('mk'); if (mkb) mkb.disabled = true; try { $err.textContent = ''; const { data, error } = await sb.rpc('create_room', { p_mode: document.querySelector('input[name=mode]:checked').value, p_password: document.getElementById('pw').value || null, p_name: document.getElementById('nm').value || null, p_slots: Math.max(2, Math.min(16, Number(document.getElementById('cap').value) || 2)) }); if (error) throw error; if (document.querySelector('input[name=mode]:checked').value === 'random') { try { await sb.rpc('set_filter', { p_room: data.id, p_filter: { pool: 'oni', levels: [], grades: { 8: [], 9: [], 10: [] }, cats: [], plat: ['NAC'] } }); } catch (e) {} } { try { const nr = await sb.functions.invoke('notify-room', { body: { room: data.id } }); if (!nr.error && nr.data && nr.data.saved === false) sessionStorage.setItem('notifyErr', nr.data.warn || '메시지 ID 저장 실패(갱신·삭제 불가)'); if (nr.error) { let m = nr.error.message || String(nr.error); try { const j = await nr.error.context.json(); m = j.error || m; } catch (e) {} sessionStorage.setItem('notifyErr', m); } } catch (e) { sessionStorage.setItem('notifyErr', String(e && e.message || e)); } } { const hc = document.getElementById('mkhoc'); if (hc && hc.checked && data.mode === 'queue') { try { await sb.rpc('set_host_only', { p_room: data.id, p_on: true }); } catch (e) {} } } go(data.id); } catch (e) { fail(e); mkBusy = false; if (mkb) mkb.disabled = false; } };
  let loadBusy = false, loadAgain = false;
  const load = async () => {
    if (loadBusy) { loadAgain = true; return; }
    loadBusy = true;
    try {
      const cl = await sb.rpc('cleanup_rooms'); if (cl.error) throw new Error('방 정리 실패: ' + cl.error.message);
      dsync();
      const since = new Date(Date.now() - 6 * 3600e3).toISOString();
      const { data, error } = await sb.from('rooms').select('id,code,name,mode,config,status,locked,host_id,created_at,room_players(profile_id,status,profiles(display_name,equipped_titles,avatar_url,avatar_deco,show_deco,frame_id,is_dummy))')
        .in('status', ['waiting', 'picking', 'playing']).gte('created_at', since).order('created_at', { ascending: false });
      if (error) throw error;
      const el = document.getElementById('rooms'); if (!el) return;
      el.className = '';
      { const seen = new Set(); for (let k = data.length - 1; k >= 0; k--) { if (seen.has(data[k].id)) data.splice(k, 1); else seen.add(data[k].id); } }
      { const ids = data.map(r => r.id).join(','); if (el.dataset.ids !== ids) { el.dataset.ids = ids; el.innerHTML = ''; } }
      morphInto(el, data.length ? data.map(r => {
        const pl = (r.room_players || []).filter(p => p.status === 'joined' || p.status === 'ready'), pres = (r.room_players || []).filter(p => p.status === 'joined' || p.status === 'ready' || p.status === 'spectator'), nSp = pres.length - pl.length;
        const hp = pres.find(p => p.profile_id === r.host_id)?.profiles, host = hp?.display_name || '?', ht = window.SRTITLES && (hp?.equipped_titles || []).map(id => SRTITLES.byId(id)).find(Boolean);
        const mine = pres.some(p => p.profile_id === me.id), full = pl.length >= capOf(r);
        const spec = !mine && (r.status !== 'waiting' || full || pcBlock()), label = mine ? '입장' : (spec ? '관전' : '참가');
        return `<div class="card"><div class="roomcard">${window.srAv ? srAv(hp, 44, 'rav') : ''}<div class="grow"><b>${esc(r.name || host + ' 님의 방')}</b> ${r.locked ? `<span class="chip lock">${window.SRCUP && SRCUP.icon ? SRCUP.icon('lock') : ''}</span>` : ''}<div class="chips"><span class="chip s-${esc(r.status)}">${esc(STATUS_KO[r.status] || r.status)}</span><span class="chip status">${modeLabel(r.mode)}</span><span class="chip status">${r.config && r.config.win === 'accuracy' ? '가+불가' : '점수 합계'}</span><span class="chip status">${pl.length}/${capOf(r)}명</span>${nSp ? `<span class="chip status">${window.SRCUP && SRCUP.icon ? SRCUP.icon('eye') : ''} ${nSp}</span>` : ''}</div><div class="mute" style="margin-top:4px">방장 ${esc(host)}${ht ? ' ' + SRTITLES.chip(ht, T, 'tmini') : ''}</div>${window.srAv && pl.length > 1 ? `<div class="avstack">${pl.slice(0, 6).map(x => srAv({ ...x.profiles, avatar_deco: null }, 22)).join('')}${pl.length > 6 ? `<em>+${pl.length - 6}</em>` : ''}</div>` : ''}</div><button data-room="${r.id}" data-locked="${r.locked && !mine ? 1 : 0}" ${spec ? 'data-spec="1"' : ''} style="flex:none">${label}</button></div></div>`;
      }).join('') : '<div class="card mute" style="text-align:center">지금 열린 방이 없습니다.<br>위에서 방을 만들어 상대를 기다려 보세요.</div>');
      el.querySelectorAll('[data-room]').forEach(btn => btn.onclick = async () => {
        try {
          $err.textContent = '';
          const pw = btn.dataset.locked === '1' ? await askText(T('비밀번호를 입력하세요'), T('비밀번호')) : null;
          if (btn.dataset.locked === '1' && pw === null) return;
          const { data: id, error } = await sb.rpc('join_room', { p_room: btn.dataset.room, p_password: pw, p_spectate: btn.dataset.spec === '1' });
          if (error) throw error; go(id);
        } catch (e) { fail(e); }
      });
    } catch (e) { fail(e); }
    finally { loadBusy = false; if (loadAgain) { loadAgain = false; setTimeout(load, 300); } }
  };
  await load();
  sb.channel('lobby').on('postgres_changes', { event: '*', schema: 'public', table: 'rooms' }, load)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_players' }, load).subscribe();
  timer = setInterval(load, 5000);
}
const STATUS_KO = { waiting: '대기 중', picking: '선곡 중', playing: '진행 중', done: '종료', void: '무효' };
function go(id) { location.href = location.pathname + '?room=' + id; }


