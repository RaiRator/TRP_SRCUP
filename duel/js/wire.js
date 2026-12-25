// 모바일에서 네트워크·사진 처리가 멈춰도 버튼이 영원히 잠기지 않도록 시간 제한
const withTO = (p, ms) => Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error('시간이 오래 걸려요. 네트워크를 확인하고 다시 눌러 주세요. (사진이 올라갔다면 다시 올리지 않아요)')), ms))]);
function evText(e, pname) {
  const who = e.actor ? pname(e.actor) : '';
  return ({ joined: T('{0} 입장', who), host_left: T('방장이 나감'), left: T('{0} 나감', who), host_transferred: T('방장 변경'), kicked: T('{0} 이(가) 강퇴함', who), rerolled: T('곡 리롤됨 ({0})', songName((e.payload||{}).song_no)), reroll_vote: T('{0} 리롤 찬성', who), game_started: T('경기 시작'), slot: '', song_revealed: T('곡 공개 ({0})', songName((e.payload||{}).song_no)), submitted: T('{0} 제출', who), reported: T('{0} 신고', who), finished: T('경기 종료'), void: T('경기 무효'), picks_started: T('선곡 시작'), seat_moved: T('자리 변경'), spectating: T('관전으로 전환'), ready_changed: T('준비 변경'), idle_closed: T('1시간 동안 조작이 없어 방이 닫힘'), queue_added: T('대기열에 곡 추가'), queue_removed: T('대기열에서 곡 취소'), settings_changed: T('방 설정 변경'), picked: T('{0} 선곡 완료', who), forfeit: T('{0} 곡 미선택 (패배)', who), report_resolved: T('운영진 신고 처리') })[e.type] || e.type;
}
function wire(room, sl) {
  const q = s => document.querySelector(s), rpc = async (fn, args) => { const ab = document.activeElement; const lock = ab && ab.tagName === 'BUTTON' && !ab.disabled ? ab : null; if (lock) lock.disabled = true; try { const { error } = await sb.rpc(fn, args); if (error) throw error; $app.dataset.sig = ''; refreshRoom(); } catch (e) { fail(e); if (lock) lock.disabled = false; } };
  document.querySelectorAll('[data-xfer]').forEach(b => b.onclick = () => { if (confirm(T('방장을 넘길까요?'))) rpc('transfer_host', { p_room: roomId, p_target: b.dataset.xfer }); });
  document.querySelectorAll('[data-sendspec]').forEach(b => b.onclick = () => rpc('send_to_spectate', { p_room: roomId, p_target: b.dataset.sendspec }));
  document.querySelectorAll('[data-kick]').forEach(b => b.onclick = () => rpc('kick_player', { p_room: roomId, p_target: b.dataset.kick }));
  const rj = q('#rejoin'); if (rj) rj.onclick = async () => { try { const pw = rj.dataset.locked === '1' ? await askText(T('비밀번호를 입력하세요'), T('비밀번호')) : null; if (rj.dataset.locked === '1' && pw === null) return; const { error } = await sb.rpc('join_room', { p_room: roomId, p_password: pw, p_spectate: rj.dataset.spec === '1' }); if (error) throw error; $app.dataset.sig = ''; refreshRoom(); } catch (e) { fail(e); } };
  const lv = q('#leave'); if (lv) lv.onclick = async () => { if (lv.dataset.warn === '1' && !confirm(T('나가면 바로 아래 번호의 참가자가 방장이 됩니다. 나갈까요?'))) return; try { const lr = await sb.rpc('leave_room', { p_room: roomId }); if (lr.error) throw lr.error; await dsync(true); location.href = location.pathname; } catch (e) { fail(e); } };
  document.querySelectorAll('[data-keep-radio]').forEach(i => i.onchange = () => { draft[i.name] = i.value; });
  bindFilter();
  const rb = q('#repbtn'); if (rb) rb.onclick = () => { const rc = q('.repcard'); if (rc) rc.open = true; };
  const og = q('#opengear'); if (og) og.addEventListener('click', () => { cardSel = null; const sc = q('.setcard'); if (sc) sc.open = true; $app.dataset.sig = ''; refreshRoom(); });
  const gr = q('#gear'); if (gr) gr.onclick = () => { const sc = q('.setcard'); if (sc) sc.open = true; };
  const da = q('#dadd'); if (da) da.onclick = () => rpc('add_dummy', { p_room: roomId });
  document.querySelectorAll('[data-drm]').forEach(a => a.onclick = ev => { ev.preventDefault(); rpc('remove_dummy', { p_room: roomId, p_target: a.dataset.drm }); });
  const ss = q('#saveset'); if (ss) ss.onclick = async () => { const rv = n => (q(`input[name="${n}"]:checked`) || {}).value; const mode = rv('s-mode'), f = curFilter(); { const tv = String(q('#s-t').value).trim(), pv = q('#s-pk') ? String(q('#s-pk').value).trim() : '15'; if (!/^\d+$/.test(tv) || +tv < 1 || +tv > 60) return toast('제한 시간은 1~60분의 정수(소수점 없이)로 입력해 주세요.'); if (!/^\d+$/.test(pv)) return toast('선곡 제한은 소수점 없는 정수(초)로 입력해 주세요.'); } draft = {}; { const sc0 = q('.setcard'); if (sc0) sc0.open = false; } try { $err.textContent = ''; const r0 = await sb.rpc('set_filter', { p_room: roomId, p_filter: f }); if (r0.error) throw r0.error; { const sq = q('#s-sq'); if (sq && sq.checked !== !!((curRoom && curRoom.config) || {}).spec_queue) { const rq = await sb.rpc('set_spec_queue', { p_room: roomId, p_on: sq.checked }); if (rq.error) throw rq.error; } } const cv = q('#s-capv'); if (cv && Number(cv.textContent) !== Number(cv.dataset.cap)) { const r1 = await sb.rpc('set_slots', { p_room: roomId, p_slots: Number(cv.textContent) }); if (r1.error) throw r1.error; } } catch (e) { return fail(e); } rpc('update_room', { p_room: roomId, p_name: q('#s-nm').value, p_mode: mode, p_password: q('#s-pw').value || null, p_clear_password: !!(q('#s-clr') && q('#s-clr').checked), p_t1: Math.max(30, Math.round(Number(q('#s-t').value) * 60) - (mode === 'pick' ? 30 : 0)), p_t2: 30, p_pick: Math.round(Number(q('#s-pk').value)), p_win: rv('s-win') }); };
  const sp = q('#startpick'); if (sp) sp.onclick = () => rpc('start_picks', { p_room: roomId });
  const go = id => { location.href = location.pathname + '?room=' + id; };
  const ag = q('#again'); if (ag) ag.onclick = () => rpc('continue_room', { p_room: roomId });
  [q('#closeroom'), q('#closeroom2'), q('#closeroom3')].forEach(b => { if (b) b.onclick = async () => { if (!confirm(T('방을 닫으면 모두 로비로 나갑니다. 닫을까요?'))) return; try { const { error } = await sb.rpc('close_room', { p_room: roomId }); if (error) throw error; location.href = location.pathname; } catch (e) { fail(e); } }; });
  { const cv = q('#s-capv'); if (cv) { const mv = d => { const n = Number(cv.textContent) + d, pc = (window._players || []).length; if (n < 2 || n > 16) return; if (n < pc) return toast(T('현재 인원({0}명)보다 적게 설정할 수 없어요.', pc)); cv.textContent = n; }; q('#s-capm').onclick = () => mv(-1); q('#s-capp').onclick = () => mv(1); } }
  document.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => {
    const seat = Number(b.dataset.slot), mp = (window._players || []).find(x => x.profile_id === me.id);
    if (!mp || mp.status === 'spectator') return;
    if (mp.status === 'ready') return fail(new Error(T('준비를 풀어야 자리를 옮길 수 있어요.')));
    return rpc('seat_move', { p_room: roomId, p_seat: seat, p_profile: me.id });
  });
  document.querySelectorAll('[data-card]').forEach(b => b.onclick = () => { cardSel = b.dataset.card; $app.dataset.sig = ''; refreshRoom(); });
  { const cp = q('#cardpop'); if (cp) cp.onclick = ev => { if (ev.target === cp) { cardSel = null; $app.dataset.sig = ''; refreshRoom(); } }; const cc = q('#cardclose'); if (cc) cc.onclick = () => { cardSel = null; $app.dataset.sig = ''; refreshRoom(); }; }
  document.querySelectorAll('[data-prof]').forEach(b => b.addEventListener('click', () => { window.open('player.html?id=' + encodeURIComponent(b.dataset.prof), '_blank', 'noopener'); }));
  document.querySelectorAll('[data-closepop]').forEach(b => b.addEventListener('click', () => { cardSel = null; }));
  document.querySelectorAll('[data-specgo]').forEach(b => b.addEventListener('click', () => rpc('set_spectate', { p_room: roomId, p_on: true })));
  const redraw = () => { $app.dataset.sig = ''; refreshRoom(); };
  const bb = q('#byebye'); if (bb) bb.onclick = () => q('#leave').click();
  const rr = q('#rr'); if (rr) rr.onclick = () => rpc('host_reroll', { p_room: roomId });
  const spb = q('#spec'); if (spb) spb.onclick = () => { rpc('set_spectate', { p_room: roomId, p_on: true }); };
  const usp = q('#unspec'); if (usp) usp.onclick = () => rpc('set_spectate', { p_room: roomId, p_on: false });
  const rdy = q('#ready'); if (rdy) rdy.onclick = () => rpc('set_ready', { p_room: roomId, p_ready: rdy.dataset.on === '1' });
  const nerr = q('#nerr'); if (nerr) nerr.onclick = () => { sessionStorage.removeItem('notifyErr'); redraw(); };
  document.querySelectorAll('[data-ff]').forEach(b => b.onclick = () => { if (!confirm(T('기권하면 이 곡의 점수를 제출할 수 없고 순위에서 맨 뒤가 돼요. 기권할까요?'))) return; rpc('forfeit_round', { p_room: roomId }); });
  const rmo = q('#rmok'); if (rmo) rmo.onclick = () => { resSeen[rmo.dataset.k] = 1; $app.dataset.sig = ''; refreshRoom(); };
  const qn = q('#qnext'); if (qn) qn.onclick = () => rpc('queue_next', { p_room: roomId });
  document.querySelectorAll('[data-pred]').forEach(b => b.onclick = () => rpc('predict', { p_room: roomId, p_ord: Number(b.dataset.ord), p_pick: b.dataset.pred }));
  document.querySelectorAll('[data-qdel]').forEach(b => b.onclick = () => rpc('queue_remove', { p_room: roomId, p_id: Number(b.dataset.qdel) }));
  const iv = q('#invite'); if (iv) iv.onclick = async () => { const url = location.origin + location.pathname + '?room=' + roomId; try { if (navigator.share) { await navigator.share({ title: 'SRCUP', url }); return; } await navigator.clipboard.writeText(url); toast(T('초대 링크를 복사했어요.'), 'good'); } catch (e) { try { prompt(url, url); } catch (x) {} } };
  const cc = q('#codecopy'); if (cc) cc.onclick = async () => { const code = cc.dataset.code || ''; try { await navigator.clipboard.writeText(code); } catch (e) { try { const t = document.createElement('textarea'); t.value = code; t.style.cssText = 'position:fixed;left:-999px;opacity:0'; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); } catch (x) {} } toast(T('방 코드를 복사했어요.'), 'good'); };
  const f = q('#fin'); if (f) f.onclick = () => rpc('finish_room', { p_room: roomId, p_void: false });
  const v = q('#void'); if (v) v.onclick = () => rpc('reset_room', { p_room: roomId });
  document.querySelectorAll('input[type=file]').forEach(i => { i.onclick = () => { pickHold = Date.now() + 180000; }; i.onchange = () => { pickHold = 0;
    const ord = i.id.replace('ph-', ''), lab = document.getElementById('fb-' + ord), nm = document.getElementById('fn-' + ord); let f = i.files[0];
    if (f) photoStale(f, ord).then(bad => { if (bad) { i.value = ''; i._up = null; if (lab) lab.classList.remove('has'); if (nm) nm.textContent = T('📷 결과 화면 사진 찍기 / 고르기'); fail(new Error(T('경기 시작 전에 찍은 사진이에요. 방금 플레이한 결과 화면을 직접 촬영해 주세요.'))); } });
    if (lab) lab.classList.toggle('has', !!f); if (nm) nm.textContent = f ? T('✅ 사진 선택됨 · {0}', f.name.length > 22 ? f.name.slice(0, 10) + '…' + f.name.slice(-8) : f.name) : T('📷 결과 화면 사진 찍기 / 고르기');
  }; });
  document.querySelectorAll('[data-sub]').forEach(btn => btn.onclick = async () => {
    const ord = btn.dataset.sub, g = id => document.getElementById(id + '-' + ord);
    try {
      const file = g('ph').files[0];
      const num = (id, max, label, need) => { const raw = String(g(id).value).trim(); if (raw === '') { if (need) throw new Error(T('{0} 칸이 비어 있어요. 모든 칸을 입력해야 제출할 수 있어요. (없으면 0)', T(label))); return null; } if (!/^\d+$/.test(raw)) throw new Error(T('{0}: 0 이상의 정수만 입력할 수 있어요.', T(label))); const x = parseInt(raw, 10); if (x > max) throw new Error(T('{0}: {1} 이하로 입력해 주세요.', T(label), max.toLocaleString())); return x; };
      const acc = room.config.win === 'accuracy';
      const score = acc ? 0 : num('sc', 1100000, '점수', true), gd = null, ok = num('ok', 9999, '가', true), ng = num('ng', 9999, '불가', true);
      if (!file) throw new Error('사진을 선택해 주세요.');
      if (await photoStale(file, ord)) throw new Error(T('경기 시작 전에 찍은 사진이에요. 방금 플레이한 결과 화면을 직접 촬영해 주세요.'));
      btn.disabled = true;
      let path;
      if (g('ph')._up && g('ph')._up.file === file) path = g('ph')._up.path;
      else {
        path = `${me.id}/${roomId}_${ord}_${Date.now()}.jpg`;
        const up = await withTO(sb.storage.from('results').upload(path, await withTO(shrink(file), 30000), { upsert: false, contentType: 'image/jpeg' }), 60000);
        if (up.error) throw up.error;
        g('ph')._up = { file, path };
      }
      const { error } = await withTO(Promise.resolve(sb.rpc('submit_result', { p_room: roomId, p_ord: Number(ord), p_photo: path, p_score: score, p_good: gd, p_ok: ok, p_ng: ng })), 30000);
      if (error) throw error;
      if (ok !== null && ng !== null && window.SROcr) (async () => { // 사진 속 良·가·불가가 맞으면 운영진 확인 없이 반영
        let st = 'review';
        try {
          const rs = (await sb.from('room_songs').select('song_no,difficulty').eq('room_id', roomId).eq('ord', Number(ord)).maybeSingle()).data; if (!rs) return;
          const gr = (await sb.from('song_grades').select('notes').eq('song_no', rs.song_no).eq('diff', rs.difficulty).maybeSingle()).data; if (!gr) return;
          if (await SROcr.check(file, gr.notes, ok, ng, score)) { const pr = await sb.rpc('stat_ocr_pass', { p_kind: 'room', p_room: roomId, p_ord: Number(ord) }); if (!pr.error && pr.data === 'auto') st = 'auto'; else if (pr.error) console.info('SROcr', pr.error.message); }
        } catch (e) { console.info('SROcr', e && e.message); }
        toast(T(st === 'auto' ? '📷 사진 자동 확인을 통과했어요. 바로 반영돼요' : '📷 운영진이 확인한 뒤 반영돼요'), 'good');
      })();
      g('ph').value = ''; $app.dataset.sig = ''; refreshRoom();
    } catch (e) { fail(e); btn.disabled = false; }
  });
  const r = q('#rep'); if (r) r.onclick = async () => {
    const t = q('#rr').value.trim(); if (!t) return fail(new Error('사유를 입력해 주세요.'));
    r.disabled = true;
    try {
      const { error } = await sb.rpc('file_report', { p_room: r.dataset.room || roomId, p_target: (q('#rt') ? q('#rt').value : r.dataset.t), p_reason: t });
      if (error && !/already reported/.test(error.message)) throw error;
      try { sessionStorage.setItem('rep_' + (r.dataset.room || roomId), '1'); } catch (e) {}
      $app.dataset.sig = ''; refreshRoom();
    } catch (e) { r.disabled = false; fail(e); }
  };
  const qi = q('#q');
  if (qi) {
    const draw = () => {
      const t = qi.value.trim().toLowerCase(), box = q('#pk'); if (!box) return;
      if (t.length < 1) { box.className = ''; box.innerHTML = '<p class="mute">곡 이름을 검색하세요.</p>'; return; }
      const res = [...songs.values()].filter(s => (s.title || '').toLowerCase().includes(t) || (SRI_KO && (s.title_ko || '').toLowerCase().includes(t)) || (SRI_LANG() === 'en' && (s.title_en || '').toLowerCase().includes(t))).slice(0, 15);
      if (box.className !== 'sheet') { box.className = 'sheet'; setTimeout(() => qi.scrollIntoView({ block: 'start' }), 30); }
      box.innerHTML = '<div class="row"><b>' + esc(T('검색 결과')) + '</b><button class="ghost" id="pkx" style="min-height:36px">' + esc(T('닫기')) + '</button></div>' + (res.length ? res.map(s => `<div class="row"><span>${esc(SRI_KO ? (s.title_ko || s.title) : s.title)}${SRI_KO && s.title_ko ? `<span class="mute"> ${esc(s.title)}</span>` : ''}</span><span style="display:flex;gap:6px">${s.oni ? `<button class="ghost" data-pk="${s.song_no}" data-d="oni">${esc(T('오니'))} ${s.oni}</button>` : ''}${s.ura ? `<button class="ghost" data-pk="${s.song_no}" data-d="ura">${esc(T('우라'))} ${s.ura}</button>` : ''}</span></div>`).join('') : '<p class="mute">' + esc(T('검색 결과가 없습니다.')) + '</p>');
      const x = box.querySelector('#pkx'); if (x) x.onclick = () => { qi.value = ''; draw(); };
      box.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { qi.value = ''; draw(); rpc(room.mode === 'queue' ? 'queue_add' : room.mode === 'free' ? 'set_song' : 'pick_song', { p_room: roomId, p_song: Number(b.dataset.pk), p_diff: b.dataset.d }); });
    };
    qi.oninput = draw; draw();
  }
}
setInterval(tick, 1000);
