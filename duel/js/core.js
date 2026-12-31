const C = window.DUEL_CONFIG;
const sb = supabase.createClient(C.SUPABASE_URL, C.SUPABASE_PUBLISHABLE_KEY);
const $app = document.getElementById('app'), $err = document.getElementById('err');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let _ft;
document.addEventListener('keydown', e => { if (e.key !== 'Backspace') return; const t = e.target, tg = t && t.tagName; if (tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT' || (t && t.isContentEditable)) return; e.preventDefault(); });
const ERRS = [[/song not allowed by room filter/, '이 방의 곡 조건(난이도·레벨·플랫폼 등)에 맞지 않는 곡이에요.'], [/voting closed/, '예측이 마감됐어요.'], [/spectators only/, '관전자만 예측할 수 있어요.'], [/bad pick/, '예측할 수 없는 선택이에요.'], [/too few slots/, '현재 인원보다 적게 설정할 수 없어요.'], [/nothing to forfeit/, '기권할 곡이 없어요.'], [/unready first/, '준비를 먼저 풀어 주세요.'], [/too many spectators/, '관전 인원이 가득 찼어요.'], [/spectator/, '관전 중에는 점수를 제출할 수 없어요.'], [/not ready/, '아직 준비하지 않은 참가자가 있어요.'], [/queue full/, '대기열이 가득 찼어요 (최대 16곡).'], [/host only/, '방장만 할 수 있어요.'], [/room full/, '자리가 없어요.'], [/wrong password/, '비밀번호가 맞지 않아요.'], [/kicked/, '이 방에서 내보내져 다시 참가할 수 없어요.'], [/not approved/, '이용 승인이 필요해요.'], [/deadline passed/, '제출 시간이 지났어요.'], [/need 2 players/, '2명 이상 있어야 해요.'], [/duel needs 2/, '자선곡 듀얼은 2명만 가능해요.'], [/no song matches filter/, '조건에 맞는 곡이 없어요. 곡 조건을 넓혀 주세요.'], [/no other song matches/, '바꿀 수 있는 다른 곡이 없어요.'], [/already drawn/, '이미 곡이 정해졌어요.'], [/room not found|room gone/, '방을 찾을 수 없어요.'], [/not waiting|can only change while waiting/, '대기 중일 때만 가능해요.'], [/too fast/, '너무 빨리 보내고 있어요. 잠시 후 다시 시도하세요.'], [/Failed to fetch|NetworkError|network/i, '인터넷 연결을 확인해 주세요.']];
const errText = e => { const m = (e && e.message) || String(e); const f = ERRS.find(x => x[0].test(m)); return f ? T(f[1]) : m; };
function toast(msg, kind) {
  const box = document.getElementById('toastbox'); if (!box) return;
  box.innerHTML = '<div id="toast" class="' + (kind || 'bad') + '" role="alert"></div>'; const t = box.firstChild; t.textContent = msg; t.onclick = () => { box.innerHTML = ''; };
  clearTimeout(_ft); _ft = setTimeout(() => { box.innerHTML = ''; }, kind === 'good' ? 2200 : 6000);
}
const fail = e => toast(errText(e), 'bad');
const photoCache = new Map();
async function photoUrl(path) {
  const c = photoCache.get(path); if (c && c.exp > Date.now()) return c.url;
  const r = await sb.storage.from('results').createSignedUrl(path, 3600);
  if (r.error || !r.data) return null;
  photoCache.set(path, { url: r.data.signedUrl, exp: Date.now() + 50 * 60000 });
  return r.data.signedUrl;
}
let pendRes = null;
function setPend(k, box, shr) { if (resSeen[k]) return; if (!pendRes || pendRes.k !== k) pendRes = { k, box, shr, t0: pendRes && pendRes.room === roomId && Date.now() - pendRes.t0 < 8000 ? pendRes.t0 : Date.now(), room: roomId }; }
function pendHtml() {
  if (!pendRes || resSeen[pendRes.k] || pendRes.room !== roomId) return '';
  const nrows = (pendRes.box.match(/class="rankrow/g) || []).length, stage = `<div class="rstage"><div class="rfx"><div class="rgrid"></div><div class="rlines"></div><div class="rpanel"><div class="rpanel-in"><div class="rzwrap"><img class="rbgin" src="img/logo-bg.webp" alt=""><img class="rfaceimg" src="img/mascot-face.webp" alt=""></div><div class="rburst"></div></div></div></div><div class="rtitle"><div class="rkick"><i></i>RESULT<i></i></div><div class="rmain">${[...T('결과발표')].map((c, i) => `<span class="ch" style="animation-delay:${(1.5 + i * 0.075).toFixed(3)}s">${esc(c)}</span>`).join('')}</div><div class="rbar"></div></div><div class="rfx"><div class="rneon t"></div><div class="rneon b"></div><i class="rspark" style="left:14%;top:24%"></i><i class="rspark" style="left:82%;top:30%;animation-delay:.05s"></i><i class="rspark" style="left:70%;top:62%;animation-delay:.1s"></i><i class="rspark" style="left:22%;top:58%;animation-delay:.03s;width:14px;height:14px"></i></div><div class="rflash"></div></div>`;
  return `<div class="rmodal rseqm" id="rmodal">${stage}<div class="rbox rbox-in rseq" style="--n:${nrows}"><div class="rhead"><img class="rface" src="img/mascot-cheer.webp" alt=""><b>${esc(T('경기 종료'))}</b></div>${pendRes.box}${pendRes.shr && window.srShare ? `<button id="rmshare" type="button" class="btn-block ghost" style="margin-top:12px">📸 ${esc(T('결과 이미지 저장·공유'))}</button>` : ''}<button id="rmok" data-k="${esc(pendRes.k)}" class="btn-block rseqok" style="margin-top:10px">${esc(T('확인'))}</button></div></div>`;
}
let liveOrd = null, advOrd = null, resSeen = {}, sawPlaying = false;
let me = null, songs = new Map(), timer = null, roomId = new URLSearchParams(location.search).get('room');
window.SR_ACTIVITY_FN = () => (roomId ? { kind: 'room', room: roomId } : null); // 친구 창에 '사설방에 있어요'로 보임

async function loadSongs() {
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('songs').select('song_no,title,title_ko,title_en,oni,ura,category,oni_rank,ura_rank,platforms,cats').order('song_no').range(from, from + 999);
    if (error) throw error;
    data.forEach(s => songs.set(s.song_no, s));
    if (data.length < 1000) break;
  }
  if (window.SRG) { SRG.onReady(() => { try { $app.dataset.sig = ''; if (typeof refreshRoom === 'function' && roomId) refreshRoom(); } catch (_) {} }); SRG.load(sb); }
}
// 곡명: 한국어=한국어 비공식명(없으면 원제), 영어=영어명(없으면 원제), 일본어=원제
const SRI_LANG = () => (window.SRI && SRI.lang) || 'ko';
const songName = n => { const s = songs.get(n); return s ? (SRI_LANG() === 'ko' ? (s.title_ko || s.title) : SRI_LANG() === 'en' ? (s.title_en || s.title) : s.title) : T('곡 #{0}', n); };
const songHtml = n => { const s = songs.get(n); if (!s) return esc(songName(n)); const l = SRI_LANG(); let m = s.title || '', b = ''; if (l === 'en') { if (s.title_en && s.title_en !== m) { b = m; m = s.title_en; } } else if (s.title_ko && s.title_ko !== m) b = s.title_ko; return '<span class="st-m">' + esc(m) + '</span>' + (b ? '<span class="st-s">' + esc(b) + '</span>' : ''); };

// 결과 이미지(share.js)용 곡 카드 블록
function songBlk(no, diff) {
  const s = songs.get(no), nm = songName(no);
  if (!s) return { t: 'text', text: nm, size: 34, color: '#eceef2', weight: 800 };
  const ura = diff === 'ura', jp = s.title || nm;
  return { t: 'song', level: s[ura ? 'ura' : 'oni'] ?? '?', diff: T(ura ? '우라' : '오니'), diffColor: ura ? '#7b4fd6' : '#e0559c', main: jp, sub: nm !== jp ? nm : '' };
}
const stepT = (p, name, ms) => { window.__bootStep = name; return Promise.race([Promise.resolve(p), new Promise((_, rej) => setTimeout(() => rej(new Error('응답 없음: ' + name)), ms || 15000))]); };
async function boot() {
  try {
    try { const m = sessionStorage.getItem('duelMsg'); if (m) { sessionStorage.removeItem('duelMsg'); fail({ message: m }); } } catch (_) {}
    let session;
    try { session = (await stepT(sb.auth.getSession(), '로그인 정보 확인', 8000)).data.session; }
    catch (e) {
      // 저장된 로그인 정보를 읽거나 갱신하다 멈춘 경우: 망가진 로그인 정보를 지우고 로그인 화면으로 보낸다(무한 로딩 방지).
      try { Object.keys(localStorage).filter(k => /^sb-.*-auth-token/.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
      window.__bootStep = ''; return renderLogin('로그인 정보를 확인하지 못해 초기화했어요. 다시 로그인해 주세요.');
    }
    window.__bootStep = '';
    if (!session) return renderLogin();
    const u = session.user, meta = u.user_metadata || {};
    if (C.USE_VERIFY_FUNCTION) {
      if (sessionStorage.getItem('guildOk') !== '1') {
        if (!session.provider_token) {
          // 로그인 직후가 아니면(토큰 갱신·새 탭·브라우저 재시작) 디스코드 토큰이 없다. 이미 가입 확인이 끝난 계정(프로필 있음)이면 그대로 이용하게 해서 로그인이 반복되지 않게 한다.
          const pr0 = await stepT(sb.from('profiles').select('id').eq('id', u.id).maybeSingle(), '프로필 확인');
          if (!pr0.data) { await sb.auth.signOut(); return renderLogin('다시 로그인해 주세요.'); }
        } else {
          const r = await stepT(sb.functions.invoke('verify-guild', { body: { provider_token: session.provider_token } }), '디스코드 서버 멤버 확인', 20000);
          if (r.error) { await sb.auth.signOut(); return renderLogin('SR컵 디스코드 서버 멤버만 이용할 수 있습니다.'); }
        }
        sessionStorage.setItem('guildOk', '1');
      }
      const pr = await stepT(sb.from('profiles').select('*').eq('id', u.id).single(), '내 프로필 불러오기');
      if (pr.error) throw pr.error;
      me = pr.data;
    } else {
      let inGuild = sessionStorage.getItem('guildOk') === '1';
      if (!inGuild) {
        if (!session.provider_token) { await sb.auth.signOut(); return renderLogin('다시 로그인해 주세요.'); }
        const r = await fetch('https://discord.com/api/users/@me/guilds', { headers: { Authorization: 'Bearer ' + session.provider_token } });
        if (!r.ok) throw new Error('디스코드 서버 목록을 확인하지 못했습니다. 다시 로그인해 주세요.');
        inGuild = (await r.json()).some(g => g.id === C.DISCORD_GUILD_ID);
        if (!inGuild) { await sb.auth.signOut(); return renderLogin('SR컵 디스코드 서버 멤버만 이용할 수 있습니다.'); }
        sessionStorage.setItem('guildOk', '1');
      }
      const name = meta.custom_claims?.global_name || meta.full_name || meta.name || 'user';
      const did = meta.provider_id || meta.sub || u.id;
      const { data, error } = await sb.rpc('ensure_profile', { p_discord_id: String(did), p_name: name, p_in_guild: true });
      if (error) throw error;
      me = data;
    }
    if (window.srSite && await srSite(sb, me.role, $app)) return;
    { const av0 = meta.avatar_url || meta.picture; if (av0 && /^https:\/\/cdn\.discordapp\.com\//.test(av0)) { const av = av0.split('?')[0] + '?size=256'; if (me.avatar_url !== av) sb.rpc('set_avatar', { p_url: av }).then(() => {}, () => {}); } }
    if (me.status !== 'approved') { await renderBlocked(); return; }
    await stepT(loadSongs(), '곡 목록 불러오기', 30000); window.__bootStep = '';
    document.body.classList.add('sub');
    roomId ? renderRoom() : renderLobby();
  } catch (e) { fail(e); }
}

function renderLogin(msg) {
  document.body.classList.remove('sub');
  // 로그인 후 돌아왔는데 오류가 주소에 실려 있으면(예: error_description) 화면에 보여 준다
  if (!msg) { try { const q = new URLSearchParams((location.hash || '').replace(/^#/, '') + '&' + (location.search || '').replace(/^\?/, '')); const ed = q.get('error_description') || q.get('error'); if (ed) { msg = '로그인 오류: ' + ed.replace(/\+/g, ' ').slice(0, 160); history.replaceState(null, '', location.pathname + (roomId ? '?room=' + encodeURIComponent(roomId) : '')); } } catch (_) {} }
  $app.innerHTML = '<div class="card loginc"><a class="joinlink" href="' + esc((window.SRCUP && SRCUP.links && SRCUP.links.discord) || '#') + '" target="_blank" rel="noopener">SRCUP 디스코드에 참여하세요!</a><button id="go" class="btn-block">디스코드로 로그인</button><p class="mute" style="font-size:12px;margin-top:10px">만 14세 이상 이용 가능합니다.</p>' + srLinks() + '<p class="mute">' + esc(msg || '') + '</p></div>';
  document.getElementById('go').onclick = () => sb.auth.signInWithOAuth({ provider: 'discord', options: { scopes: 'identify guilds guilds.members.read', redirectTo: location.origin + location.pathname } });
}

