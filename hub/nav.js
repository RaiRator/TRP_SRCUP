// SRCUP 하단 탭 (홈/랜덤/대전/순위/프로필). 페이지에 <script src=".../hub/nav.js"></script> 한 줄만 넣으면 됩니다.
// 독립 실행: shared.js·i18n.js 없이도 동작합니다. 숨기기: SRNav.show(false)
(function () {
  const src = document.currentScript.src, hub = src.replace(/nav\.js.*$/, ''), root = new URL('../', hub).href, duel = root + 'duel/';
  let lang = 'ko'; try { lang = localStorage.getItem('taikoRandom:lang') || 'ko'; } catch (e) {}
  const SL = { ko: '곡 열람', en: 'Songs', ja: '曲一覧' }[lang] || '곡 열람';
  const N = { ko: ['홈', '랜덤', '대전', '순위', '프로필'], en: ['Home', 'Random', 'Battle', 'Ranks', 'Profile'], ja: ['ホーム', 'ランダム', '対戦', '順位', 'プロフ'] }[lang] || ['홈', '랜덤', '대전', '순위', '프로필'];
  const p = location.pathname, q = new URLSearchParams(location.search), f = p.split('/').pop();
  let on = -1;
  if (/\/hub\//.test(p)) on = 0;
  else if (/\/duel\//.test(p)) on = (f === 'profile.html' || (f === 'player.html' && q.get('id') === 'me')) ? 4 : (f === 'songs.html' || f === 'song.html') ? 5 : (f === 'player.html' || f === 'rank.html') ? 3 : (f === '' || f === 'index.html') ? 2 : -1;
  else on = 1;
  const T = [[hub, '🏠'], [root, '🎲'], [duel, '⚔️'], [duel + 'player.html', '🏅'], [duel + 'player.html?id=me', '👤']];
  const el = document.createElement('nav'); el.id = 'srnav'; el.setAttribute('aria-label', 'SRCUP');
  const a = (h, ic, nm, i, pc) => '<a href="' + h + '"' + ' class="' + (i === on ? 'on' : '') + (pc ? ' pconly' : '') + '"' + (i === on ? ' aria-current="page"' : '') + '><i>' + ic + '</i>' + nm + '</a>';
  el.innerHTML = T.slice(0, 4).map((t, i) => a(t[0], t[1], N[i], i)).join('') + a(duel + 'songs.html', '🎵', SL, 5, true) + a(T[4][0], T[4][1], N[4], 4);
  // PC(1000px+) 상단 바: 허브 PC 메인과 같은 디자인
  const TL = { ko: ['랜덤 선곡', '대전', '순위', '곡 열람', '👤 내 프로필', '디스코드 참여'], en: ['Random Pick', 'Battle', 'Ranks', 'Songs', '👤 My profile', 'Join Discord'], ja: ['ランダム選曲', '対戦', '順位', '曲一覧', '👤 マイプロフィール', 'Discordに参加'] }[lang] || [];
  const top = document.createElement('div'); top.id = 'srtop'; top.setAttribute('role', 'banner');
  const topOn = on === 1 ? 0 : on === 2 ? 1 : on === 3 ? 2 : on === 5 ? 3 : -1, discord = (window.SRCUP && SRCUP.links && SRCUP.links.discord) || 'https://discord.com/invite/kFwm4eQMrg';
  top.innerHTML = '<a class="tl" href="' + hub + '">' + '<span class="slg" role="img" aria-label="SRCUP"><i></i></span>' + '</a><nav>'
    + [[root, 0], [duel, 1], [duel + 'player.html', 2], [duel + 'songs.html', 3]].map(t => '<a href="' + t[0] + '"' + (t[1] === topOn ? ' class="on" aria-current="page"' : '') + '>' + TL[t[1]] + '</a>').join('')
    + '</nav><a class="me' + (on === 4 ? ' on' : '') + '" href="' + duel + 'player.html?id=me">' + TL[4] + '</a><a class="cta" href="' + discord + '" target="_blank" rel="noopener">' + TL[5] + '</a>';
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = hub + 'tokens.css'; if (!document.querySelector('link[href*="tokens.css"]')) document.head.appendChild(css);
  function mount() { document.body.insertBefore(el, document.body.firstChild); document.body.insertBefore(top, document.body.firstChild); document.body.classList.add('has-nav'); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  // 친구·접속 현황 패널 (로그인한 멤버에게만 보임)
  function loadFr() { if (document.getElementById('srfr-js') || !window.DUEL_CONFIG) return; const sc = document.createElement('script'); sc.id = 'srfr-js'; sc.src = hub + 'friends.js?v=20261229d'; sc.async = true; document.head.appendChild(sc); }
  if (document.readyState === 'complete') loadFr(); else window.addEventListener('load', loadFr);
  window.SRNav = { show(b) { el.hidden = !b; document.body && document.body.classList.toggle('has-nav', !!b); } };
})();
