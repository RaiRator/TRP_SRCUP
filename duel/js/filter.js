let chatStarted = false, draft = {}, curRoom = null;
async function renderRoom() {
  await refreshRoom();
  if (!chatStarted) { chatStarted = true; startChat(); }
  clearInterval(timer);
  timer = setInterval(refreshRoom, 3000);
}

const CATS = [['남코오리지널', ['남코 오리지널', '남코오리지널']], ['게임뮤직', ['게임 뮤직', '게임뮤직']], ['보컬로이드', ['보컬로이드']], ['버라이어티', ['버라이어티']], ['동요', ['동요/키즈', '동요', '키즈']], ['애니메이션', ['애니메이션']], ['클래식', ['클래식']], ['팝', ['J-POP/POPS', 'J-POP', 'POPS', '팝']]];
function catKey(raw) { const t = String(raw || '').split('/').map(x => x.trim()); for (const [k, ls] of CATS) if (t.some(x => ls.includes(x))) return k; return '기타'; }
// 인게임에서 곡을 찾을 때 쓰는 정보 줄: 카테고리 · 노트 수 · 플랫폼
function songInfo(s, no, diff) {
  const g = window.SRG ? SRG.get(no, diff) : null, pl = (s.platforms || []).slice(0, 6);
  const parts = [s.category ? String(s.category).split('/')[0].trim() : '', g && g.notes ? g.notes + ' ' + T('노트') : ''].filter(Boolean);
  return `<div class="song-info">${parts.map(p => `<span>${esc(p)}</span>`).join('')}${pl.map(p => `<span class="pl">${esc(p)}</span>`).join('')}</div>`;
}
function songCard(no, diff, meta, sm) {
  const s = songs.get(no), lv = s ? s[diff === 'ura' ? 'ura' : 'oni'] : null, jp = s ? (SRI_LANG() === 'en' && s.title_en ? s.title_en : s.title) : T('곡 #{0}', no), kr = SRI_KO && s && s.title_ko ? s.title_ko : (SRI_LANG() !== 'en' && s && s.title_en ? s.title_en : '');
  return `<div class="song-card${sm ? ' sm' : ''}"><div class="song-diff-badge diff-${diff === 'ura' ? '우라' : '오니'}"><span class="diff-level">${esc(lv ?? '?')}</span><span class="diff-name">${diff === 'ura' ? '우라' : '오니'}</span></div><div class="song-body"><div class="song-title-jp">${esc(jp)}</div>${kr ? `<div class="song-title-kr">${esc(kr)}</div>` : ''}${!sm && s ? songInfo(s, no, diff) : ''}${window.SRG ? SRG.chips(no, diff) : ''}${meta ? `<div class="song-meta">${meta}</div>` : ''}<div class="song-cat-dot cat-${catKey(s && s.category)}"></div><a class="wk" href="https://taiko.wiki/song/${encodeURIComponent((s && s.wiki_id) || no)}" target="_blank" rel="noopener" title="태고위키" onclick="event.stopPropagation()">wiki↗</a></div></div>`;
}

