function matchResult(room, players, subs, myId) {
  const acc = room.config.win === 'accuracy', ids = players.map(p => p.profile_id);
  if (ids.length < 2) return '무효';
  const tot = {}, miss = {}; ids.forEach(i => { tot[i] = 0; miss[i] = false; });
  const n = room.config.song_count || 2;
  ids.forEach(i => { for (let o = 1; o <= n; o++) { const x = subs.find(y => y.ord === o && y.profile_id === i); if (x) tot[i] += acc ? (x.ok || 0) + 2 * (x.ng || 0) : x.score; else miss[i] = true; } });
  const o = ids.find(i => i !== myId); if (miss[myId] && miss[o]) return '무효'; if (miss[myId]) return '패'; if (miss[o]) return '승';
  const d = acc ? tot[o] - tot[myId] : tot[myId] - tot[o]; return d > 0 ? '승' : d < 0 ? '패' : '무';
}
// ---- 순위/슬롯 도우미 (2인 방도, 16인 방도 같은 방식)
function rankOf(win, players, ords, subs, skip) {   // skip(pid, ord) = true 이면 그 곡은 그 사람 계산에서 뺀다 (곡 시작 뒤에 들어온 사람)
  const acc = win === 'accuracy';
  const rows = players.map(p => { let tot = 0, miss = false, ff = false; ords.forEach(o => { if (skip && skip(p.id, o)) return; const x = subs.find(y => y.ord === o && y.pid === p.id); if (x && x.ff) { miss = true; ff = true; } else if (x) tot += acc ? (x.ok || 0) + 2 * (x.ng || 0) : x.score; else miss = true; }); return { id: p.id, name: p.name, tot, miss, ff }; });
  rows.sort((a, b) => (a.miss - b.miss) || (acc ? a.tot - b.tot : b.tot - a.tot));
  rows.forEach((x, i) => { x.rank = i > 0 && x.miss === rows[i - 1].miss && x.tot === rows[i - 1].tot ? rows[i - 1].rank : i + 1; });
  return rows;
}
function rankHtml(rows, win) {
  const acc = win === 'accuracy', medal = r => r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : T('{0}위', r);
  return '<div class="ranklist">' + rows.map(x => `<div class="rankrow r${Math.min(x.rank, 4)}"><span class="rk">${x.miss ? '—' : medal(x.rank)}</span><span class="rn">${esc(x.name)}</span><span class="rt">${x.miss ? (x.ff ? '기권' : '미제출') : (acc ? T('가 환산 {0}', x.tot) : Number(x.tot).toLocaleString())}</span></div>`).join('') + '</div>';
}
const capOf = room => 16 - ((room.config && room.config.closed) || []).length;
function groupMatches(data) {
  const g = new Map();
  data.forEach(m => { const k = m.series || m.id; if (!g.has(k)) g.set(k, []); g.get(k).push(m); });
  return [...g.values()].map(list => list.sort((x, y) => new Date(x.at) - new Date(y.at)));
}
const medalOf = r => r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : T('{0}위', r);
function matchCard(list) {
  const last = list[list.length - 1], rows = rankOf(last.win, last.players, last.songs.map(x => x.ord), last.subs), key = last.series || last.id;
  const top = rows.slice(0, 3).map(x => `<span class="mtop"><i>${x.miss ? '—' : medalOf(x.rank)}</i>${esc(x.name)}</span>`).join('');
  return `<a class="card histcard" href="?match=${esc(key)}"><div class="row"><b class="mtitle">${esc(last.name || '사설방')}</b><span class="mute mdate">${esc(new Date(last.at).toLocaleDateString(window.SRI ? SRI.loc : 'ko-KR'))}</span></div>
    <div class="chips" style="margin:6px 0 8px">${[...new Set(list.map(x => x.mode))].map(md => `<span class="chip status">${esc(modeLabel(md))}</span>`).join('')}<span class="chip status">${last.win === 'accuracy' ? esc(T('가+불가')) : esc(T('점수'))}</span><span class="chip status">${T('{0}명 참가', last.players.length)}</span>${list.length > 1 ? `<span class="chip status">${T('{0}경기', list.length)}</span>` : ''}</div>
    <div class="mtops">${top}</div><div class="mmore">${esc(T('자세히 보기'))} ›</div></a>`;
}
function playerLine(p, m, ph) {
  const per = m.songs.map(s => { const x = m.subs.find(y => y.ord === s.ord && y.pid === p.id), f = ph && ph[m.id + ':' + s.ord + ':' + p.id];
    const pic = f ? (f.url ? `<a class="pth" href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(T('결과 사진'))}" loading="lazy"></a>${f.uploaded_at ? `<small>${esc(T('사진은 {0}에 자동 삭제돼요', new Date(new Date(f.uploaded_at).getTime() + 7 * 864e5).toLocaleDateString(window.SRI ? SRI.loc : 'ko-KR')))}</small>` : ''}` : (f.purged_at ? `<small>${esc(T('사진 파기됨'))}</small>` : '')) : '';
    return `<span class="ps">${esc(T('{0}곡 · ', s.ord))}${x ? Number(x.score).toLocaleString() + ` <small>${[x.good, x.ok, x.ng].map(v => v ?? '-').join('/')}</small>` : '<em>' + esc(T('미제출')) + '</em>'}${pic}</span>`; }).join('');
  return per;
}
function photoOf(f) {
  if (!f) return '';
  return f.url ? `<a class="pth" href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="${esc(T('결과 사진'))}" loading="lazy"></a>${f.uploaded_at ? `<small>${esc(T('사진은 {0}에 자동 삭제돼요', new Date(new Date(f.uploaded_at).getTime() + 7 * 864e5).toLocaleDateString(window.SRI ? SRI.loc : 'ko-KR')))}</small>` : ''}` : (f.purged_at ? `<small>${esc(T('사진 파기됨'))}</small>` : '');
}
function gameDetail(m, n, ph) {
  const rows = rankOf(m.win, m.players, m.songs.map(x => x.ord), m.subs), acc = m.win === 'accuracy';
  const nameOf = id => (m.players.find(y => y.id === id) || {}).name || '?';
  const val = x => acc ? (x.ok || 0) + 2 * (x.ng || 0) : x.score;
  const songs = m.songs.map(sg => {
    const got = m.players.map(p => ({ p, x: m.subs.find(y => y.ord === sg.ord && y.pid === p.id) }));
    got.sort((a, b) => (!a.x - !b.x) || (a.x && b.x ? (acc ? val(a.x) - val(b.x) : val(b.x) - val(a.x)) : 0));
    const meta = esc(T('{0}곡', sg.ord)) + (sg.by ? ' · ' + esc(T('{0} 선곡', nameOf(sg.by))) : '');
    return `<div class="gsong">${songCard(sg.no, sg.diff, meta, true)}<div class="glines">${got.map(({ p, x }) => `<div class="gline"><div class="row"><span class="gn">${esc(p.name)}</span><span class="gs">${x && x.ff ? '<em>' + esc(T('기권')) + '</em>' : x ? (acc ? `<span class="gcnt"><i>${esc(T('가 {0}', x.ok ?? '-'))}</i><i>${esc(T('불가 {0}', x.ng ?? '-'))}</i></span>` : `<b class="gsc">${Number(x.score).toLocaleString()}</b>`) : '<em>' + esc(T('미제출')) + '</em>'}</span></div>${x && !x.ff ? photoOf(ph && ph[m.id + ':' + sg.ord + ':' + p.id]) : ''}</div>`).join('')}</div></div>`;
  }).join('');
  return `<div class="card"><div class="row"><b>${n ? esc(T('{0}경기', n)) : esc(T('최종 결과'))}</b><span class="mute" style="text-align:right">${esc(new Date(m.at).toLocaleString(window.SRI ? SRI.loc : 'ko-KR'))}</span></div>
    <div class="chips" style="margin:8px 0"><span class="chip status">${esc(modeLabel(m.mode))}</span><span class="chip status">${acc ? esc(T('가+불가')) : esc(T('점수'))}</span></div>
    <div class="ranklist">${rows.map(x => `<div class="rankrow r${Math.min(x.rank, 4)} big"><span class="rk">${x.miss ? '—' : medalOf(x.rank)}</span><span class="rn">${esc(x.name)}</span><span class="rt">${x.miss ? esc(T(x.ff ? '기권' : '미제출')) : (acc ? esc(T('가 환산 ')) + x.tot : Number(x.tot).toLocaleString())}</span></div>`).join('')}</div>
    <div class="songlist" style="margin-top:14px">${songs}</div></div>`;
}
async function renderMatch(key) {
  clearInterval(timer);
  $app.innerHTML = `<div class="row"><a class="pill" href="?matches=1">← ${esc(T('대전 내역'))}</a></div><div id="md" class="loading"><i></i>${esc(T('불러오는 중…'))}</div>`;
  const box = document.getElementById('md');
  try {
    const { data, error } = await sb.rpc('public_matches', { p_limit: 100 }); if (error) throw error;
    const list = data.filter(m => (m.series || m.id) === key).sort((x, y) => new Date(x.at) - new Date(y.at));
    if (!list.length) { box.className = 'mute'; box.textContent = T('대전 기록을 찾을 수 없습니다.'); return; }
    const last = list[list.length - 1];
    // 사진: 내가 참가한 방이거나 운영진이면 서버가 사진 정보를 내려준다 (그 외에는 비어 있음)
    const ph = {};
    try {
      const sr = await sb.from('submissions').select('room_id,ord,profile_id,photo_path,uploaded_at,purged_at').in('room_id', list.map(m => m.id));
      const rows = (sr.data || []).filter(x => x.photo_path || x.purged_at);
      await Promise.all(rows.map(async x => { let url = null; if (x.photo_path) { const u = await sb.storage.from('results').createSignedUrl(x.photo_path, 3600); url = u.data && u.data.signedUrl; } ph[x.room_id + ':' + x.ord + ':' + x.profile_id] = { url, uploaded_at: x.uploaded_at, purged_at: x.purged_at }; }));
    } catch (e) {}
    box.className = '';
    box.innerHTML = `<h1 style="margin-top:14px">${esc(last.name || '사설방')}</h1><div class="chips" style="margin:-6px 0 12px"><span class="chip status">${esc(modeLabel(last.mode))}</span><span class="chip status">${last.win === 'accuracy' ? esc(T('가+불가')) : esc(T('점수'))}</span><span class="chip status">${T('{0}명 참가', last.players.length)}</span>${list.length > 1 ? `<span class="chip status">${T('{0}경기', list.length)}</span>` : ''}</div>` + list.map((m, i) => gameDetail(m, list.length > 1 ? i + 1 : 0, ph)).join('');
  } catch (e) { box.className = 'mute'; box.textContent = T('불러오지 못했습니다: {0}', e.message || e); }
}
async function loadHist() {
  const box = document.getElementById('hist');
  try {
    const { data, error } = await sb.rpc('public_matches', { p_limit: 40 }); if (error) throw error;
    if (!data.length) { box.textContent = '끝난 대전이 없습니다.'; return; }
    box.className = ''; box.innerHTML = groupMatches(data).slice(0, 5).map(matchCard).join('') + `<a class="pill" href="?matches=1" style="margin-top:6px">${esc(T('대전 내역 전체 보기'))} ›</a>`;
  } catch (e) { box.textContent = T('대전 내역을 불러오지 못했습니다: {0}', e.message || e); }
}
async function renderBlocked() {
  let why = '';
  try { const r = await sb.from('sanctions').select('kind,reason,created_at').eq('profile_id', me.id).in('kind', ['suspend', 'ban']).order('created_at', { ascending: false }).limit(1); if (r.data && r.data[0] && r.data[0].reason) why = r.data[0].reason; } catch (e) {}
  const t = me.status === 'banned' ? '이용이 영구 정지되었습니다.' : me.status === 'suspended' ? '이용이 일시 정지되었습니다.' : '이용 승인 대기 중입니다.';
  const until = me.status === 'suspended' && me.suspended_until ? '<div class="mute" style="margin-top:6px">정지 해제: ' + esc(new Date(me.suspended_until).toLocaleString('ko-KR')) + ' 이후 다시 로그인하면 이용할 수 있습니다.</div>' : '';
  $app.innerHTML = '<div class="card"><div class="win" style="color:var(--red)">' + t + '</div>' + until + (why ? '<div style="margin-top:8px">사유: ' + esc(why) + '</div>' : '') + '<div class="mute" style="margin-top:8px">이의가 있으면 SR컵 공식 디스코드로 문의해 주세요.</div><div class="row" style="margin-top:10px"><button class="ghost" id="out2">로그아웃</button></div></div>';
  document.getElementById('out2').onclick = async () => { sessionStorage.clear(); await sb.auth.signOut(); location.reload(); };
}
// 촬영 시각 검사: JPEG 의 EXIF 촬영 시각(없으면 파일 수정 시각)이 경기 시작보다 이전이면 거부
