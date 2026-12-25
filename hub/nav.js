// SRCUP 하단 탭 (홈/랜덤/대전/순위/프로필). 페이지에 <script src=".../hub/nav.js"></script> 한 줄만 넣으면 됩니다.
// 독립 실행: shared.js·i18n.js 없이도 동작합니다. 숨기기: SRNav.show(false)
(function () {
  const src = document.currentScript.src, hub = src.replace(/nav\.js.*$/, ''), root = new URL('../', hub).href, duel = root + 'duel/';
  let lang = 'ko'; try { lang = localStorage.getItem('taikoRandom:lang') || 'ko'; } catch (e) {}
  const N = { ko: ['홈', '랜덤', '대전', '순위', '프로필'], en: ['Home', 'Random', 'Battle', 'Ranks', 'Profile'], ja: ['ホーム', 'ランダム', '対戦', '順位', 'プロフ'] }[lang] || ['홈', '랜덤', '대전', '순위', '프로필'];
  const p = location.pathname, q = new URLSearchParams(location.search), f = p.split('/').pop();
  let on = -1;
  if (/\/hub\//.test(p)) on = 0;
  else if (/\/duel\//.test(p)) on = (f === 'profile.html' || (f === 'player.html' && q.get('id') === 'me')) ? 4 : (f === 'player.html' || f === 'rank.html' || f === 'songs.html') ? 3 : (f === '' || f === 'index.html') ? 2 : -1;
  else on = 1;
  const T = [[hub, '🏠'], [root, '🎲'], [duel, '⚔️'], [duel + 'player.html', '🏅'], [duel + 'player.html?id=me', '👤']];
  const el = document.createElement('nav'); el.id = 'srnav'; el.setAttribute('aria-label', 'SRCUP');
  el.innerHTML = T.map((t, i) => '<a href="' + t[0] + '"' + (i === on ? ' class="on" aria-current="page"' : '') + '><i>' + t[1] + '</i>' + N[i] + '</a>').join('');
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = hub + 'tokens.css'; if (!document.querySelector('link[href*="tokens.css"]')) document.head.appendChild(css);
  function mount() { document.body.appendChild(el); document.body.classList.add('has-nav'); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
  window.SRNav = { show(b) { el.hidden = !b; document.body && document.body.classList.toggle('has-nav', !!b); } };
})();
