let resolving = false;
let netFails = 0;
function netOk() { netFails = 0; const n = document.getElementById('netbar'); if (n) n.remove(); }
function netFail(e) { netFails++; if (netFails >= 2 && !document.getElementById('netbar')) { const n = document.createElement('div'); n.id = 'netbar'; n.textContent = T('연결이 불안정해요. 다시 연결하는 중…'); $app.prepend(n); } if (netFails === 1 && e && !/fetch|network/i.test(e.message || '')) fail(e); }
async function refreshRoom() {
  try {
    const [rm, pl, so, su, ev, rv, qu, pd] = await Promise.all([
      sb.from('rooms').select('*').eq('id', roomId).single(),
      sb.from('room_players').select('profile_id,seat,status,profiles(display_name,is_dummy,avatar_url,avatar_deco,show_deco,frame_id,equipped_titles)').eq('room_id', roomId).order('seat'),
      sb.from('room_songs').select('*').eq('room_id', roomId).order('ord'),
      sb.from('submissions').select('*').eq('room_id', roomId),
      sb.from('events').select('*').eq('room_id', roomId).order('created_at'),
      sb.from('reroll_votes').select('profile_id').eq('room_id', roomId),
      sb.from('room_queue').select('*').eq('room_id', roomId).order('id'),
      sb.from('predictions').select('ord,voter,pick,rts').eq('room_id', roomId)
    ]);
    if (rm.error && rm.error.code === 'PGRST116') { clearInterval(timer); sessionStorage.setItem('duelMsg', '방이 닫혔습니다. 로비로 이동합니다.'); location.href = location.pathname; return; }
    [rm, pl, so, su, ev, rv].forEach(x => { if (x.error) throw x.error; });
    sb.rpc('touch_room', { p_room: roomId });
    if (rm.data.host_id !== me.id && ev.data.some(e => e.type === 'host_left')) { clearInterval(timer); sessionStorage.setItem('duelMsg', '방장이 나가서 방이 닫혔습니다.'); location.href = location.pathname; return; }
    if (rm.data.closed && rm.data.host_id !== me.id) { clearInterval(timer); sessionStorage.setItem('duelMsg', '방장이 방을 닫았습니다.'); location.href = location.pathname; return; }
    const room = rm.data; curRoom = room; const _sc = document.querySelector('.setcard'), prevSet = _sc ? _sc.open : null, _rc = document.querySelector('.repcard'), prevRep = _rc ? _rc.open : false; const present = pl.data.filter(p => p.status !== 'kicked' && p.status !== 'left'), players = present.filter(p => p.status !== 'spectator'), specs = present.filter(p => p.status === 'spectator'), isSpec = specs.some(p => p.profile_id === me.id), sl = so.data, subs = su.data;
    const isHost = room.host_id === me.id, nSongs = room.config.song_count || 2, amIn = players.some(p => p.profile_id === me.id), cap = capOf(room), isQueue = room.mode === 'queue', isFree = room.mode === 'free' || isQueue, queue = (qu && !qu.error && qu.data) || [], preds = (pd && !pd.error && pd.data) || [];
    if (amIn) window._wasIn = true;
    // 디스코드 등 다른 앱에 다녀온 뒤 자리에서 빠졌다면(대기실, 잠금 없음) 자동으로 다시 입장
    if (window._wasIn && window._back && !amIn && room.status === 'waiting' && !room.locked && !room.closed) { window._back = false; sb.rpc('join_room', { p_room: roomId, p_password: null, p_spectate: pcBlock() }).then(r => { if (!r.error) { $app.dataset.sig = ''; refreshRoom(); } }); }
    const pname = id => (pl.data.find(p => p.profile_id === id)?.profiles?.display_name) || '?';
    const now = Date.now(), pre = sl.find(s => !s.deadline_at), preview = room.status === 'waiting' && !!pre && room.mode !== 'pick', rounds = sl.filter(s => s.deadline_at);
    // 곡이 시작된 뒤에 들어온(관전→참가 포함) 사람은 그 곡의 제출·순위 계산에서 뺀다
    const joinedAt = {}; ev.data.forEach(e => { if (e.type === 'joined' && e.actor) joinedAt[e.actor] = new Date(e.created_at).getTime(); });
    const was = (pid, s) => !joinedAt[pid] || !s.revealed_at || joinedAt[pid] <= new Date(s.revealed_at).getTime() + 2000;
    const skipOrd = (pid, ord) => { const s = sl.find(x => x.ord === ord); return !!s && !was(pid, s); };
    const roundOver = s => !!s.deadline_at && (new Date(s.deadline_at).getTime() <= now || players.filter(p => was(p.profile_id, s)).every(p => subs.some(x => x.ord === s.ord && x.profile_id === p.profile_id)));
    const oldPath = room.mode === 'pick' || (room.mode === 'random' && players.length === 2);
    const open = sl.filter(s => new Date(s.deadline_at).getTime() > now && !subs.some(x => x.ord === s.ord && x.profile_id === me.id));

    let picked = [];
    if (room.status === 'picking') {
      const ps = await sb.rpc('pick_status', { p_room: roomId }); if (ps.error) throw ps.error;
      picked = ps.data.map(x => x.profile_id);
      if (now > new Date(room.pick_deadline_at).getTime() && !resolving) { resolving = true; await sb.rpc('resolve_picks', { p_room: roomId }); resolving = false; }
    }

    let verdict = '', totals = null;
    const allDue = !preview && rounds.length === nSongs && sl.length === nSongs && sl.every(s => new Date(s.deadline_at).getTime() <= now || players.every(p => subs.some(x => x.ord === s.ord && x.profile_id === p.profile_id)));
    if (room.status === 'void') verdict = T('경기 무효');
    else if (room.forfeit_by) verdict = T('{0} 승 (상대 곡 미선택)', pname(players.find(p => p.profile_id !== room.forfeit_by)?.profile_id));
    else if (oldPath && players.length === 2 && allDue) {
      const tot = Object.fromEntries(players.map(p => [p.profile_id, 0])), miss = Object.fromEntries(players.map(p => [p.profile_id, false]));
      const acc = room.config.win === 'accuracy';
      sl.forEach(s => players.forEach(p => { const x = subs.find(y => y.ord === s.ord && y.profile_id === p.profile_id); if (x) tot[p.profile_id] += acc ? (x.ok || 0) + 2 * (x.ng || 0) : x.score; else miss[p.profile_id] = true; }));
      totals = tot;
      const [a, b] = players;
      if (miss[a.profile_id] && miss[b.profile_id]) verdict = T('양측 미제출 — 경기 무효');
      else if (miss[a.profile_id]) verdict = T('{0} 승 (상대 미제출)', pname(b.profile_id));
      else if (miss[b.profile_id]) verdict = T('{0} 승 (상대 미제출)', pname(a.profile_id));
      else if (acc) { const d = tot[b.profile_id] - tot[a.profile_id]; verdict = d === 0 ? T('무승부') : T('{0} 승 (가 환산 {1} vs {2})', pname(d > 0 ? a.profile_id : b.profile_id), tot[a.profile_id], tot[b.profile_id]); }
      else { const d = tot[a.profile_id] - tot[b.profile_id]; verdict = d === 0 ? T('무승부') : T('{0} 승 ({1}점 차)', pname(d > 0 ? a.profile_id : b.profile_id), Math.abs(d).toLocaleString()); }
    }
    let ranking = null, finishable = !!verdict;
    if (!oldPath && room.status !== 'void' && rounds.length && (isFree || (rounds.length >= nSongs && rounds.every(roundOver)))) {
      ranking = rankOf(room.config.win, players.map(p => ({ id: p.profile_id, name: p.profiles?.display_name || '?' })), rounds.map(s => s.ord), subs.map(x => ({ ord: x.ord, pid: x.profile_id, score: x.score, ok: x.ok, ng: x.ng, ff: x.forfeit })), skipOrd);
      if (!isFree || roundOver(rounds[rounds.length - 1])) finishable = true;
    }
    // 랜덤 방식(구방식): 모든 곡이 끝나면 방장 화면이 알아서 결과를 확정한다 (방장이 확정 버튼을 누를 필요 없음)
    if (isHost && finishable && !isFree && room.status === 'playing' && window._autoFin !== roomId + ':' + rounds.length) {
      window._autoFin = roomId + ':' + rounds.length;
      sb.rpc('finish_room', { p_room: roomId, p_void: false }).then(() => { $app.dataset.sig = ''; refreshRoom(); }, () => { window._autoFin = null; });
    }
    if (room.status === 'playing') sawPlaying = true;
    if (room.status === 'playing' && rounds.length) liveOrd = rounds[rounds.length - 1].ord;
    if (isFree && room.status === 'playing' && rounds.length && (amIn || isSpec) && roundOver(rounds[rounds.length - 1]) && advOrd !== rounds[rounds.length - 1].ord) {
      const ao = rounds[rounds.length - 1].ord; advOrd = ao;
      sb.rpc('round_advance', { p_room: roomId }).then(r => { if (r.error || r.data !== true) setTimeout(() => { if (advOrd === ao) advOrd = null; }, 2500); $app.dataset.sig = ''; refreshRoom(); });
    }
    const urls = {};
    await Promise.all(subs.filter(x => x.photo_path).map(async x => { urls[x.id] = await photoUrl(x.photo_path); }));
    let lzPh = null;
    { const lz0 = room.status === 'waiting' && !rounds.length ? room.last_result : null;
      if (lz0 && lz0.arch) { window._lzPh = window._lzPh || {}; const c0 = window._lzPh[lz0.arch];
        if (c0 && c0.exp > Date.now()) lzPh = c0.ph; else { try { const sr = await sb.from('submissions').select('room_id,ord,profile_id,photo_path,uploaded_at,purged_at').eq('room_id', lz0.arch), ph = {}; await Promise.all((sr.data || []).filter(x => x.photo_path || x.purged_at).map(async x => { const u = x.photo_path ? await photoUrl(x.photo_path) : null; ph[x.room_id + ':' + x.ord + ':' + x.profile_id] = { url: u, uploaded_at: x.uploaded_at, purged_at: x.purged_at }; })); window._lzPh[lz0.arch] = { ph, exp: Date.now() + 40 * 60000 }; lzPh = ph; } catch (e) {} } } }
    const lastSub = subs.length ? Math.max(...subs.map(s => new Date(s.uploaded_at).getTime())) : 0;
    const canReport = lastSub && now < lastSub + 86400000;

    const rule = room.config.win === 'accuracy' ? '가+불가' : '점수 합계';
    const repRoom = !rounds.length && room.last_result && room.last_result.arch ? room.last_result.arch : roomId, canRep2 = !rounds.length && room.last_result && room.last_result.at && now < new Date(room.last_result.at).getTime() + 86400000;
    const repAvail = (canReport || canRep2) && players.length >= 2 && amIn;
    let h = `<div class="top"><button class="ghost" id="leave" data-warn="${isHost && players.length > 1 ? 1 : 0}" style="min-height:40px">← 나가기</button><div class="grow"></div><button class="ghost" id="invite" style="min-height:40px" aria-label="${T('초대 링크 복사')}">🔗</button><a class="pill" href="?matches=1" target="_blank" rel="noopener" style="min-height:40px">📜 ${esc(T('대전 내역'))}</a></div>
      <div style="display:flex;align-items:center;gap:8px;margin:4px 0 0"><h1 class="room-title" style="border:0;padding:0;margin:0;font-size:20px;flex:1">${esc(room.name || '사설방')}${room.locked ? ' 🔒' : ''}</h1><button class="ghost codechip" id="codecopy" data-code="${esc(room.code)}" aria-label="${T('방 코드 복사')}"><span>${T('방 코드 {0}', esc(room.code))}</span> <span aria-hidden="true">📋</span></button>${repAvail ? `<button class="ghost" id="repbtn" aria-label="${T('신고')}" style="min-height:40px;min-width:44px;padding:4px 10px;font-size:20px">🚩</button>` : ''}</div>
      <div class="chips"><span class="chip s-${esc(room.status)}">${esc(STATUS_KO[room.status] || room.status)}</span><span class="chip status">${esc(modeLabel(room.mode))}</span><span class="chip status">${rule}</span></div>`;
    { const cur = (preview ? pre : null) || (isQueue && room.status === 'waiting' ? queue[0] : null) || open[0] || rounds[rounds.length - 1];
      if (cur && (room.status === 'waiting' || room.status === 'picking' || room.status === 'playing')) { const dl = cur.deadline_at ? Math.max(0, new Date(cur.deadline_at).getTime() - now) : null; /* 현재 곡은 왼쪽 아래 바로 이동 */ } }
    // 지금 할 일 안내
    let g = null;
    const full2 = players.length === 2;
    const canStart = players.length >= 1, others = players.filter(p => p.profile_id !== room.host_id), allReady = others.every(p => p.status === 'ready'), me_p = players.find(p => p.profile_id === me.id), iReady = !!me_p && me_p.status === 'ready', canGo = canStart && allReady;
    if (isSpec && !isHost) g = [T('관전 중입니다'), room.status === 'waiting' ? T('준비·시작 판정에서 빠져 있어요. 자리가 있으면 아래 "플레이어로 참가"로 돌아올 수 있어요.') : T('경기를 지켜볼 수 있어요. 점수는 제출하지 않아도 됩니다.')];
    else if (!amIn && !isSpec && room.status === 'waiting') g = [T('이 방에 참가할 수 있습니다'), T('아래 "이 방에 참가" 버튼을 누르세요.')];
    else if (room.status === 'waiting' && !canStart) g = [T('사람을 기다리는 중입니다'), T('친구에게 방 이름이나 코드(') + room.code + T(')를 알려 주세요. 로비의 열린 방 목록에도 보입니다.')];
    else if (room.status === 'waiting' && preview && !allReady) g = [T('준비를 기다리는 중'), isHost ? T('모든 참가자가 "준비"를 누르면 시작할 수 있어요.') : (iReady ? T('다른 참가자를 기다려요.') : T('아래 "준비" 버튼을 눌러 주세요.'))];
    else if (room.status === 'waiting' && preview) g = isHost ? [T('곡이 정해졌어요'), (room.mode === 'random' ? T('곡이 마음에 안 들면 전원이 리롤에 찬성해야 바뀝니다. ') : T('다른 곡으로 바꾸려면 아래에서 다시 고르세요. ')) + T('준비되면 "경기 시작"을 누르세요.')] : [T('곡이 정해졌어요'), T('방장이 시작하면 타이머가 시작됩니다.') + (room.mode === 'random' ? T(' 곡이 마음에 안 들면 리롤에 찬성하세요.') : '')];
    else if (room.status === 'waiting' && room.mode === 'pick') g = players.length === 2 ? (isHost ? [T('준비됐습니다'), T('아래 "선곡 시작" 버튼을 누르면 각자 곡을 고릅니다. 설정을 바꾸려면 지금 바꾸세요.')] : [T('방장이 시작하기를 기다려요'), T('방장이 선곡을 시작하면 곡을 고를 수 있어요.')]) : [T('듀얼은 2명이 필요해요'), T('3명 이상이면 일반 모드나 랜덤 선곡으로 바꿔 주세요.')];
    else if (room.status === 'waiting' && isQueue) g = !queue.length ? [T('대기열이 비어 있어요'), T('아래에서 곡을 검색해 대기열에 예약해 주세요.')] : !allReady ? [T('준비를 기다리는 중'), isHost ? T('모든 참가자가 "준비"를 누르면 시작할 수 있어요.') : (iReady ? T('다른 참가자를 기다려요.') : T('아래 "준비" 버튼을 눌러 주세요.'))] : (isHost ? [T('모두 준비했어요'), T('"경기 시작"을 누르면 다음 곡이 시작됩니다.')] : [T('모두 준비했어요'), T('방장이 시작하기를 기다려요.')]);
    else if (room.status === 'waiting' && isFree) g = isHost ? [rounds.length ? T('다음 곡을 골라 주세요') : T('곡을 골라 주세요'), T('아래에서 곡 이름을 검색해 난이도를 누르면 정해집니다.') + (rounds.length ? T(' 그만하려면 "경기 종료"를 누르세요.') : '')] : [T('방장이 곡을 고르는 중입니다'), T('잠시만 기다려 주세요.')];
    else if (room.status === 'waiting') g = isHost ? [T('준비됐습니다'), T('왼쪽 아래 "곡 뽑기" 버튼을 누르면 곡이 먼저 정해집니다. 리롤을 거친 뒤 "경기 시작"을 누르면 시간이 흐릅니다.')] : [T('방장이 곡을 뽑기를 기다려요'), T('곡이 정해지면 여기에 보여요.')];
    else if (room.status === 'picking') g = amIn && !picked.includes(me.id) ? [T('곡을 골라 주세요'), T('이름을 검색해서 곡과 난이도를 선택하세요. 시간 안에 못 고르면 패배입니다.')] : [T('상대가 고르는 중입니다'), T('두 사람이 모두 고르면 곡이 동시에 공개됩니다.')];
    else if (room.status === 'playing' && !verdict) g = open.length && amIn ? [T('게임을 플레이하세요'), T('끝나면 결과 화면을 촬영해 사진과 점수를 제출하세요. 상대와 같은 시간 안에 제출해야 합니다.')] : [T('제출 완료'), T('상대가 제출하면 결과가 나옵니다.')];
    { const ne = sessionStorage.getItem('notifyErr'); if (ne && isHost) h += `<div class="card" style="border-color:#e8554e"><b>디스코드 알림 실패</b><div class="mute" style="word-break:break-all">${esc(ne)}</div><button class="ghost" id="nerr" style="margin-top:8px">닫기</button></div>`; }
    if (isFree && room.status === 'waiting' && rounds.length) {
      const lr = rounds[rounds.length - 1], rk = rankOf(room.config.win, players.map(p => ({ id: p.profile_id, name: p.profiles?.display_name || '?' })), [lr.ord], subs.map(x => ({ ord: x.ord, pid: x.profile_id, score: x.score, ok: x.ok, ng: x.ng, ff: x.forfeit })), skipOrd);
      const box = `<div class="mute">${esc(T('{0}번째 곡 결과', lr.ord))} · ${esc(songName(lr.song_no))}</div>${rankHtml(rk, room.config.win)}`;
      h += `<div class="card result">${box}</div>`;
      if (liveOrd === lr.ord || sawPlaying) setPend(room.id + ':' + lr.ord, box, window.srShare ? buildShr(rk, room.config.win, [songName(lr.song_no)], room.name, id => (players.find(p => p.profile_id === id)?.profiles || {}).avatar_url, [songBlk(lr.song_no, lr.difficulty)]) : null);
    }
    const lz = room.status === 'waiting' && !rounds.length ? room.last_result : null;
    if (lz && lz.players && lz.subs) {
      const rk = rankOf(lz.win, lz.players, lz.songs.map(x => x.ord), lz.subs.map(x => ({ ord: x.ord, pid: x.pid, score: x.score, ok: x.ok, ng: x.ng, ff: x.ff })));
      const box = `<div class="mute">${esc(T('직전 경기 결과'))} · ${esc(lz.songs.map(x => songName(x.no)).join(' / '))}</div>${rankHtml(rk, lz.win)}`;
      if (sawPlaying && !(lz.songs.length === 1 && (resSeen[room.id + ':' + lz.songs[0].ord] || (pendRes && pendRes.k === room.id + ':' + lz.songs[0].ord)))) setPend(lz.arch, box, window.srShare ? buildShr(rk, lz.win, lz.songs.map(x => songName(x.no)), room.name, id => (players.find(p => p.profile_id === id)?.profiles || {}).avatar_url, lz.songs.map(x => songBlk(x.no, x.diff))) : null);
      h += gameDetail({ id: lz.arch, at: lz.at, win: lz.win, players: lz.players, songs: lz.songs, subs: lz.subs }, 0, lzPh).replace(esc(T('최종 결과')), esc(T('직전 경기 결과')));
    }
    h += '<!--PICKTOP-->';
    {
      const closedSet = new Set(room.config.closed || []), bySeat = {}; players.forEach(p => { bySeat[p.seat] = p; });
      const seatMax = room.mode === 'pick' ? 2 : 16, canSlot = isHost && room.status === 'waiting' && room.mode !== 'pick';
      const canMove = room.status === 'waiting' && amIn && !iReady;
      window._players = players; window._sl = sl;
      const hue = t => [...t].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
      const tlist = p => ((p.profiles?.equipped_titles) || []).map(id => window.SRTITLES && SRTITLES.byId(id)).filter(Boolean);
      const tdot = t => { const c = SRTITLES.COLORS[t.colorType] || SRTITLES.COLORS.blue; return `<span class="ttdot${t.glow ? ' glow' : ''}" style="--tc:${c.bd};--tg:${c.glow}" title="${esc(T(t.label))}"></span>`; };
      const nCells = players.length + Array.from({ length: seatMax }, (_, i) => i + 1).filter(n => !bySeat[n] && !closedSet.has(n)).length;
      const PM = cap <= 4 ? 'w' : cap <= 8 ? 'm' : 'c'; // 방 최대 인원(cap) 기준 3단계
      const tinfo = p => { const l = tlist(p); if (!l.length || !window.SRTITLES) return PM === 'c' ? '<span class="pts"></span>' : ''; if (PM === 'w') return `<span class="pts w">${l.map(t => SRTITLES.chip(t, T, 'tmini')).join('')}</span>`; if (PM === 'm') return `<span class="pts m">${l.map(t => SRTITLES.chip(t, T, 'tmini')).join('')}</span>`; return `<span class="pts d">${l.map(tdot).join('')}</span>`; };
      const pcard = (p, big) => {
        const nm = p.profiles?.display_name || '?', url = p.profiles?.avatar_url, dm = p.profiles?.is_dummy, host = p.profile_id === room.host_id, mine = p.profile_id === me.id, rdy = p.status === 'ready';
        const bg = url ? `<img class="pav" src="${esc(url)}" alt="" referrerpolicy="no-referrer" loading="lazy">` : `<div class="pav pfb" style="--h:${hue(nm)}">${dm ? '🤖' : esc([...nm][0] || '?')}</div>`;
        const badge = host ? '👑' : room.status === 'picking' ? (picked.includes(p.profile_id) ? '✔' : '…') : rdy && room.status === 'waiting' ? '✔' : '';
        const meB = mine ? `<span class="pme">${esc(T('나'))}</span>` : '', menu = !big && room.status === 'waiting' && (mine ? amIn : isHost) ? '<span class="pmenu">⋯</span>' : '', nmS = esc(nm.replace(/^🤖\s*/, ''));
        if (big) return `<div class="pcard big ${host ? 'host' : ''}">${bg}<span class="pseat">${p.seat}</span><span class="pbadge">${badge}</span>${meB}<span class="pname">${nmS}</span></div>`;
        const st = host ? esc(T('방장')) : rdy && room.status === 'waiting' ? esc(T('준비 완료')) : '';
        return `<button class="pcard v2 ${rdy && room.status === 'waiting' ? 'ready' : ''} ${host ? 'host' : ''}" data-card="${p.profile_id}"><span class="pseat"><i class="sn">${p.seat}</i>${badge ? `<i class="sb">${badge}</i>` : ''}</span>${menu}<span class="pavw">${window.srDeco && srDeco(p.profiles) ? `<span class="avd">${bg}${srDeco(p.profiles)}</span>` : bg}${PM === 'm' && st ? `<span class="pst">${st}</span>` : ''}</span><span class="pinfo"><span class="pnm">${nmS}</span>${PM !== 'm' && st ? `<span class="pst">${st}</span>` : ''}${PM === 'm' ? tinfo(p) : ''}</span>${PM !== 'm' ? tinfo(p) : ''}</button>`;
      };
      const sortedP = [...players].sort((x, y) => x.seat - y.seat);
      let cells = sortedP.map(p => pcard(p)).join('');
      let closedCnt = 0; const closedList = [];
      for (let n = 1; n <= seatMax; n++) {
        if (bySeat[n]) continue;
        if (closedSet.has(n)) continue;
        cells += `<div class="pslotw"><button class="pslot ${canMove ? 'canmv' : ''}" data-slot="${n}" ${canMove ? '' : 'disabled'}><span class="pseat"><i class="sn">${n}</i></span><b>+</b><span class="pel">${esc(T('빈 자리'))}${PM === 'w' && canMove ? ' ' + esc(T('(클릭하여 입장)')) : ''}</span></button></div>`;
      }
      const closedRow = '';
      const slotHelp = room.status === 'waiting' ? (canMove ? `<div class="mute" style="margin-top:8px;font-size:12px">${esc(T('카드를 누르면 메뉴가 열리고, 빈 자리를 누르면 옮겨요.'))}</div>` : '') : '';
      h += `<div class="card pbox"><b>참가자</b> <span class="mute">${players.length} / ${cap}명</span><div class="pscroll"><div class="pgrid pg-${PM}">${cells}</div></div>${closedRow}${slotHelp}`
        + (() => { const bt = []; if (isHost && me.role === 'admin' && room.status === 'waiting') bt.push(`<button id="dadd" class="ghost mini">🤖 ${T('더미 추가')}</button>`); return bt.length ? `<div class="minirow">${bt.join('')}</div>` : ''; })() + '</div>'
        + (specs.length ? `<div class="card"><b>관전</b> <span class="mute">${specs.length}명</span><div style="margin-top:6px;line-height:2">${specs.map(p => `<span class="chip status">${esc(p.profiles?.display_name)}${p.profile_id === me.id ? ' (나)' : ''}</span>${isHost && p.profile_id !== me.id ? `<button class="ghost" data-kick="${p.profile_id}" style="min-height:28px;padding:0 8px;font-size:12px;margin:0 8px 0 2px">내보내기</button>` : ''}`).join(' ')}</div></div>` : '');
      // 플레이어 카드 팝업(방장 권한 · 내 관전 전환)
      cardPopTarget = null;
      if (cardSel && room.status === 'waiting') {
        const tp = players.find(x => x.profile_id === cardSel);
        if (tp) {
          const mineT = tp.profile_id === me.id, acts = [];
          if (isHost && !mineT) { if (tp.profiles?.is_dummy) acts.push(`<button class="ghost btn-block" data-drm="${tp.profile_id}" data-closepop="1">${esc(T('더미 내보내기'))}</button>`); else acts.push(`<button class="btn-block" data-xfer="${tp.profile_id}" data-closepop="1">👑 ${esc(T('방장 위임'))}</button>`, `<button class="ghost btn-block" data-kick="${tp.profile_id}" data-closepop="1" style="color:#ff7a72">${esc(T('내보내기'))}</button>`); }
          if (mineT && isHost) acts.push(`<button class="btn-block" id="opengear" data-closepop="1">⚙️ ${esc(T('방 설정'))}</button>`, `<button class="ghost btn-block" id="closeroom3" data-closepop="1" style="color:#ff7a72">${esc(T('방 닫기'))}</button>`);
          if (isHost && !mineT && !tp.profiles?.is_dummy && (tp.status === 'joined' || tp.status === 'ready')) acts.push(`<button class="ghost btn-block" data-sendspec="${tp.profile_id}" data-closepop="1">👀 ${esc(T('관전으로 보내기'))}</button>`);
          if (mineT && amIn) acts.push(`<button class="ghost btn-block" data-specgo="1" data-closepop="1" ${iReady ? 'disabled' : ''}>👀 ${esc(T('관전으로 전환'))}</button>${iReady ? `<div class="mute" style="font-size:12px">${esc(T('준비를 풀어야 전환할 수 있어요.'))}</div>` : ''}`);
          if (!tp.profiles?.is_dummy) acts.unshift(`<button class="ghost btn-block" data-prof="${tp.profile_id}">${esc(T('👤 프로필 보기'))}</button>`);
          cardPopTarget = acts.length ? `<div class="rmodal" id="cardpop"><div class="rbox" style="text-align:center">${pcard(tp, true)}<div style="font-weight:800;font-size:18px;margin:10px 0 2px">${esc((tp.profiles?.display_name || '').replace(/^🤖\s*/, ''))}</div>${tlist(tp).length ? `<div class="ttlrow">${tlist(tp).map(t => SRTITLES.banner(t, T)).join('')}</div>` : ''}<div class="mute" style="margin-bottom:12px">${esc(T('{0}번 자리', tp.seat))}${tp.profile_id === room.host_id ? ' · ' + esc(T('방장')) : ''}</div><div style="display:grid;gap:8px">${acts.join('')}</div><button class="ghost btn-block" id="cardclose" style="margin-top:10px">${esc(T('닫기'))}</button></div></div>` : null;
        } else cardSel = null;
      }
    }

    if (amIn && !isSpec && room.status === 'waiting') h += `<button class="ghost btn-block" data-specgo="1" ${iReady ? 'disabled' : ''}>👀 ${esc(T('관전으로 전환'))}</button>${iReady ? `<div class="mute" style="text-align:center;font-size:13px">${esc(T('준비를 풀어야 전환할 수 있어요.'))}</div>` : ''}`;
    if (isSpec && room.status === 'waiting') h += pcBlock() ? `<div class="mute" style="text-align:center">${esc(T('PC에서는 관전만 할 수 있어요.'))}</div>` : '<button id="unspec" class="btn-block">🎮 플레이어로 참가</button>';
    if (!amIn && !isSpec && room.status === 'waiting') h += pcBlock() ? `<button id="rejoin" class="btn-block" data-spec="1" data-locked="${room.locked ? 1 : 0}">👀 ${esc(T('관전하기'))}</button>` : `<button id="rejoin" class="btn-block" data-locked="${room.locked ? 1 : 0}">이 방에 참가</button>`;
    if (!isHost && amIn) {
      const tl2 = room.config.time_limits_sec || [300, 240], f2 = normFilter(room.config.filter, room.config.diff), tot2 = Math.round(tl2.reduce((x, y) => x + y, 0) / 60);
      const fl = [f2.pool === 'ura' ? T('우라만') : f2.pool === 'any' ? T('오니+우라') : T('오니만')].concat(f2.levels.length ? ['★' + [...f2.levels].sort((a, b) => a - b).join(',')] : [], [8, 9, 10].filter(n => f2.grades[n].length).map(n => T('{0}레벨 서열등급', n) + ' ' + f2.grades[n].map(k => T(k)).join('/')), f2.cats.length ? f2.cats.map(k => T(k)).join('/') : [], f2.plat.length ? f2.plat.map(k => T({ NAC: '아케이드', DF: '동더풀', NS2: '스위치2' }[k] || k)).join('/') : [], AGX.filter(([k]) => f2.ag[k].length).map(([k, n]) => T(n) + ' ' + f2.ag[k].join('/'))).join(' · ');
      h += `<details class="card"><summary style="cursor:pointer;font-weight:700">${T('방 설정')} <span class="mute" style="font-weight:400">${T('방장만 바꿀 수 있어요')}</span></summary><div class="mute" style="margin-top:8px;line-height:1.7">${T('대결 방식')}: ${esc(T(modeLabel(room.mode)))}<br>${T('승리 조건')}: ${esc(T(rule))}<br>${room.mode === 'pick' ? T('경기 제한 (2곡 합계)') : room.mode === 'free' ? T('곡당 제한 시간') : T('경기 제한')}: ${room.mode === 'free' ? Math.round(tl2[0] / 60 * 10) / 10 : tot2} ${T('분')}${room.mode === 'pick' ? '<br>' + T('선곡 제한 (자선곡)') + ': ' + (room.config.pick_secs || 120) + ' ' + T('초') : ''}${room.mode === 'random' ? '<br>' + T('곡 조건') + ': ' + esc(fl) : ''}<br>${T('비밀번호')}: ${room.locked ? '🔒' : '-'}</div></details>`;
    }
    if (room.status === 'waiting' && isHost && rounds.length === 0) {
      const tl = room.config.time_limits_sec || [300, 240];
      const dv = (k, d) => (draft[k] !== undefined ? draft[k] : d), seg = (name, cur, opts) => `<div class="seg">${opts.map(o => `<label><input type="radio" name="${name}" value="${o[0]}" data-keep-radio ${cur === o[0] ? 'checked' : ''}><span>${o[1]}<small>${o[2] || ''}</small></span></label>`).join('')}</div>`;
      const cm = dv('s-mode', room.mode), totalMin = Math.round(tl.reduce((x, y) => x + y, 0) / 60);
      h += `<details class="card sheetcard setcard" ${prevSet ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">⚙️ 방 설정 <span class="mute sopen" style="font-weight:400">대기 중에만 바꿀 수 있어요</span><span class="sclose chip status">✕ 닫기</span></summary>
      <div class="set">
      <div class="sgroup"><div class="sh">기본</div>
        <label class="field"><span>방 이름</span><input id="s-nm" data-keep value="${esc(room.name || '')}" placeholder="예: 편하게 한 판" maxlength="30"></label>
        <label class="field"><span>비밀번호 ${room.locked ? '(지금 걸려 있어요 · 비우면 유지)' : '(선택 · 비우면 누구나 참가)'}</span><input id="s-pw" data-keep type="text" placeholder="${room.locked ? '새 비밀번호' : '비밀번호'}" maxlength="20"></label>
        ${room.locked ? '<label class="checkrow"><input type="checkbox" id="s-clr"> 비밀번호 없애기</label>' : ''}
        ${room.mode !== 'pick' ? `<div class="mkcap"><div><b>인원수</b><small>현재 ${players.length}명 · 현재 인원보다 적게는 못 줄여요</small></div><div class="stepper"><button type="button" id="s-capm" aria-label="줄이기">−</button><b id="s-capv" data-cap="${cap}">${cap}</b><button type="button" id="s-capp" aria-label="늘리기">+</button></div></div>` : ''}
      </div>
      <div class="sgroup"><div class="sh">대결 방식</div>
        ${cm === 'queue' ? `<input type="radio" name="s-mode" value="queue" checked hidden><p class="mute" style="margin:0">${esc(T('곡을 예약해 순서대로 진행해요. 대기열에서 "랜덤 선곡"으로 곡을 뽑을 수도 있어요.'))}</p>` : seg('s-mode', cm, [['queue', '대기열 모드', '곡 예약 · 랜덤 선곡 포함'], ['random', '랜덤 선곡(구방식)', '서버가 곡 추첨']].concat(cm === 'pick' ? [['pick', '자선곡 듀얼', '2인 · 각자 1곡']] : []))}
        ${room.mode === 'queue' ? `<label class="checkrow" style="margin-top:10px"><input type="checkbox" id="s-ho" ${room.config.host_only ? 'checked' : ''}> ${esc(T('방장만 곡 선택'))}</label><label class="checkrow" style="margin-top:10px"><input type="checkbox" id="s-sq" ${room.config.spec_queue ? 'checked' : ''}> ${esc(T('관전자도 곡 예약 허용'))}</label>` : ''}
        <div class="pickonly-not fpanel" style="margin-top:10px">${filterUI(curFilter())}</div>
      </div>
      <div class="sgroup"><div class="sh">승리 조건</div>
        ${seg('s-win', dv('s-win', room.config.win || 'score'), [['score', '점수 합계', '높은 쪽 승'], ['accuracy', '가+불가×2', '적은 쪽 승']])}
      </div>
      <div class="sgroup"><div class="sh">시간</div>
        <div class="grid2"><label class="field"><span><span class="tl-pick">경기 제한 (2곡 합계)</span><span class="tl-one">곡당 제한 시간</span></span><span class="unitbox"><input id="s-t" data-keep type="number" inputmode="numeric" step="1" min="1" max="60" value="${totalMin}"><em>분</em></span></label>
        <label class="field pickonly"><span>선곡 제한 (자선곡)</span><span class="unitbox"><input id="s-pk" data-keep type="number" inputmode="numeric" min="15" max="600" value="${room.config.pick_secs || 120}"><em>초</em></span></label></div>
      </div>
      <button id="saveset" class="btn-block">설정 저장</button></div></details>`;
    }
    if (room.status === 'waiting' && room.mode === 'pick' && isHost && players.length === 2) h += '<button id="startpick" class="btn-block">선곡 시작</button>';
    if (room.status === 'picking') {
      h += `<div class="card"><b>곡 선택</b> <span class="mute">두 사람이 모두 고르면 동시에 공개됩니다. 시간 안에 못 고르면 패배합니다.</span><div class="timerbar" style="position:static;margin:8px 0"><span class="mute">선곡 남은 시간</span><span class="big" id="left" data-dl="${esc(room.pick_deadline_at)}">&nbsp;</span></div>`;
      if (amIn && !picked.includes(me.id)) h += '<input id="q" data-keep placeholder="🔍 곡 이름 검색 (일본어·한국어)"><div id="pk"></div>';
      else if (amIn) h += '<p class="mute">선곡 완료. 상대를 기다리는 중입니다. (다시 고르려면 아래에서 바꿀 수 있습니다)</p><input id="q" data-keep placeholder="곡 이름 검색"><div id="pk"></div>';
      h += '</div>';
    }
    let pickTop = '';
    if (room.mode === 'free' && isHost && canStart && (room.status === 'waiting' || room.status === 'playing')) {
      const early = room.status === 'playing' && rounds.length && !roundOver(rounds[rounds.length - 1]);
      pickTop = `<div class="card"><b>${pre ? '다른 곡으로 바꾸기' : early ? '다음 곡 미리 고르기' : (rounds.length ? '다음 곡 고르기' : '곡 고르기')}</b> ${early ? `<div class="mute">${esc(T('지금 곡이 끝나면 이 곡으로 이어져요.'))}</div>` : ''}<span class="mute">곡 이름으로 검색해 난이도를 누르세요.</span>${pre && room.status === 'playing' ? `<div style="margin-top:8px"><div class="mute" style="font-size:12px">${esc(T('다음 곡 (예약됨)'))}</div>${songCard(pre.song_no, pre.difficulty, '', true)}</div>` : ''}<input id="q" data-keep placeholder="🔍 곡 이름 검색 (일본어·한국어)" style="margin-top:8px"><div id="pk"></div></div>`;
    }
    if (room.status === 'waiting' && isHost && room.mode !== 'pick') h += `<button class="ghost btn-block" data-autostart="1">⏱ ${esc(T('전원 준비 시 5초 뒤 자동 시작'))}: <b>${autoStartOn() ? T('켜짐') : T('꺼짐')}</b></button>`;
    if (room.status === 'waiting' && amIn && !isHost && canStart) h += `<button id="ready" data-on="${iReady ? 0 : 1}" class="btn-block ${iReady ? 'ghost' : ''}">${iReady ? '준비 취소' : '✅ 준비'}</button>`;
    if (isQueue && room.status !== 'done' && room.status !== 'void') {
      const roundDone = room.status === 'playing' && rounds.length && roundOver(rounds[rounds.length - 1]);
      window._queueNow = queue; h += `<div class="card"><b>대기열</b> <span class="mute">${queue.length} / 16곡 · 먼저 고른 순서대로 진행</span>`;
      if (queue.length) {
        h += '<div class="qlist">' + queue.map((it, i) => `<div class="qrow${i === 0 ? ' qnext' : ''}"><span class="qn">${i + 1}</span><span class="qd">${esc(T(it.difficulty === 'ura' ? '우라' : '오니'))}</span><span class="qs">${songHtml(it.song_no)}</span><span class="qb">${esc(pname(it.picked_by))}</span>${isHost || it.picked_by === me.id ? `<button class="ghost qx" data-qdel="${it.id}" aria-label="취소">✕</button>` : ''}</div>`).join('') + '</div>';
      } else h += '<p class="mute" style="margin:8px 0 0">아직 예약된 곡이 없어요.</p>';
      if (room.config.host_only && !isHost) h += `<p class="mute" style="margin:10px 0 0">${esc(T('방장이 곡을 골라요.'))}</p>`;
      else if ((amIn || (isSpec && room.config.spec_queue)) && queue.length < 16) h += `<button id="qrnd" class="btn-block" style="margin-top:12px">${window.SRCUP && SRCUP.icon ? SRCUP.icon('dice') : ''} ${esc(T('랜덤 선곡'))} <small style="font-weight:500;opacity:.8">${esc(T('뽑고 확정 · 다시 뽑기'))}</small></button><input id="q" data-keep placeholder="🔍 곡 이름 검색해서 대기열에 추가" style="margin-top:10px"><div id="pk"></div>`;
      else if (queue.length >= 16) h += '<p class="mute">대기열이 가득 찼어요.</p>';
      h += '</div>';
    }
    if (room.status === 'playing' && rounds.length) {
      const curR = rounds[rounds.length - 1], setR = isFree ? [curR] : rounds, dl = new Date(curR.deadline_at).getTime(), everyoneIn = players.length >= 1 && setR.every(s => players.filter(p => was(p.profile_id, s)).every(p => subs.some(x => x.ord === s.ord && x.profile_id === p.profile_id)));
      if (!everyoneIn && dl > now) h += `<div class="timerbar"><span class="mute">${isFree ? T('{0}번째 곡 남은 시간', curR.ord) : T('남은 시간 ({0}곡 합계)', nSongs)}</span><span class="big" data-dl="${new Date(dl).toISOString()}">&nbsp;</span></div>`;
    }
    if (preview) {
      const s0 = pre, myVote = rv.data.some(v => v.profile_id === me.id), nv = rv.data.filter(v => players.some(p => p.profile_id === v.profile_id)).length;
      h += '<div class="mute" style="margin-top:14px">이번 곡</div>' + songCard(s0.song_no, s0.difficulty, s0.picked_by ? esc(pname(s0.picked_by)) + ' 선곡' : '') +
        (room.mode === 'random' ? (isHost ? `<div class="card"><b>곡 리롤</b> <span class="mute">${esc(T('플레이할 수 없거나 미수록·삭제된 곡이면 방장이 바로 다시 뽑을 수 있어요.'))}</span><div class="row" style="margin-top:10px"><button id="rr">🔄 ${esc(T('곡 리롤'))}</button></div></div>` : `<div class="mute" style="margin:8px 0">${esc(T('곡에 문제가 있으면 방장에게 리롤을 요청하세요.'))}</div>`) : '');
      h += isHost ? '' : '<p class="mute">방장이 시작하면 타이머가 시작됩니다.</p>';
    }
    (room.status === 'done' || room.status === 'void' ? [] : rounds).forEach(s => {
      const left = new Date(s.deadline_at).getTime() - now, mine = subs.find(x => x.ord === s.ord && x.profile_id === me.id);
      h += `<div class="mute" style="margin-top:14px">${isFree ? s.ord + '번째 곡' : s.ord + ' / ' + nSongs + ' 곡째'}</div>` + songCard(s.song_no, s.difficulty, s.picked_by ? esc(pname(s.picked_by)) + ' 선곡' : '');
      const allIn = players.length >= 1 && players.filter(p => was(p.profile_id, s)).every(p => subs.some(x => x.ord === s.ord && x.profile_id === p.profile_id));
      const fin = room.status === 'done' || room.status === 'void' || left <= 0, accW = room.config.win === 'accuracy';
      const stOf = p => { const x = subs.find(y => y.ord === s.ord && y.profile_id === p.profile_id); if (!x && !was(p.profile_id, s)) return T('— (이 곡은 참여 안 함)'); if (!x) return T('미제출'); if (x.forfeit) return T('기권'); return ((!x.photo_path && !x.purged_at) || (accW && (x.ok == null || x.ng == null))) ? T('부분 제출') : T('제출 완료'); };
      const prog = `<div class="prog">${players.map(p => { const x = subs.find(y => y.ord === s.ord && y.profile_id === p.profile_id), st = !x ? 0 : x.forfeit ? 2 : 1, late = !x && !was(p.profile_id, s); return `<div class="progrow"><span class="pn">${esc(pname(p.profile_id))}</span><span class="pst ${late ? 'ff' : ['wait', 'done', 'ff'][st]}">${esc(T(late ? '💤 이 곡은 불참 (도중 입장)' : ['⏳ 플레이 중', '✅ 제출 완료', '🏳️ 기권'][st]))}</span></div>`; }).join('')}</div>`;
      const pr = preds.filter(v => v.ord === s.ord && v.rts && new Date(v.rts).getTime() === new Date(s.revealed_at).getTime()), pcnt = {}; pr.forEach(v => { pcnt[v.pick] = (pcnt[v.pick] || 0) + 1; });
      const mineP = pr.find(v => v.voter === me.id), voting = isSpec && room.status === 'playing' && !fin && !subs.some(x => x.ord === s.ord);
      let predH = '';
      if ((voting || pr.length) && players.length >= 2) {
        let hit = '';
        if (mineP && (fin || allIn)) { const rk1 = rankOf(room.config.win, players.map(p => ({ id: p.profile_id, name: pname(p.profile_id) })), [s.ord], subs.map(x => ({ ord: x.ord, pid: x.profile_id, score: x.score, ok: x.ok, ng: x.ng, ff: x.forfeit })), skipOrd), win1 = rk1.filter(x => x.rank === 1 && !x.miss).map(x => x.id); if (win1.length) hit = win1.includes(mineP.pick) ? `<div class="predhit ok">🎯 ${esc(T('예측 적중!'))}</div>` : `<div class="predhit">${esc(T('아쉽게 빗나갔어요'))}</div>`; }
        predH = `<div class="predbox"><b>🔮 ${esc(T('1등 예측'))}</b> <span class="mute">${esc(T('{0}표', pr.length))}</span><div class="predrow">${players.map(p => `<button type="button" class="predbtn${mineP && mineP.pick === p.profile_id ? ' on' : ''}" data-pred="${p.profile_id}" data-ord="${s.ord}" ${voting ? '' : 'disabled'}><span>${esc(pname(p.profile_id))}</span><small>${esc(T('{0}표', pcnt[p.profile_id] || 0))}</small></button>`).join('')}</div>${voting && !mineP ? `<div class="mute" style="font-size:12px;margin-top:6px">${esc(T('첫 제출이 나오기 전까지 고를 수 있어요.'))}</div>` : ''}${hit}</div>`;
      }
      h += `<div class="card">` + (fin ? '<div class="mute">' + players.map(p => esc(pname(p.profile_id)) + ' · ' + stOf(p)).join('<br>') + '</div>' : prog + (amIn && !mine ? `<div class="mute" style="margin-top:6px">${esc(T('결과를 제출해 주세요'))}</div>` : '')) + predH;
      if (open.includes(s) && amIn && room.status === 'playing') {
        h += `<b>결과 제출</b>
        <label class="filebtn" id="fb-${s.ord}" style="margin-top:10px"><span id="fn-${s.ord}">📷 결과 화면 사진 찍기 / 고르기</span><input type="file" id="ph-${s.ord}" accept="image/*" capture="environment"></label><div class="mute" style="font-size:12px;margin-top:6px">${esc(T('방금 플레이한 결과 화면을 직접 촬영해 주세요. 이전 기록·스크린샷·다른 사진은 모두 무효(NG)이며 제재될 수 있어요.'))}</div>
        ${accW ? `<div class="grid2"><label class="field"><span>가(좋다) · 필수</span><input id="ok-${s.ord}" data-keep type="number" inputmode="numeric" min="0" step="1" placeholder="0" style="font-size:20px;font-weight:700"></label><label class="field"><span>불가(에구) · 필수</span><input id="ng-${s.ord}" data-keep type="number" inputmode="numeric" min="0" step="1" placeholder="0" style="font-size:20px;font-weight:700"></label></div>` : `<label class="field" style="margin-top:10px"><span>점수 (필수)</span><input id="sc-${s.ord}" data-keep type="number" inputmode="numeric" min="0" max="1100000" step="1" placeholder="예: 1003530" style="font-size:20px;font-weight:700"></label><div class="grid2" style="margin-top:6px"><label class="field"><span>가 · 필수</span><input id="ok-${s.ord}" data-keep type="number" inputmode="numeric" min="0" step="1" placeholder="0"></label><label class="field"><span>불가 · 필수</span><input id="ng-${s.ord}" data-keep type="number" inputmode="numeric" min="0" step="1" placeholder="0"></label></div>`}
        <button data-sub="${s.ord}" class="btn-block">제출하기</button><button class="ghost btn-block" data-ff="1" style="margin-top:8px">🏳️ 기권</button>`;
      } else if (mine && !fin) h += '<p class="mute">제출 완료</p>';
      h += '</div>';
    });
    if (isHost && room.status !== 'done' && room.status !== 'void' && room.status !== 'picking') {
      if (finishable && !isFree) h += '<button class="btn-block" id="fin">경기 종료하고 결과 확정</button> ';
      else if (finishable && isFree && rounds.length) h += '<button class="ghost btn-block" id="fin" style="margin-top:14px">' + esc(T('여기까지 하고 방 종료 · 최종 결과')) + '</button> ';
      if (rounds.length && !finishable && !preview) h += '<button class="ghost btn-block" id="void">경기 무효 처리 · 대기 화면으로</button>';
    }
    if (ranking) {
      let shBtn = '';
      if (window.srShare && ranking.length) {
        window._shr = buildShr(ranking, room.config.win, rounds.map(s => songName(s.song_no)), room.name, id => (players.find(p => p.profile_id === id)?.profiles || {}).avatar_url, rounds.map(s => songBlk(s.song_no, s.difficulty)));
        shBtn = `<button type="button" class="ghost btn-block" id="shareres" style="margin-top:10px">📸 ${esc(T('결과 이미지 저장·공유'))}</button>`;
      }
      h += `<div class="result"><div class="mute">${room.status === 'done' ? '최종 순위' : (isFree ? '현재 순위 (방장이 종료하면 확정)' : '결과 (방장이 종료하면 확정)')}</div>${rankHtml(ranking, room.config.win)}${shBtn}</div>`;
    }
    if (verdict) {
      const acc2 = room.config.win === 'accuracy';
      h += `<div class="result"><div class="mute">${room.status === 'done' ? '최종 결과' : '결과 (방장이 종료하면 확정)'}</div><div class="win">${esc(verdict)}</div>${totals ? '<div class="scoreline">' + players.map(p => `<div><small>${esc(p.profiles?.display_name)}</small><b>${acc2 ? '가 환산 ' + totals[p.profile_id] : Number(totals[p.profile_id]).toLocaleString()}</b></div>`).join('') + '</div>' : ''}</div>`;
    }
    if ((room.status === 'done' || room.status === 'void') && (amIn || isHost) && !room.closed) {
      h += '<div class="card"><b>다음은?</b>' + (isHost
        ? '<button id="again" class="btn-block">계속하기 (같은 방에서 이어서)</button><button id="closeroom" class="ghost btn-block">방 닫고 나가기</button><div class="mute" style="margin-top:8px">방을 닫으면 상대도 로비로 나갑니다.</div>'
        : '<div class="mute" style="margin:8px 0">방장이 계속할지 정하는 중입니다.</div>' + '<button id="byebye" class="ghost btn-block">나가기</button>') + '</div>';
    }
    if (rounds.length && (room.status === 'done' || room.status === 'void')) { // 진행 중에는 지난 곡 기록을 숨겨 화면을 간결하게(종료 후에만 표시)
      h += '<h2>경기 기록</h2>' + rounds.map(s => {
        const meta = esc(T('{0}곡', s.ord)) + (s.picked_by ? ' · ' + esc(T('{0} 선곡', pname(s.picked_by))) : '');
        const got = players.map(p => ({ p, x: subs.find(y => y.ord === s.ord && y.profile_id === p.profile_id) }));
        const val = x => room.config.win === 'accuracy' ? (x.ok || 0) + 2 * (x.ng || 0) : x.score;
        got.sort((a, b) => (!a.x - !b.x) || (a.x && b.x ? (room.config.win === 'accuracy' ? val(a.x) - val(b.x) : val(b.x) - val(a.x)) : 0));
        return `<div class="gsong">${songCard(s.song_no, s.difficulty, meta, true)}<div class="glines">${got.map(({ p, x }) => `<div class="gline"><div class="row"><span class="gn">${esc(p.profiles?.display_name)}</span><span class="gs">${x && x.forfeit ? '<em>' + esc(T('기권')) + '</em>' : x ? (room.config.win === 'accuracy' ? `<span class="gcnt"><i>${esc(T('가 {0}', x.ok ?? '-'))}</i><i>${esc(T('불가 {0}', x.ng ?? '-'))}</i></span>` : `<b class="gsc">${Number(x.score).toLocaleString()}</b>`) : '<em>' + esc(T('미제출')) + '</em>'}</span></div>${x && !x.forfeit ? photoOf(urls[x.id] ? { url: urls[x.id], uploaded_at: x.uploaded_at } : (x.purged_at ? { purged_at: x.purged_at } : null)) : ''}</div>`).join('')}</div></div>`;
      }).join('');
    }
    if (repAvail) {
      const others = players.filter(p => p.profile_id !== me.id), other = others[0];
      let didRep = false; try { didRep = sessionStorage.getItem('rep_' + repRoom) === '1'; } catch (e) {}
      h += `<details class="card sheetcard repcard" ${prevRep ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">🚩 ${T('신고')}<span class="sclose chip status">✕ ${T('닫기')}</span></summary>` + (didRep ? `<b>신고가 처리되었습니다.</b><p class="mute">운영진이 확인합니다. 같은 방에서는 한 번만 신고할 수 있습니다.</p>` : `<p class="mute">제출 후 24시간 안에만 신고할 수 있으며, 같은 방에서는 한 번만 신고할 수 있습니다.</p>${others.length > 1 ? `<select id="rt" style="margin-bottom:8px">${others.map(o => `<option value="${o.profile_id}">${esc(o.profiles?.display_name)}</option>`).join('')}</select>` : ''}<input id="rr" data-keep placeholder="사유" maxlength="500"><button id="rep" data-room="${repRoom}" data-t="${other.profile_id}" style="margin-top:8px">신고하기</button>`) + '</details>';
    }
    { const fc = (preview ? pre : null) || (isQueue && room.status === 'waiting' ? queue[0] : null) || open[0] || rounds[rounds.length - 1], live = room.status === 'playing' || room.status === 'waiting' || room.status === 'picking';
      const kind = room.status === 'playing' ? '현재 플레이 중인 곡' : preview ? '이번 곡' : '다음 곡';
      const rowsR = players.map(p => ({ name: p.profiles?.display_name || '?', host: p.profile_id === room.host_id, ready: p.status === 'ready' }));
      const nav = isHost && room.status === 'waiting' && canStart ? (room.mode === 'random' && !preview && rounds.length === 0 ? { label: T('🎲 곡 뽑기'), rpc: 'draw_song', args: { p_room: roomId, p_ord: sl.length + 1 } } : (preview || (isQueue && queue.length)) ? { label: allReady ? T('▶ 경기 시작') : T('모두 준비해야 시작할 수 있어요'), disabled: !allReady, rpc: 'start_play', args: { p_room: roomId } } : null) : null;
      { const rk2 = preview ? pre.ord + ':' + pre.song_no + pre.difficulty : ''; if (window._revRoom !== roomId) { window._revRoom = roomId; window._revKey = rk2; } else if (rk2 && rk2 !== window._revKey) { window._revKey = rk2; if (room.mode === 'random') drawFx(pre); } else if (!rk2) window._revKey = ''; }
      window._ASC = { ok: !!(nav && nav.rpc === 'start_play' && !nav.disabled && others.length >= 1 && autoStartOn()), room: roomId };
      emoPoll(roomId);
      fabUpdate({ nav, emo: isSpec && !isHost && (room.status === 'waiting' || room.status === 'playing'), room: room.id, showGear: isHost && room.status === 'waiting', guide: g, songMini: live && fc ? { kind: T(kind), diff: T(fc.difficulty === 'ura' ? '우라' : '오니'), name: songName(fc.song_no), key: fc.song_no + fc.difficulty + (fc.picked_by || ''), html: songCard(fc.song_no, fc.difficulty, fc.picked_by ? esc(pname(fc.picked_by)) + ' 선곡' : '', true) } : null, songTitle: kind, songHtml: live && fc ? songCard(fc.song_no, fc.difficulty, fc.picked_by ? esc(pname(fc.picked_by)) + ' 선곡' : '') + (isQueue && room.status === 'playing' && queue[0] ? `<div class="mute" style="margin:10px 0 4px;font-size:12px">${esc(T('다음 곡'))}</div>` + songCard(queue[0].song_no, queue[0].difficulty, esc(pname(queue[0].picked_by)) + ' 선곡', true) : '') : '', deadline: room.status === 'playing' && fc && fc.deadline_at ? new Date(fc.deadline_at).getTime() : null,
        showReady: room.status === 'waiting' && (amIn || isHost), canReady: room.status === 'waiting' && amIn && !isHost && canStart, iReady, isHost, allReady, canGo, canStart, readyCnt: others.filter(p => p.status === 'ready').length, forceAt: room.force_at ? new Date(room.force_at).getTime() : null, amUnready: amIn && !isHost && !iReady && room.status === 'waiting', readyN: others.filter(p => p.status === 'ready').length, readyTot: others.length, rows: rowsR,
        hint: !canStart ? '상대가 있어야 시작할 수 있어요.' : allReady ? '모두 준비했어요.' : '' }); }
    if (isHost && me.role === 'admin' && players.some(p => p.profiles?.is_dummy) && (room.status === 'waiting' || room.status === 'playing')) sb.rpc('dummy_tick', { p_room: roomId }).then(() => {}, () => {});
    { const rk = present.map(p => p.profile_id + p.status).join(',') + room.status; if (rk !== window._rk) { window._rk = rk; dsync(); } }
    const evOpen = !!(document.getElementById('evlog') && document.getElementById('evlog').open);
    h += `<details class="evlog card" id="evlog" ${evOpen ? 'open' : ''}><summary>진행 기록 보기</summary><div class="mute" style="margin-top:6px">` + ev.data.map(e => `${new Date(e.created_at).toLocaleTimeString(window.SRI ? SRI.loc : 'ko-KR')} ${esc(evText(e, pname))}`).join('<br>') + '</div></details>';
    if (room.status === 'waiting' || room.status === 'playing') h += `<p class="mute" style="text-align:center;font-size:12px">${esc(T('1시간 동안 아무 조작이 없으면 방이 자동으로 닫혀요.'))}</p>`;
    h = h.replace('<!--PICKTOP-->', pickTop || ''); h += pendHtml(); if (cardPopTarget) h += cardPopTarget;
    const busy = Date.now() < pickHold || [...document.querySelectorAll('input[type=file]')].some(i => i.files.length) || /^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement || {}).tagName || '');
    if ($app.dataset.sig !== h && !busy) {
      const keep = [...document.querySelectorAll('[data-keep]')].map(el => [el.id, el.value]);
      const sy = window.scrollY; morphInto($app, h); $app.dataset.sig = h; window.scrollTo(0, sy);
      keep.forEach(([i, v]) => { const el = document.getElementById(i); if (el && v) el.value = v; });
      wire(room, sl);
    }
    tick();
    pickPop(isQueue && room.status === 'waiting' && amIn && !(room.config.host_only && !isHost) && queue.length < 16 && !queue.some(it => it.picked_by === me.id));
    netOk();
  } catch (e) { netFail(e); }
}
// 내가 올린 곡이 없을 때(대기열이 비었을 때 포함) 곡 고르기 팝업을 한 번 띄운다. 곡을 올리면 다시 준비됨
function pickPop(need) {
  const old = document.getElementById('pkpop');
  if (!need) { window._pkShown = false; if (old) old.remove(); return; }
  if (window._pkShown || old || document.querySelector('.sfmodal')) return; window._pkShown = true;
  const d = document.createElement('div'); d.id = 'pkpop'; d.style.cssText = 'position:fixed;inset:0;z-index:1500;background:rgba(5,8,18,.72);display:flex;align-items:center;justify-content:center;padding:20px';
  d.innerHTML = `<div class="card" style="max-width:420px;width:100%;text-align:center"><div style="font-size:34px">🎵</div><h3 style="margin:6px 0">${esc(T('곡을 골라 주세요'))}</h3><p class="mute" style="margin:0 0 14px">${esc(T('내가 올린 곡이 아직 없어요. 곡을 골라 대기열에 올려 주세요.'))}</p><button id="pp-rnd" class="btn-block">🎲 ${esc(T('랜덤 선곡'))}</button><button id="pp-q" class="ghost btn-block" style="margin-top:8px">🔍 ${esc(T('곡 검색'))}</button><button id="pp-x" class="ghost btn-block" style="margin-top:8px">${esc(T('나중에'))}</button></div>`;
  document.body.appendChild(d);
  const go = f => { d.remove(); setTimeout(f, 50); };
  d.querySelector('#pp-x').onclick = () => d.remove();
  d.querySelector('#pp-rnd').onclick = () => go(() => { const b = document.getElementById('qrnd'); if (b) b.click(); });
  d.querySelector('#pp-q').onclick = () => go(() => { const i = document.getElementById('q'); if (i) { i.scrollIntoView({ block: 'center', behavior: 'smooth' }); i.focus(); } });
}
function tick() { { const f = document.querySelector('[data-dl]'); document.title = f && roomId ? '⏱ ' + fmtLeft(new Date(f.dataset.dl) - Date.now()) + ' · SRCUP' : T('SRCUP 사설방'); } document.querySelectorAll('[data-dl]').forEach(L => { const ms = new Date(L.dataset.dl) - Date.now(); L.textContent = fmtLeft(ms); const bar = L.closest('.timerbar'); if (bar) bar.classList.toggle('warn', ms > 0 && ms < 60000); }); }

