// SRCUP 하단 탭 (홈/랜덤/대전/순위/프로필). 페이지에 <script src=".../hub/nav.js"></script> 한 줄만 넣으면 됩니다.
// 독립 실행: shared.js·i18n.js 없이도 동작합니다. 숨기기: SRNav.show(false)
(function () {
  if (window.self !== window.top) return; // 방 안에서 열린 보기 창(iframe)에서는 내비 숨김
  const src = document.currentScript.src, hub = src.replace(/nav\.js.*$/, ''), root = new URL('../', hub).href, duel = root + 'duel/';
  let lang = 'ko'; try { lang = localStorage.getItem('taikoRandom:lang') || 'ko'; } catch (e) {}
  const SL = { ko: '곡 열람', en: 'Songs', ja: '曲一覧' }[lang] || '곡 열람';
  const N = { ko: ['홈', '랜덤', '대전', '순위', '프로필'], en: ['Home', 'Random', 'Battle', 'Ranks', 'Profile'], ja: ['ホーム', 'ランダム', '対戦', '順位', 'プロフ'] }[lang] || ['홈', '랜덤', '대전', '순위', '프로필'];
  const p = location.pathname, q = new URLSearchParams(location.search), f = p.split('/').pop();
  let on = -1;
  if (/\/hub\//.test(p)) on = 0;
  else if (/\/duel\//.test(p)) on = (f === 'profile.html' || (f === 'player.html' && q.get('id') === 'me')) ? 4 : (f === 'songs.html' || f === 'song.html') ? 5 : (f === 'player.html' || f === 'rank.html') ? 3 : (f === '' || f === 'index.html') ? 2 : -1;
  else on = 1;
  const SV = { home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>', dice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r=".6"/><circle cx="15.5" cy="8.5" r=".6"/><circle cx="12" cy="12" r=".6"/><circle cx="8.5" cy="15.5" r=".6"/><circle cx="15.5" cy="15.5" r=".6"/></svg>', swords: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" x2="19" y1="19" y2="13"/><line x1="16" x2="20" y1="16" y2="20"/><line x1="19" x2="21" y1="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" x2="9" y1="14" y2="18"/><line x1="7" x2="4" y1="17" y2="20"/><line x1="3" x2="5" y1="19" y2="21"/></svg>', medal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/></svg>', user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>', music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>' };
  const T = [[hub, SV.home], [root, SV.dice], [duel, SV.swords], [duel + 'player.html', SV.medal], [duel + 'player.html?id=me', SV.user]];
  const el = document.createElement('nav'); el.id = 'srnav'; el.setAttribute('aria-label', 'SRCUP');
  const a = (h, ic, nm, i, pc) => '<a href="' + h + '"' + ' class="' + (i === on ? 'on' : '') + (pc ? ' pconly' : '') + '"' + (i === on ? ' aria-current="page"' : '') + '><i>' + ic + '</i>' + nm + '</a>';
  el.innerHTML = T.slice(0, 4).map((t, i) => a(t[0], t[1], N[i], i)).join('') + a(duel + 'songs.html', SV.music, SL, 5, true) + a(T[4][0], T[4][1], N[4], 4);
  // PC(1000px+) 상단 바: 허브 PC 메인과 같은 디자인
  const TL = { ko: ['랜덤 선곡', '대전', '순위', '곡 열람', '내 프로필', '디스코드 참여'], en: ['Random Pick', 'Battle', 'Ranks', 'Songs', 'My profile', 'Join Discord'], ja: ['ランダム選曲', '対戦', '順位', '曲一覧', '👤 マイプロフィール', 'Discordに参加'] }[lang] || [];
  const top = document.createElement('div'); top.id = 'srtop'; top.setAttribute('role', 'banner');
  const topOn = on === 1 ? 0 : on === 2 ? 1 : on === 3 ? 2 : on === 5 ? 3 : -1, discord = (window.SRCUP && SRCUP.links && SRCUP.links.discord) || 'https://discord.com/invite/kFwm4eQMrg';
  top.innerHTML = '<a class="tl" href="' + hub + '">' + '<span class="slg" role="img" aria-label="SRCUP"><i></i></span>' + '</a><nav>'
    + [[root, 0], [duel, 1], [duel + 'player.html', 2], [duel + 'songs.html', 3]].map(t => '<a href="' + t[0] + '"' + (t[1] === topOn ? ' class="on" aria-current="page"' : '') + '>' + TL[t[1]] + '</a>').join('')
    + '</nav><a class="me' + (on === 4 ? ' on' : '') + '" href="' + duel + 'player.html?id=me">' + TL[4] + '</a><a class="cta" href="' + discord + '" target="_blank" rel="noopener">' + TL[5] + '</a>';
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = hub + 'tokens.css'; if (!document.querySelector('link[href*="tokens.css"]')) document.head.appendChild(css);
  function mount() { document.body.insertBefore(el, document.body.firstChild); document.body.insertBefore(top, document.body.firstChild); document.body.classList.add('has-nav'); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  // 친구·접속 현황 패널 (로그인한 멤버에게만 보임)
  function loadFr() { if (document.getElementById('srfr-js') || !window.DUEL_CONFIG) return; const sc = document.createElement('script'); sc.id = 'srfr-js'; sc.src = hub + 'friends.js?v=20261231g'; sc.async = true; document.head.appendChild(sc); }
  if (document.readyState === 'complete') loadFr(); else window.addEventListener('load', loadFr);
  // 방 안에서 프로필·순위·곡 열람 등을 누르면 방을 나가지 않고 위에 창으로 띄운다
  document.addEventListener('click', function (e) {
    if (!document.getElementById('leave') || !window.SRCUP || !SRCUP.openSheet || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey) return;
    const a = e.target.closest && e.target.closest('#srnav a[href], #srtop a[href], #srfr a[href], #srfm a[href]'); if (!a) return;
    const u = new URL(a.href, location.href); if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && !u.search) return;
    e.preventDefault(); e.stopPropagation(); SRCUP.openSheet(u.href, (a.textContent || '').trim());
  }, true);
  window.SRNav = { show(b) { el.hidden = !b; document.body && document.body.classList.toggle('has-nav', !!b); } };
})();
