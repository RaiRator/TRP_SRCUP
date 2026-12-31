/* SRCUP 친구 · 접속 현황 · 메시지 패널
 * hub/nav.js 가 자동으로 불러옵니다. 로그인하지 않았거나 승인된 멤버가 아니면 아무것도 보이지 않아요.
 * 서버는 duel/supabase/patch94.sql 의 RPC 만 사용합니다 (로그인 세션은 다른 페이지와 같은 localStorage 를 읽어요).
 * 페이지에서 지금 하는 일을 알리려면:  SRFriends.activity({kind:'drill'|'room'|'rank', song:번호, diff:'oni'|'ura', room:방id})
 *                               또는  window.SR_ACTIVITY_FN = () => ({...}) */
(function () {
  'use strict';
  var C = window.DUEL_CONFIG; if (!C || !C.SUPABASE_URL) return;
  var lang = 'ko'; try { lang = localStorage.getItem('taikoRandom:lang') || 'ko'; } catch (e) {}
  var L = {
    ko: { off: '오프라인', login: '로그인', out_sub: '로그인하면 친구·접속 현황을 볼 수 있어요', me_on: '온라인', me_hid: '접속 숨김', cancel: '취소', none_bar: '접속 중인 멤버 없음', all: '전체 보기', m_prof: '내 프로필', m_fr: '친구', m_rk: '친구 순위', fr: '친구', on: '접속 중', mine: '친구', req: '요청', msg: '메시지', only: '친구만 보기', none_on: '지금 접속 중인 멤버가 없어요', none_fr: '아직 친구가 없어요. 접속 중인 멤버나 검색으로 친구를 추가해 보세요',
      none_req: '받은 요청이 없어요', none_msg: '대화가 없어요', search: '닉네임으로 친구 찾기 (2자 이상)', add: '친구 추가', wait: '요청함', accept: '수락', decline: '거절', chat: '메시지', invite: '방으로 초대', join: '참가',
      st_online: '접속 중', st_drill: '기록 도전 중', st_room: '사설방에 있어요', st_rank: '랭크 매치 중', st_off: '오프라인', send: '보내기', ph: '메시지를 입력하세요', back: '목록', settings: '설정',
      hide: '접속 숨기기 (아무에게도 안 보여요)', hidesong: '곡 이름 숨기기', blocks: '차단한 사람', unblock: '해제', block: '차단', remove: '친구 끊기', report: '신고', invited: '이미 초대했어요', invite_msg: '방으로 초대했어요!',
      confirm_block: '차단할까요? 서로 보이지 않고 친구도 끊겨요.', confirm_remove: '친구를 끊을까요?', reported: '신고했어요. 운영진이 확인해요', sent_req: '친구 요청을 보냈어요', now_fr: '친구가 됐어요', err: '잠시 후 다시 시도해 주세요',
      limit: '친구 수 한도(100명)에 도달했어요', slow: '너무 빨라요. 잠시 후 다시 해 주세요', new_msg: '새 메시지', new_req: '친구 요청이 왔어요', title: '친구', open: '친구 창 열기', close: '접기', online_n: '접속', you_invited: '방으로 초대했어요', go: '방 보기' },
    en: { off: 'Offline', login: 'Log in', out_sub: 'Log in to see friends and who is online', me_on: 'Online', me_hid: 'Hidden', cancel: 'Cancel', none_bar: 'No one online', all: 'View all', m_prof: 'My profile', m_fr: 'Friends', m_rk: 'Friend ranks', fr: 'Friends', on: 'Online', mine: 'Friends', req: 'Requests', msg: 'Messages', only: 'Friends only', none_on: 'No one is online right now', none_fr: 'No friends yet. Add someone from the online list or search',
      none_req: 'No requests', none_msg: 'No conversations', search: 'Find by nickname (2+ chars)', add: 'Add friend', wait: 'Requested', accept: 'Accept', decline: 'Decline', chat: 'Message', invite: 'Invite to room', join: 'Join',
      st_online: 'Online', st_drill: 'On a record run', st_room: 'In a private room', st_rank: 'In a ranked match', st_off: 'Offline', send: 'Send', ph: 'Type a message', back: 'Back', settings: 'Settings',
      hide: 'Hide my presence (nobody sees me)', hidesong: 'Hide song names', blocks: 'Blocked', unblock: 'Unblock', block: 'Block', remove: 'Unfriend', report: 'Report', invited: 'Already invited', invite_msg: 'Invited you to the room!',
      confirm_block: 'Block this person? You will no longer see each other and the friendship ends.', confirm_remove: 'Remove this friend?', reported: 'Reported. Staff will review it', sent_req: 'Friend request sent', now_fr: 'You are now friends', err: 'Please try again shortly',
      limit: 'Friend limit (100) reached', slow: 'Too fast. Try again in a moment', new_msg: 'New message', new_req: 'New friend request', title: 'Friends', open: 'Open friends', close: 'Collapse', online_n: 'online', you_invited: 'invited you to play', go: 'View room' },
    ja: { off: 'オフライン', login: 'ログイン', out_sub: 'ログインするとフレンドを確認できます', me_on: 'オンライン', me_hid: '非表示', cancel: 'キャンセル', none_bar: 'オンラインなし', all: 'すべて見る', m_prof: 'マイプロフィール', m_fr: 'フレンド', m_rk: 'フレンド順位', fr: 'フレンド', on: 'オンライン', mine: 'フレンド', req: 'リクエスト', msg: 'メッセージ', only: 'フレンドのみ', none_on: '今オンラインのメンバーはいません', none_fr: 'まだフレンドがいません。オンラインの人や検索から追加してみましょう',
      none_req: 'リクエストはありません', none_msg: '会話はありません', search: 'ニックネームで検索(2文字以上)', add: 'フレンド追加', wait: '申請済み', accept: '承認', decline: '拒否', chat: 'メッセージ', invite: 'ルームに招待', join: '参加',
      st_online: 'オンライン', st_drill: '記録チャレンジ中', st_room: 'プライベートルーム', st_rank: 'ランクマッチ中', st_off: 'オフライン', send: '送信', ph: 'メッセージを入力', back: '一覧', settings: '設定',
      hide: 'オンラインを隠す(誰にも見えません)', hidesong: '曲名を隠す', blocks: 'ブロック中', unblock: '解除', block: 'ブロック', remove: 'フレンド解除', report: '通報', invited: '招待済みです', invite_msg: 'ルームに招待しました!',
      confirm_block: 'ブロックしますか? お互いに見えなくなり、フレンドも解除されます。', confirm_remove: 'フレンドを解除しますか?', reported: '通報しました。運営が確認します', sent_req: 'リクエストを送りました', now_fr: 'フレンドになりました', err: '少し待ってからお試しください',
      limit: 'フレンド上限(100人)です', slow: '操作が早すぎます', new_msg: '新着メッセージ', new_req: 'フレンドリクエスト', title: 'フレンド', open: 'フレンドを開く', close: '閉じる', online_n: 'オンライン', you_invited: 'があなたを招待しました', go: 'ルームを見る' }
  }[lang] || null;
  if (!L) return;
  var T = L, BASE = C.SUPABASE_URL.replace(/\/$/, ''), KEY = C.SUPABASE_PUBLISHABLE_KEY;
  var src = document.currentScript && document.currentScript.src || '', root = src ? new URL('../', src).href : '/', duel = root + 'duel/';

  var DEV = (matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)) ? 'mobile' : 'pc';
  var DN = { ko: { pc: 'PC', mobile: '모바일' }, en: { pc: 'PC', mobile: 'Mobile' }, ja: { pc: 'PC', mobile: 'モバイル' } }[lang];
  function devTag(p) { var d = (p.devices || []).filter(function (x) { return DN[x]; }); return d.length ? ' · ' + d.map(function (x) { return DN[x]; }).join('+') : ''; }
  function devChip(p) { var d = (p.devices || []).filter(function (x) { return DN[x]; }); return d.length ? ' <i class="fr-dv">' + d.map(function (x) { return DN[x]; }).join(' · ') + '</i>' : ''; }
  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lss(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function sess() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i); if (!/^sb-.*-auth-token$/.test(k)) continue;
        var j = JSON.parse(localStorage.getItem(k)), w = !!(j && j.currentSession), s = w ? j.currentSession : j;
        if (s && (s.access_token || s.refresh_token)) return { k: k, j: j, w: w, s: s };
      }
    } catch (e) {} return null;
  }
  function token() { var x = sess(); var s = x && x.s; return (s && s.access_token && (!s.expires_at || s.expires_at * 1000 > Date.now() + 15000)) ? s.access_token : null; }
  /* 만료된 로그인 토큰을 조용히 갱신 (허브처럼 supabase 라이브러리가 없는 화면에서도 로그인이 풀리지 않게) */
  var rp = null;
  function refreshTok() {
    if (rp) return rp; var x = sess(); if (!x || !x.s.refresh_token) return Promise.resolve(null);
    /* supabase 라이브러리가 있는 화면은 그쪽이 갱신한다 (두 곳이 동시에 갱신하면 로그인이 풀리거나 멈출 수 있음) */
    if (window.supabase && window.supabase.createClient) return Promise.resolve(null);
    /* supabase-js 와 같은 잠금을 써서, 두 곳이 동시에 갱신하다 로그인이 풀리는 일을 막는다 */
    function run() {
      var cur = token(); if (cur) return Promise.resolve(cur); // 잠금을 기다리는 사이 다른 쪽이 이미 갱신함
      var y0 = sess(); if (!y0 || !y0.s.refresh_token) return Promise.resolve(null);
      var fa = window.AbortController ? new AbortController() : null; if (fa) setTimeout(function () { fa.abort(); }, 8000);
      return fetch(BASE + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', signal: fa ? fa.signal : undefined, headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify({ refresh_token: y0.s.refresh_token }) })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (n) {
          if (!n || !n.access_token) return null;
          var y = sess() || y0; var s = y.s; s.access_token = n.access_token; if (n.refresh_token) s.refresh_token = n.refresh_token; s.expires_in = n.expires_in; s.expires_at = n.expires_at || (Math.floor(Date.now() / 1000) + (n.expires_in || 3600)); s.token_type = n.token_type || s.token_type; if (n.user) s.user = n.user;
          try { localStorage.setItem(y.k, JSON.stringify(y.w ? { currentSession: s, expiresAt: s.expires_at } : s)); } catch (e) {} return n.access_token;
        });
    }
    var job; if (navigator.locks && navigator.locks.request && window.AbortController) { var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 6000); job = navigator.locks.request('lock:' + x.k, { signal: ac.signal }, function () { clearTimeout(to); return run(); }); } else job = run();
    rp = Promise.resolve(job).then(function (t) { rp = null; return t; }, function () { rp = null; return null; });
    return rp;
  }
  function withTok() { var t = token(); if (t) return Promise.resolve(t); return refreshTok(); }
  var dead = false, failN = 0;
  function rpc(fn, args) {
    return withTok().then(function (t) {
      if (!t) throw new Error('no session');
      return fetch(BASE + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify(args || {}) })
        .then(function (r) { return r.text().then(function (x) { var j = null; try { j = x ? JSON.parse(x) : null; } catch (e) {} if (!r.ok) { var m = (j && (j.message || j.hint)) || ('http ' + r.status); var er = new Error(m); er.status = r.status; throw er; } return j; }); });
    });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function errMsg(e) { var m = String(e && e.message || ''); if (/limit/.test(m)) return T.limit; if (/slow/.test(m)) return T.slow; return T.err; }

  /* ── 곡 이름 ── */
  var songs = {};
  try { songs = JSON.parse(sessionStorage.getItem('srfr:songs') || '{}'); } catch (e) {}
  function loadSongs() {
    if (Object.keys(songs).length) return;
    var t = token(); if (!t) return;
    fetch(BASE + '/rest/v1/songs?select=song_no,title,title_ko&limit=2000', { headers: { apikey: KEY, Authorization: 'Bearer ' + t } }).then(function (r) { return r.ok ? r.json() : []; }).then(function (a) {
      a.forEach(function (s) { songs[s.song_no] = (lang === 'ko' && s.title_ko) || s.title || ''; });
      try { sessionStorage.setItem('srfr:songs', JSON.stringify(songs)); } catch (e) {} paint();
    }).catch(function () {});
  }
  function status(p) {
    var k = p.kind, s = k === 'drill' ? T.st_drill : k === 'room' ? T.st_room : k === 'rank' ? T.st_rank : k === 'offline' ? T.st_off : T.st_online;
    var sn = p.song_no != null ? songs[p.song_no] : '';
    return { text: s, song: (k === 'drill' || k === 'room' || k === 'rank') && sn ? sn + (p.diff ? ' (' + (p.diff === 'ura' ? '裏' : '鬼') + ')' : '') : '' };
  }

  /* ── 상태 ── */
  var S = { open: ls('srfr:open') === '1', tab: 'on', only: ls('srfr:only') === '1', online: [], friends: [], reqs: [], inbox: [], blocks: [], unread: { n: 0, requests: 0 }, chat: null, msgs: [], lastMsg: 0, q: '', found: [], showSet: false, hidden: false, hideSong: false, toast: null };
  var seenToast = +(ls('srfr:seen') || 0), seenReq = +(ls('srfr:seenreq') || 0);

  /* ── DOM ── */
  var css = document.createElement('style');
  css.textContent = [
    '#srfr{position:fixed;z-index:95;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;color:#eef1fb}',
    '#srfr *{box-sizing:border-box}#srfr button,#srfr a.ib{font:inherit;color:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent;min-height:0;min-width:0;height:auto;width:auto;margin:0;line-height:1.3;letter-spacing:0;text-transform:none;box-shadow:none}',
    '#srfr input[type=checkbox]{appearance:auto;-webkit-appearance:checkbox;width:16px;height:16px;min-width:16px;padding:0;margin:0;flex:none;border-radius:3px;background:none;accent-color:#8B5CF6}',
    '#srfr label{display:flex;gap:8px;align-items:center;margin:0;font-size:13px;width:auto}#srfr .fr-hd,#srfr .fr-row,#srfr .fr-flt{font-size:14px}',
    '#srfr .fr-bar{display:flex;align-items:center;gap:8px;height:40px;padding:0 14px;background:#12141E;border:1px solid #2a2f4a;color:#dfe4f7;width:100%;text-align:left}',
    '#srfr .fr-bar b,#srfr .fr-bar span{margin:0;padding:0;line-height:1.2;display:block}#srfr .fr-bar b{font-weight:800;flex:none}#srfr .fr-bar .fr-badge{display:none}#srfr .fr-bar .fr-badge.on{display:inline-flex;line-height:18px}#srfr .fr-bar{align-items:center}#srfr .fr-bar .frsub{flex:1;text-align:left;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#a3adc9;font-size:13px}',
    '#srfr .fr-dot{width:8px;height:8px;border-radius:50%;background:#3ddc97;box-shadow:0 0 8px #3ddc97;flex:none}',
    '#srfr .fr-badge{min-width:18px;height:18px;border-radius:9px;background:#FF4D6D;color:#fff;font-size:11px;font-weight:800;display:none;align-items:center;justify-content:center;padding:0 5px;flex:none}#srfr .fr-badge.on{display:inline-flex}',
    '#srfr .fr-panel{display:none;flex-direction:column;background:#12141E;border:1px solid #2a2f4a;overflow:hidden}#srfr.open .fr-panel{display:flex}',
    '#srfr .fr-hd{display:flex;align-items:center;gap:6px;padding:10px 12px;border-bottom:1px solid #232842}#srfr .fr-hd b{flex:1;font-size:15px}',
    '#srfr .fr-ib,#srfr button.ib,#srfr a.ib{background:none;border:1px solid #2a2f4a;border-radius:8px;padding:4px 9px;font-size:12px;color:#c7cee6;display:inline-block}#srfr .fr-ib:hover{border-color:#8B5CF6;color:#fff}',
    '#srfr .fr-tabs{display:flex;border-bottom:1px solid #232842}#srfr .fr-tabs button{flex:1;background:none;border:0;padding:9px 2px;color:#8f99b8;font-size:13px;font-weight:700;border-bottom:2px solid transparent;position:relative}',
    '#srfr .fr-tabs button.on{color:#fff;border-bottom-color:#8B5CF6}#srfr .fr-tabs .fr-badge{margin-left:4px;vertical-align:1px}',
    '#srfr .fr-body{flex:1;min-height:0;overflow:auto;padding:6px 0}',
    '#srfr .fr-row{display:flex;align-items:center;gap:9px;padding:8px 12px}#srfr .fr-row:hover{background:#181b2b}',
    '#srfr .fr-av{width:34px;height:34px;border-radius:50%;background:#232842 center/cover;flex:none;position:relative;display:flex;align-items:center;justify-content:center;font-weight:800;color:#8f99b8}',
    '#srfr .fr-av.on::after{content:"";position:absolute;right:-1px;bottom:-1px;width:10px;height:10px;border-radius:50%;background:#3ddc97;border:2px solid #12141E}',
    '#srfr .fr-nm{flex:1;min-width:0}#srfr .fr-nm b{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#srfr .fr-nm span{display:block;font-size:12px;color:#8f99b8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '#srfr .fr-dv{font-style:normal;font-size:10px;font-weight:700;color:#8f99b8;border:1px solid #2a2f4a;border-radius:6px;padding:0 5px;margin-left:5px;vertical-align:1px}',
    '#srfr .fr-nm span.act{color:#9ec3ff}',
    '#srfr .fr-ac{display:flex;gap:4px;flex:none}#srfr .fr-pb,#srfr button.pb{background:linear-gradient(135deg,#8B5CF6,#3B82F6);border:0;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:700;color:#fff}#srfr .fr-pb.g,#srfr button.pb.g{background:#232842;color:#c7cee6}',
    '#srfr .fr-empty{padding:26px 16px;text-align:center;color:#8f99b8;font-size:13px}',
    '#srfr .fr-srch{padding:8px 12px}#srfr .fr-srch input,#srfr .fr-cin input{width:100%;background:#0c0e16;border:1px solid #2a2f4a;border-radius:10px;padding:9px 11px;color:#eef1fb;font:inherit;font-size:14px;outline:0}',
    '#srfr .fr-srch input:not([type]):focus,#srfr .fr-cin input:focus{border-color:#8B5CF6}',
    '#srfr .fr-flt{display:flex;align-items:center;gap:8px;padding:6px 12px;color:#a3adc9;font-size:13px}#srfr .fr-flt label{flex:1}',
    '#srfr .fr-msgs{flex:1;min-height:0;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:6px}',
    '#srfr .fr-m{max-width:82%;padding:7px 11px;border-radius:12px;background:#232842;word-break:break-word;font-size:14px;align-self:flex-start}#srfr .fr-m.me{align-self:flex-end;background:linear-gradient(135deg,#6d4fd8,#3b6fd6)}',
    '#srfr .fr-m a{color:#fff;font-weight:800;text-decoration:underline}',
    '#srfr .fr-cin{display:flex;gap:6px;padding:8px 10px;border-top:1px solid #232842}#srfr .fr-cin input{flex:1}',
    '#srfr .fr-set{padding:10px 14px;border-bottom:1px solid #232842;display:flex;flex-direction:column;gap:8px;font-size:13px;color:#c7cee6}#srfr .fr-set label{line-height:1.3}',
    '#srfr .fr-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(var(--nav-h,64px) + 62px);background:#1a1d2e;border:1px solid #8B5CF6;border-radius:12px;padding:9px 14px;font-size:13px;box-shadow:0 8px 28px #0008;z-index:96;max-width:86vw;cursor:pointer}',
    /* 모바일: 하단 탭 바로 위에 항상 보이는 얇은 막대 → 누르면 시트 */
    '#srfr .fr-login{display:flex;align-items:center;gap:8px;text-decoration:none;color:#c7cee6}#srfr .fr-dot.off{background:#6b7391!important;box-shadow:none!important}#srfr .fr-lg{flex:none;background:linear-gradient(135deg,#8B5CF6,#3B82F6);color:#fff;font-weight:800;font-size:13px;padding:7px 14px;border-radius:99px}',
    '#srfl{display:none}@media(min-width:1000px){#srfl{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px;margin-right:10px;border:1px solid #3a4a86;border-radius:19px;background:#12141E;color:#c7cee6;font:800 14px system-ui;text-decoration:none;flex:none}#srfl:hover{background:#232842;color:#fff}#srfl i{width:9px;height:9px;border-radius:50%;background:#6b7391}}',
    '#srfmenu{position:fixed;inset:0;z-index:2147483200;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}#srfmenu .fm-sh{width:100%;max-width:440px;margin:0 8px calc(8px + env(safe-area-inset-bottom));background:#12141E;border:1px solid #2c3354;border-radius:18px;padding:8px;display:grid;gap:6px;animation:frup .18s ease-out}#srfmenu .fm-t{padding:10px 12px 6px;text-align:center}#srfmenu .fm-t b{display:block;font-size:16px;color:#e9edf8}#srfmenu .fm-t small{display:block;margin-top:6px;color:#9aa4c4;font-size:13px;line-height:1.5;word-break:keep-all}#srfmenu button{min-height:50px;border-radius:13px;border:1px solid #2c3354;background:#1a1e33;color:#e9edf8;font-size:15px;font-weight:700;width:auto;padding:0 12px}#srfmenu button.dg{color:#ff7b8f;border-color:#5a2a3a}#srfmenu button.ca{background:transparent;color:#9aa4c4}@keyframes frup{from{transform:translateY(24px);opacity:0}to{transform:none;opacity:1}}',
    '#srfr input[type=checkbox]{appearance:auto!important;-webkit-appearance:checkbox!important;width:18px!important;height:18px!important;min-width:18px!important;max-width:18px!important;min-height:0!important;padding:0!important;margin:0!important;flex:none;border-radius:3px;background:none!important;accent-color:#8B5CF6}',
    'body:has(#leave) #srfr:not(.topmode),body:has(.rmodal:not([hidden])) #srfr:not(.topmode),body.fxon #srfr:not(.topmode),body:has(#drawfx) #srfr:not(.topmode){display:none!important}',
    '@media(max-width:999px){body:not(.has-nav) #srfr{bottom:env(safe-area-inset-bottom)}}',
    '@media(max-width:999px){#srfr{left:0;right:0;bottom:calc(var(--nav-h,64px) + env(safe-area-inset-bottom))}',
    '#srfr .fr-bar{border-left:0;border-right:0;border-radius:0}#srfr .fr-panel{position:absolute;left:0;right:0;bottom:40px;height:min(62vh,520px);border-radius:16px 16px 0 0;border-bottom:0;box-shadow:0 -10px 30px #0009}',
    'body.has-nav{padding-bottom:calc(var(--nav-h,64px) + 62px + env(safe-area-inset-bottom))!important}}',
    /* PC: 오른쪽 접이식 패널 */
    '@media(min-width:1000px){#srfr{right:18px;bottom:18px;width:318px}#srfr .fr-bar{border-radius:12px;box-shadow:0 8px 24px #0007}#srfr.open .fr-bar{border-radius:0 0 12px 12px;border-top:0;box-shadow:none}',
    '#srfr.topmode{top:76px;bottom:auto;right:18px}#srfr.topmode .fr-bar{display:none}#srfr.topmode .fr-panel{height:min(580px,calc(100vh - 100px));border-radius:14px;border-bottom:1px solid #2a2f4a}',
    '#srfr .fr-panel{height:min(560px,calc(100vh - 110px));border-radius:14px 14px 0 0;border-bottom:0;box-shadow:0 12px 34px #0009}}'
  ].join('');
  var box = document.createElement('div'); box.id = 'srfr'; box.hidden = true;
  function mount() { document.head.appendChild(css); document.body.appendChild(box); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

  function avatar(p, on) {
    var u = p.avatar && /^https:\/\//.test(p.avatar) ? p.avatar : '';
    return '<div class="fr-av' + (on ? ' on' : '') + '"' + (u ? ' style="background-image:url(' + esc(u) + ')"' : '') + '>' + (u ? '' : esc((p.name || '?').slice(0, 1))) + '</div>';
  }
  function badgeN() { return (S.unread.n || 0) + (S.unread.requests || 0); }
  function barSub() {
    var f = S.friends.filter(function (x) { return x.online; });
    if (!f.length) return S.online.length ? T.on + ' ' + S.online.length : T.none_bar;
    var p = f.find(function (x) { return x.kind !== 'online'; }) || f[0], st = status(p);
    return p.name + ' · ' + st.text + (st.song ? ' · ' + st.song : '');
  }
  function myState() { return S.hidden ? T.me_hid : T.me_on; }
  function row(p, kind) {
    var st = status(p), on = p.online !== false && p.kind !== 'offline', isF = p.friend === 'friend' || kind === 'fr';
    var line = st.text + (st.song ? ' · ' + st.song : '');
    var ac = '';
    if (kind === 'req') ac = '<button class="fr-pb" data-a="acc" data-fid="' + p.fid + '">' + T.accept + '</button><button class="fr-pb g" data-a="dec" data-fid="' + p.fid + '">' + T.decline + '</button>';
    else {
      if (isF) {
        if (p.room && (p.kind === 'room')) ac += '<button class="fr-pb" data-a="join" data-room="' + esc(p.room) + '">' + T.join + '</button>';
        ac += '<button class="fr-pb g" data-a="chat" data-id="' + esc(p.id) + '" data-name="' + esc(p.name) + '">' + T.chat + (p.unread ? ' <span class="fr-badge on">' + p.unread + '</span>' : '') + '</button><button class="fr-ib" data-a="more" data-id="' + esc(p.id) + '" data-name="' + esc(p.name) + '" data-fr="1" aria-label="more">⋯</button>';
      } else if (p.friend === 'out') ac = '<button class="fr-pb g" disabled>' + T.wait + '</button>';
      else if (p.friend === 'in') ac = '<button class="fr-pb" data-a="acc" data-fid="' + p.fid + '">' + T.accept + '</button>';
      else ac = '<button class="fr-pb" data-a="add" data-id="' + esc(p.id) + '">' + T.add + '</button><button class="fr-ib" data-a="more" data-id="' + esc(p.id) + '" data-name="' + esc(p.name) + '" aria-label="more">⋯</button>';
    }
    return '<div class="fr-row">' + avatar(p, on) + '<div class="fr-nm"><b>' + esc(p.name) + (on ? devChip(p) : '') + '</b><span' + (p.kind && p.kind !== 'online' && p.kind !== 'offline' ? ' class="act"' : '') + '>' + esc(kind === 'req' ? '' : line) + '</span></div><div class="fr-ac">' + ac + '</div></div>';
  }

  /* 로그인이 안 되어 있으면 첫 화면에서 바로 알려 준다 */
  var loginUrl = duel + 'index.html?login=1';
  function paintOut() {
    box.className = ''; box.hidden = window.innerWidth >= 1000;
    box.innerHTML = '<a class="fr-bar fr-login" href="' + loginUrl + '"><span class="fr-dot off"></span><b>' + T.off + '</b><span class="frsub">' + esc(T.out_sub) + '</span><span class="fr-lg">' + T.login + '</span></a>';
    if (!document.getElementById('srfl') && document.body) {
      var me = [].slice.call(document.querySelectorAll('#srtop .me, .px-me')).filter(function (x) { return x.getClientRects().length; })[0];
      if (me) { if (!cs.parentNode) document.head.appendChild(cs); var a = document.createElement('a'); a.id = 'srfl'; a.href = loginUrl; a.innerHTML = '<i></i>' + esc(T.off) + ' · ' + esc(T.login); me.parentNode.insertBefore(a, me); }
    }
  }
  function clearOut() { var a = document.getElementById('srfl'); if (a) a.remove(); }
  function paint() {
    if (!ctx.ok) { if (ctx.out) paintOut(); else box.hidden = true; return; } box.hidden = false; clearOut(); decorate(); paintPill();
    box.className = (S.open ? 'open' : '') + (topmode ? ' topmode' : '');
    var bn = badgeN(), body = '';
    if (S.chat) {
      body = '<div class="fr-hd"><button class="fr-ib" data-a="back">‹ ' + T.back + '</button><b>' + esc(S.chat.name) + '</b>' + ((function () { var q = act(); return q.kind === 'room' && q.room; })() ? '<button class="fr-ib" data-a="invite">' + T.invite + '</button>' : '') + '</div><div class="fr-msgs" id="frmsgs">' + S.msgs.map(function (m) {
        var inner = esc(m.body); if (m.kind === 'invite' && m.room) inner += '<br><a href="' + esc(duel + 'index.html?room=' + encodeURIComponent(m.room)) + '">' + T.go + '</a>';
        return '<div class="fr-m' + (m.mine ? ' me' : '') + '" data-id="' + m.id + '">' + inner + '</div>';
      }).join('') + '</div><div class="fr-cin"><input id="frin" maxlength="500" placeholder="' + esc(T.ph) + '"><button class="fr-pb" data-a="send">' + T.send + '</button></div>';
    } else {
      var list = '';
      if (S.tab === 'on') {
        var a = S.online.filter(function (x) { return !S.only || x.friend === 'friend'; });
        list = '<div class="fr-flt"><label><input type="checkbox" id="fronly"' + (S.only ? ' checked' : '') + '> ' + T.only + '</label><span>' + a.length + '</span></div>' + (a.length ? a.map(function (p) { return row(p); }).join('') : '<div class="fr-empty">' + T.none_on + '</div>');
      } else if (S.tab === 'fr') {
        list = '<div class="fr-srch"><input id="frq" placeholder="' + esc(T.search) + '" value="' + esc(S.q) + '"></div>';
        if (S.q.trim().length >= 2) list += S.found.length ? S.found.map(function (p) { return row(p); }).join('') : '';
        else list += S.friends.length ? S.friends.map(function (p) { return row(p, 'fr'); }).join('') : '<div class="fr-empty">' + T.none_fr + '</div>';
      } else if (S.tab === 'req') list = S.reqs.length ? S.reqs.map(function (p) { return row(p, 'req'); }).join('') : '<div class="fr-empty">' + T.none_req + '</div>';
      else list = S.inbox.length ? S.inbox.map(function (p) { return '<div class="fr-row" data-a="chat" data-id="' + esc(p.id) + '" data-name="' + esc(p.name) + '" style="cursor:pointer">' + avatar(p) + '<div class="fr-nm"><b>' + esc(p.name) + '</b><span>' + esc((p.mine ? '↗ ' : '') + p.last) + '</span></div>' + (p.unread ? '<span class="fr-badge on">' + p.unread + '</span>' : '') + '</div>'; }).join('') : '<div class="fr-empty">' + T.none_msg + '</div>';
      var tb = function (k, n, b) { return '<button data-tab="' + k + '" class="' + (S.tab === k ? 'on' : '') + '">' + n + (b ? '<span class="fr-badge on">' + b + '</span>' : '') + '</button>'; };
      var setH = S.showSet ? '<div class="fr-set"><label><input type="checkbox" id="frhide"' + (S.hidden ? ' checked' : '') + '> ' + T.hide + '</label><label><input type="checkbox" id="frhsong"' + (S.hideSong ? ' checked' : '') + '> ' + T.hidesong + '</label>' + (S.blocks.length ? '<div>' + T.blocks + ': ' + S.blocks.map(function (b) { return esc(b.name) + ' <button class="fr-ib" data-a="unblock" data-id="' + esc(b.id) + '">' + T.unblock + '</button>'; }).join(' · ') + '</div>' : '') + '</div>' : '';
      body = '<div class="fr-hd"><b>' + T.title + '</b><a class="fr-ib" href="' + duel + 'friends.html" style="text-decoration:none">' + T.all + '</a><button class="fr-ib" data-a="set">' + T.settings + '</button><button class="fr-ib" data-a="toggle" aria-label="' + T.close + '">' + T.close + '</button></div>' + setH +
        '<div class="fr-tabs">' + tb('on', T.on + ' ' + S.online.length, 0) + tb('fr', T.mine, S.friends.reduce(function (n, f) { return n + (f.unread || 0); }, 0)) + tb('req', T.req, S.unread.requests) + tb('msg', T.msg, 0) + '</div><div class="fr-body">' + list + '</div>';
    }
    var keep = box.querySelector('#frq'), fq = keep && document.activeElement === keep, ci = box.querySelector('#frin'), cv = ci ? ci.value : '', cf = ci && document.activeElement === ci;
    var ms = box.querySelector('#frmsgs'), atBot = !ms || ms.scrollHeight - ms.scrollTop - ms.clientHeight < 40;
    box.innerHTML = '<div class="fr-panel">' + body + '</div><button class="fr-bar" data-a="toggle" aria-label="' + T.open + '"><span class="fr-dot"></span><b>' + T.title + '</b><span class="frsub">' + esc(myState() + ' · ' + barSub()) + '</span><span class="fr-badge' + (bn ? ' on' : '') + '">' + bn + '</span></button>' + (S.toast ? '<div class="fr-toast" data-a="toast">' + esc(S.toast) + '</div>' : '');
    if (fq) { var n = box.querySelector('#frq'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
    if (ci) { var n2 = box.querySelector('#frin'); if (n2) { n2.value = cv; if (cf) n2.focus(); } }
    var ms2 = box.querySelector('#frmsgs'); if (ms2 && atBot) ms2.scrollTop = ms2.scrollHeight;
  }


  /* ── 상단 바: 메시지·알림 아이콘 + 프로필 메뉴(친구 항목). nav.js 상단 바(#srtop .me)와 허브 PC 헤더(.px-me) 둘 다 지원 ── */
  var decoDone = false, pill = null, topmode = false;
  var IC_MSG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
  var IC_BELL = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>';
  var IC_USERS = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8"/></svg>';
  var cs = document.createElement('style');
  cs.textContent = '#srfp{display:none}@media(min-width:1000px){#srfp{display:inline-flex;align-items:center;gap:2px;height:38px;border:1px solid #3a4a86;border-radius:19px;padding:0 6px;margin-right:10px;background:#12141E;flex:none}'
    + '#srfp button{min-height:0;min-width:0;width:auto;margin:0;display:inline-flex;align-items:center;gap:6px;background:none;border:0;color:#c7cee6;font:inherit;font-weight:800;font-size:14px;height:30px;padding:0 9px;border-radius:15px;cursor:pointer}#srfp button:hover{background:#232842;color:#fff}#srfp button.has{color:#fff}#srfp button.has svg{color:#FF4D6D}'
    + '#srfm{position:fixed;z-index:120;min-width:170px;background:#12141E;border:1px solid #2a2f4a;border-radius:12px;box-shadow:0 14px 34px #000a;padding:6px;display:none}#srfm.on{display:block}#srfm a{display:block;padding:9px 12px;border-radius:8px;color:#dfe4f7;text-decoration:none;font:700 14px system-ui,sans-serif}#srfm a:hover{background:#232842;color:#fff}}';
  function decorate() {
    if (decoDone || !ctx.ok || !document.body) return;
    var me = [].slice.call(document.querySelectorAll('#srtop .me, .px-me')).filter(function (x) { return x.getClientRects().length; })[0]; if (!me) return; decoDone = true; document.head.appendChild(cs);
    pill = document.createElement('div'); pill.id = 'srfp';
    pill.innerHTML = '<button type="button" data-t="on" aria-label="' + T.on + '">' + IC_USERS + '<span class="n">0</span></button><button type="button" data-t="msg" aria-label="' + T.msg + '">' + IC_MSG + '<span class="n">0</span></button><button type="button" data-t="req" aria-label="' + T.req + '">' + IC_BELL + '<span class="n">0</span></button>';
    me.parentNode.insertBefore(pill, me);
    pill.addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; var t = b.dataset.t; if (S.open && !S.chat && S.tab === t) { S.open = false; lss('srfr:open', '0'); paint(); } else window.SRFriends.openTab(t); });
    topmode = true; S.open = false; box.classList.add('topmode');
    var menu = document.createElement('div'); menu.id = 'srfm';
    var mh = (me.getAttribute('href') && me.getAttribute('href') !== '#') ? me.href : duel + 'player.html?id=me';
    menu.innerHTML = '<a href="' + esc(mh) + '">' + T.m_prof + '</a><a href="' + duel + 'friends.html">' + T.m_fr + '</a><a href="' + duel + 'player.html?tab=total&scope=friends">' + T.m_rk + '</a>';
    document.body.appendChild(menu);
    var hideT; function show() { clearTimeout(hideT); var r = me.getBoundingClientRect(); menu.style.top = (r.bottom + 6) + 'px'; menu.style.left = Math.max(8, r.right - 170) + 'px'; menu.classList.add('on'); }
    function hide() { hideT = setTimeout(function () { menu.classList.remove('on'); }, 180); }
    me.addEventListener('mouseenter', show); me.addEventListener('mouseleave', hide); menu.addEventListener('mouseenter', function () { clearTimeout(hideT); }); menu.addEventListener('mouseleave', hide);
    paintPill(); myAvatar(me);
  }
  /* 내 프로필 버튼에 내 디스코드 프로필 사진 */
  function myAvatar(me) {
    var t = token(), uid = ''; try { uid = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (e) {} if (!uid) return;
    fetch(BASE + '/rest/v1/profiles?select=avatar_url&id=eq.' + encodeURIComponent(uid), { headers: { apikey: KEY, Authorization: 'Bearer ' + t } }).then(function (r) { return r.ok ? r.json() : []; }).then(function (a) {
      var u = a && a[0] && a[0].avatar_url; if (!u || !/^https:\/\//.test(u)) return;
      var st = document.createElement('style'); st.textContent = '.srfav{width:24px;height:24px;border-radius:50%;object-fit:cover;flex:none;vertical-align:middle;margin-right:8px;border:1px solid #3a4a86}.px-me .srfav{margin-right:0}';
      document.head.appendChild(st);
      var busy = false;
      function apply() {
        if (busy || me.querySelector('.srfav')) return; busy = true;
        var im = document.createElement('img'); im.className = 'srfav'; im.alt = ''; im.src = u;
        var ic = me.querySelector('svg.px-ic'); if (ic) ic.replaceWith(im); else { me.textContent = me.textContent.replace(/^\s*\u{1F464}\s*/u, ''); me.insertBefore(im, me.firstChild); me.style.display = 'inline-flex'; me.style.alignItems = 'center'; }
        busy = false;
      }
      apply(); try { new MutationObserver(apply).observe(me, { childList: true, characterData: true, subtree: true }); } catch (e) {}
    }).catch(function () {});
  }
  function paintPill() {
    if (!pill) return; var o = pill.children[0], m = pill.children[1], r = pill.children[2];
    o.querySelector('.n').textContent = S.online.length; m.querySelector('.n').textContent = S.unread.n || 0; r.querySelector('.n').textContent = S.unread.requests || 0;
    m.classList.toggle('has', !!S.unread.n); r.classList.toggle('has', !!S.unread.requests);
  }

  /* ── 데이터 ── */
  var ctx = { ok: false, ping: 0 };
  function act() {
    var a = null; try { a = window.SR_ACTIVITY_FN ? window.SR_ACTIVITY_FN() : null; } catch (e) {} a = a || window.SR_ACTIVITY || {};
    return { kind: ['drill', 'room', 'rank'].indexOf(a.kind) >= 0 ? a.kind : 'online', song: a.song || null, diff: a.diff || null, room: a.room || null };
  }
  function ping() {
    if (document.hidden) return Promise.resolve();
    var a = act();
    return rpc('presence_ping', { p_kind: a.kind, p_song: a.song, p_diff: a.diff, p_room: a.room, p_device: DEV }).then(function (r) { ctx.ok = true; if (ctx.out) { ctx.out = false; clearOut(); } S.hidden = !!(r && r.hidden); S.hideSong = !!(r && r.hide_song); failN = 0; })
      .catch(function (e) { if (e.status === 401 || /not approved|no session/.test(e.message)) { ctx.ok = false; ctx.out = !/not approved/.test(e.message); paint(); } failN++; });
  }
  function pull(full) {
    if (!ctx.ok || document.hidden) return Promise.resolve();
    var jobs = [rpc('dm_unread').then(function (u) { S.unread = u || { n: 0, requests: 0 }; notify(); })];
    jobs.push(rpc('presence_list').then(function (x) { S.online = x || []; }));
    jobs.push(rpc('friend_list').then(function (x) { S.friends = x || []; }));
    if (S.open || full) { jobs.push(rpc('friend_requests').then(function (x) { S.reqs = x || []; })); jobs.push(rpc('dm_inbox').then(function (x) { S.inbox = x || []; })); }
    return Promise.all(jobs).catch(function () {}).then(paint);
  }
  function notify() {
    var u = S.unread; if (!u) return;
    if (u.last_id && u.last_id > seenToast) { if (!seenToast) { seenToast = u.last_id; lss('srfr:seen', seenToast); } else { seenToast = u.last_id; lss('srfr:seen', seenToast); if (!(S.open && S.chat && S.chat.id === u.last_from)) toast(T.new_msg + ' · ' + u.last_name + ': ' + (u.last_body || '')); } }
    if (u.requests > seenReq) { toast(T.new_req); }
    seenReq = u.requests; lss('srfr:seenreq', seenReq);
  }
  var tt; function toast(m) { S.toast = m; clearTimeout(tt); tt = setTimeout(function () { S.toast = null; paint(); }, 4500); paint(); }
  function openChat(id, name) {
    S.chat = { id: id, name: name }; S.msgs = []; S.lastMsg = 0; S.open = true; paint(); loadThread(true);
  }
  function loadThread(first) {
    if (!S.chat) return Promise.resolve(); var id = S.chat.id;
    return rpc('dm_thread', { p_with: id, p_after: first ? 0 : S.lastMsg, p_limit: 60 }).then(function (rows) {
      if (!S.chat || S.chat.id !== id) return; rows = rows || [];
      if (first) S.msgs = rows; else rows.forEach(function (m) { if (!S.msgs.some(function (x) { return x.id === m.id; })) S.msgs.push(m); });
      S.msgs.forEach(function (m) { if (m.id > S.lastMsg) S.lastMsg = m.id; }); paint();
      if (rows.length) rpc('dm_unread').then(function (u) { S.unread = u || S.unread; seenToast = Math.max(seenToast, u && u.last_id || 0); paint(); }).catch(function () {});
    }).catch(function () {});
  }
  function doSend(kind, body, room) {
    if (!S.chat) return; return rpc('dm_send', { p_to: S.chat.id, p_body: body, p_kind: kind || 'text', p_room: room || null }).then(function () { return loadThread(false); }).catch(function (e) { toast(errMsg(e)); });
  }

  /* ── 이벤트 ── */
  box.addEventListener('click', function (e) {
    var el = e.target.closest('[data-a],[data-tab]'); if (!el) return;
    if (el.dataset.tab) { S.tab = el.dataset.tab; S.chat = null; paint(); pull(true); return; }
    var a = el.dataset.a, id = el.dataset.id;
    if (a === 'toggle') { S.open = !S.open; lss('srfr:open', S.open ? '1' : '0'); if (S.open) { loadSongs(); pull(true); } paint(); }
    else if (a === 'toast') { S.toast = null; S.open = true; S.tab = (S.unread.requests && !S.unread.n) ? 'req' : 'msg'; S.chat = null; paint(); pull(true); }
    else if (a === 'back') { S.chat = null; paint(); pull(true); }
    else if (a === 'set') { S.showSet = !S.showSet; if (S.showSet) rpc('user_blocks_list').then(function (b) { S.blocks = b || []; paint(); }).catch(function () {}); paint(); }
    else if (a === 'chat') openChat(id, el.dataset.name);
    else if (a === 'send') { var i = box.querySelector('#frin'), v = i && i.value.trim(); if (v) { i.value = ''; doSend('text', v); } }
    else if (a === 'invite') { var ac = act(); if (!(ac.kind === 'room' && ac.room)) { toast(T.invited_need || '방에 들어가 있을 때만 쓸 수 있어요'); return; } var ik = S.chat && S.chat.id, now = Date.now(), lk = 'sr_inv_' + ik + '_' + ac.room, last = 0; try { last = +localStorage.getItem(lk) || 0; } catch (e) {} if (ik && last && now - last < 600000) { toast(T.invited); return; } if (S.sending) return; S.sending = 1; setTimeout(function () { S.sending = 0; }, 3000); try { localStorage.setItem(lk, String(now)); } catch (e) {} doSend('invite', T.invite_msg, ac.room); }
    else if (a === 'join') location.href = duel + 'index.html?room=' + encodeURIComponent(el.dataset.room);
    else if (a === 'add') rpc('friend_request', { p_to: id }).then(function (r) { toast(r === 'friend' ? T.now_fr : T.sent_req); pull(true); if (S.q) search(); }).catch(function (er) { toast(errMsg(er)); });
    else if (a === 'acc') rpc('friend_respond', { p_id: +el.dataset.fid, p_accept: true }).then(function () { toast(T.now_fr); pull(true); }).catch(function (er) { toast(errMsg(er)); });
    else if (a === 'dec') rpc('friend_respond', { p_id: +el.dataset.fid, p_accept: false }).then(function () { pull(true); }).catch(function (er) { toast(errMsg(er)); });
    else if (a === 'unblock') rpc('user_unblock', { p_target: id }).then(function () { S.blocks = S.blocks.filter(function (b) { return b.id !== id; }); paint(); });
    else if (a === 'more') {
      var nm = el.dataset.name || '', isF = el.dataset.fr === '1', items = [];
      if (isF) items.push({ t: T.remove, run: function () { rpc('friend_remove', { p_other: id }).then(function () { pull(true); }); } });
      items.push({ t: T.block, danger: true, ask: T.confirm_block, run: function () { rpc('user_block', { p_target: id }).then(function () { pull(true); }); } });
      menu(nm, items);
    }
  });
  box.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'fronly') { S.only = t.checked; lss('srfr:only', S.only ? '1' : '0'); paint(); }
    else if (t.id === 'frhide' || t.id === 'frhsong') { S.hidden = box.querySelector('#frhide').checked; S.hideSong = box.querySelector('#frhsong').checked; rpc('presence_set', { p_hidden: S.hidden, p_hide_song: S.hideSong }).catch(function () {}); }
  });

  // 친구 메뉴(브라우저 기본 확인창 대신 앱 안의 시트)
  function menu(name, items) {
    var old = document.getElementById('srfmenu'); if (old) old.remove();
    var m = document.createElement('div'); m.id = 'srfmenu';
    function draw(list, title, sub) {
      m.innerHTML = '<div class="fm-sh"><div class="fm-t"><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' + list.map(function (it, i) { return '<button type="button" data-i="' + i + '" class="' + (it.danger ? 'dg' : '') + '">' + esc(it.t) + '</button>'; }).join('') + '<button type="button" class="ca">' + esc(T.cancel) + '</button></div>';
      m.querySelectorAll('button[data-i]').forEach(function (b) { b.onclick = function () { var it = list[+b.dataset.i]; if (it.ask) draw([{ t: it.t, danger: true, run: it.run }], it.t, it.ask); else { m.remove(); it.run(); } }; });
      m.querySelector('.ca').onclick = function () { m.remove(); };
    }
    m.onclick = function (e) { if (e.target === m) m.remove(); };
    draw(items, name, '');
    document.body.appendChild(m);
  }
  var st;
  function search() { var q = S.q.trim(); if (q.length < 2) { S.found = []; paint(); return; } rpc('friend_search', { p_q: q }).then(function (r) { if (S.q.trim() === q) { S.found = r || []; paint(); } }).catch(function () {}); }
  box.addEventListener('input', function (e) { if (e.target.id === 'frq') { S.q = e.target.value; clearTimeout(st); st = setTimeout(search, 300); } });
  box.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.id === 'frin') { e.preventDefault(); var b = box.querySelector('[data-a=send]'); if (b) b.click(); } });

  window.SRFriends = {
    activity: function (a) { window.SR_ACTIVITY = a || null; },
    open: function () { S.open = true; paint(); pull(true); },
    openChat: function (id, name) { openChat(id, name); },
    openTab: function (t) { S.chat = null; S.tab = t; S.open = true; lss('srfr:open', '1'); paint(); pull(true); }
  };

  /* ── 시작 ── */
  /* 새 메시지·요청 확인(가벼운 호출 1개)은 패널이 닫혀 있어도 5초마다, 목록은 열려 있으면 15초 / 닫혀 있으면 30초마다 */
  var listAt = 0;
  function tick() { ping().then(function () { if (ctx.ok) pull(true); listAt = Date.now(); }); }
  /* 3분 넘게 아무 조작이 없으면 확인 간격을 3배로 늘려 서버 요청을 줄인다 (조작하면 바로 원래대로) */
  var lastIn = Date.now(), qn = 0;
  ['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach(function (ev) { window.addEventListener(ev, function () { lastIn = Date.now(); }, { passive: true, capture: true }); });
  function quick() {
    if (!ctx.ok || document.hidden) return;
    if (Date.now() - lastIn > 180000 && !S.open && (++qn % 3)) return;
    if (Date.now() - listAt > (S.open ? 15000 : 30000)) { listAt = Date.now(); pull(S.open); return; }
    rpc('dm_unread').then(function (u) { var o = JSON.stringify(S.unread); S.unread = u || S.unread; notify(); if (JSON.stringify(S.unread) !== o) paint(); }).catch(function () {});
  }
  setInterval(quick, 5000);
  setInterval(function () { if (!document.hidden && S.open && S.chat) loadThread(false); }, 4000);
  setInterval(tick, 30000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { tick(); } });
  window.addEventListener('pagehide', function () { try { var t = token(); if (t) fetch(BASE + '/rest/v1/rpc/presence_leave', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: 'Bearer ' + t }, body: JSON.stringify({ p_device: DEV }) }); } catch (e) {} });
  window.addEventListener('storage', function (e) { if (e.key && /auth-token$/.test(e.key)) { tick(); } });
  document.addEventListener('sr:activity', function () { ping(); });
  loadSongs();
  (function boot() { withTok().then(function (t) { if (!t) { ctx.out = true; paint(); setTimeout(boot, 5000); return; } ping().then(function () { if (!ctx.ok) { setTimeout(boot, 20000); return; } pull(true); }); }); })();
})();