function buildShr(rk, win, songTxt, roomName, imgOf, songBlks) {
  const acc = win === 'accuracy', col = r => r === 1 ? '#ffd23f' : r === 2 ? '#c0c8d8' : r === 3 ? '#d79a63' : '#8b91a3';
  const val = x => x.miss ? (x.ff ? T('기권') : T('미제출')) : (acc ? T('가 환산 {0}', x.tot) : Number(x.tot).toLocaleString());
  return { title: T('사설방 결과'), sub: roomName || '', file: 'srcup-room', url: location.origin + location.pathname,
    lines: songTxt.concat(rk.map(x => x.rank + '. ' + x.name + ' ' + val(x))),
    blocks: (songBlks && songBlks.length ? songBlks.slice(0, 4) : [{ t: 'text', text: songTxt.join(' / '), size: 30, color: '#eceef2', weight: 800 }]).concat([{ t: 'players', rows: rk.map(x => ({ rank: x.miss ? '—' : x.rank, name: x.name, img: imgOf ? imgOf(x.id) : null, score: val(x), color: col(x.rank), me: x.id === me.id })) }]) };
}
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#rmshare') && window.srShare && pendRes && pendRes.shr) { srShare.open(pendRes.shr); return; } });
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#shareres') && window.srShare && window._shr) srShare.open(window._shr); });

