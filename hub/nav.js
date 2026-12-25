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
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = hub + 'tokens.css'; if (!document.querySelector('link[href*="tokens.css"]')) document.head.appendChild(css);
  function mount() { document.body.insertBefore(el, document.body.firstChild); document.body.classList.add('has-nav'); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  window.SRNav = { show(b) { el.hidden = !b; document.body && document.body.classList.toggle('has-nav', !!b); } };
})();