const GR = { 8: ['하','중하','중','중상','상','최상','등급없음'], 9: ['하','중하','중','중상','상','최상','등급없음'], 10: ['하','중하','중','중상','상','최상','최상+','졸업','졸업+','개인차','등급없음'] };
const AGR = ['SS', 'S+', 'S', 'A+', 'A', 'B+', 'B', 'C', 'D', 'E', 'F'], AGX = [['proc', '처리'], ['stam', '체력'], ['tech', '테크']];
function normFilter(f, diff) { f = f || {}; const g = f.grades || {}; return { pool: ['oni', 'ura', 'any'].includes(f.pool) ? f.pool : (diff === 'any' ? 'any' : 'oni'), levels: (f.levels || []).map(Number), grades: { 8: g[8] || [], 9: g[9] || [], 10: g[10] || [] }, cats: f.cats || [], plat: f.plat || [], ag: { proc: (f.ag && f.ag.proc) || [], stam: (f.ag && f.ag.stam) || [], tech: (f.ag && f.ag.tech) || [] } }; }
function curFilter() { const c = (curRoom && curRoom.config) || {}; return draft.f ? normFilter(draft.f) : normFilter(c.filter, c.diff); }
function filterUI(f) {
  const chip = (kind, val, on, label) => `<button type="button" class="fchip${on ? ' on' : ''}" data-f="${kind}" data-v="${esc(String(val))}">${esc(String(label ?? val))}</button>`;
  const all = !f.levels.length;
  const gr = [8, 9, 10].filter(n => all || f.levels.includes(n)).map(n => `<div class="fgr"><div class="sl">${n}레벨 서열등급 <span class="mute">(비우면 전체)</span></div><div class="fchips">${GR[n].map(k => chip('g' + n, k, f.grades[n].includes(k))).join('')}</div></div>`).join('');
  const dirty = f.levels.length || f.cats.length || f.plat.length || f.grades[8].length || f.grades[9].length || f.grades[10].length || f.ag.proc.length || f.ag.stam.length || f.ag.tech.length || f.pool !== 'oni';
  return `<div class="sl">곡 조건 <span class="mute">랜덤 선곡 사이트와 같은 기준 · 비워 두면 전체</span></div>
  <div class="fchips fpool" style="margin-bottom:10px">${[['oni', '오니만'], ['ura', '우라만'], ['any', '오니+우라']].map(o => chip('pool', o[0], f.pool === o[0], o[1])).join('')}</div>
  <div class="sl">레벨</div><div class="fchips">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => chip('lv', n, f.levels.includes(n), '★' + n)).join('')}</div>
  <div class="fgrs">${gr}</div>
  <div class="sl" style="margin-top:10px">랭크표 등급 <span class="mute">(처리·체력·테크 곡 등급 · 비우면 전체 · 등급이 없는 곡은 제외)</span></div>
  ${AGX.map(([k, n]) => `<div class="fgr"><div class="sl">${n}</div><div class="fchips">${AGR.map(g => chip('ag' + k, g, f.ag[k].includes(g))).join('')}</div></div>`).join('')}
  <div class="sl" style="margin-top:10px">카테고리</div><div class="fchips">${CATS.map(([k]) => chip('cat', k, f.cats.includes(k))).join('')}</div>
  <div class="sl" style="margin-top:10px">수록 환경 <span class="mute">(고른 환경 모두에 수록된 곡만 · 겹치는 곡)</span></div><div class="fchips">${[['NAC', '아케이드'], ['DF', '콘솔 (동더풀)'], ['NS2', '스위치2']].map(o => chip('plat', o[0], f.plat.includes(o[0]), o[1])).join('')}</div>
  <div class="fcount mute" id="fcount">…</div>
  ${dirty ? '<button type="button" class="ghost" id="freset" style="margin-top:6px">조건 초기화</button>' : ''}`;
}
let fcTimer = 0;
function bindFilter() {
  const box = document.querySelector('.fpanel'); if (!box) return;
  const redraw = f => { draft.f = f; box.innerHTML = filterUI(f); bindFilter(); };
  box.querySelectorAll('.fchip').forEach(b => b.onclick = () => {
    const f = curFilter(), k = b.dataset.f, v = b.dataset.v, tog = arr => { const i = arr.indexOf(v); i >= 0 ? arr.splice(i, 1) : arr.push(v); };
    if (k === 'pool') f.pool = v;
    else if (k === 'lv') { const n = Number(v), i = f.levels.indexOf(n); i >= 0 ? f.levels.splice(i, 1) : f.levels.push(n); }
    else if (k === 'cat') tog(f.cats);
    else if (k === 'plat') tog(f.plat);
    else if (k.startsWith('ag')) tog(f.ag[k.slice(2)]);
    else tog(f.grades[Number(k.slice(1))]);
    redraw(f);
  });
  const rs = box.querySelector('#freset'); if (rs) rs.onclick = () => redraw(normFilter({ pool: 'oni' }));
  const f = curFilter(), el = box.querySelector('#fcount'); clearTimeout(fcTimer);
  fcTimer = setTimeout(async () => {
    try { const { data, error } = await sb.rpc('count_filter', { p_cfg: f }); if (error) throw error; if (el.isConnected) { el.textContent = data > 0 ? `조건에 맞는 곡 ${data}곡` : '조건에 맞는 곡이 없어요. 조건을 넓혀 주세요.'; el.style.color = data > 0 ? '' : 'var(--bad, #e57373)'; } } catch (e) { if (el.isConnected) el.textContent = ''; }
  }, 250);
}
function modeLabel(m) { return m === 'queue' ? '대기열 모드' : m === 'pick' ? '자선곡 듀얼' : m === 'free' ? '대기열 모드' : '랜덤 선곡'; }
function fmtLeft(ms) { if (ms <= 0) return '마감'; const s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