// 전원 준비 → 5초 카운트다운 후 방장 화면에서 자동 시작 (방장이 끄거나 준비가 풀리면 취소)
function autoStartOn() { try { return localStorage.getItem('duelAutoStart') !== '0'; } catch (_) { return true; } }
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-autostart]'); if (!b) return; try { localStorage.setItem('duelAutoStart', autoStartOn() ? '0' : '1'); } catch (_) {} $app.dataset.sig = ''; refreshRoom(); });
(function () {
  let t0 = 0, key = '', busy = false;
  setInterval(() => {
    const c = window._ASC;
    if (!c || !c.ok || busy) { t0 = 0; return; }
    if (key !== c.room || !t0) { key = c.room; t0 = Date.now(); }
    const left = 5 - Math.floor((Date.now() - t0) / 1000);
    const btn = document.querySelector('#songmini .sact button');
    if (left > 0) { if (btn && !btn.dataset.fc) btn.textContent = T('▶ 경기 시작') + ' (' + left + ')'; return; }
    busy = true; t0 = 0;
    sb.rpc('start_play', { p_room: c.room }).then(r => { if (r.error && !/too early|not ready/.test(r.error.message)) fail(r.error); $app.dataset.sig = ''; refreshRoom(); }).finally(() => setTimeout(() => { busy = false; }, 3000));
  }, 1000);
})();
