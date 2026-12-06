// SRCUP 공용 설정. 링크는 여기 한 곳만 고치면 허브·사설방 모두 바뀝니다.
(function () {
  const base = (document.currentScript.src || '').replace(/shared\.js.*$/, '');
  window.SRCUP = {
    base,
    links: {
      discord: 'https://discord.gg/__FILL__',     // SR컵 디스코드 초대 링크
      youtube: 'https://www.youtube.com/@__FILL__', // 유튜브 채널
      blog: 'https://__FILL__',                     // 블로그(후원) 링크
    },
    sites: {
      hub: base,
      duel: base + 'duel/',
      random: 'https://__FILL__',                   // 랜덤 선곡 사이트 주소
    },
  };
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = base + 'shared.css';
  fetch(css.href).then(r => r.text()).then(t => { const s = document.createElement('style'); s.textContent = t.replace(/__ROOT__/g, base); document.head.appendChild(s); });
  const L = window.SRCUP.links;
  window.srLogo = (small) => '<span class="srlogo' + (small ? ' sm' : '') + '" role="img" aria-label="SRCUP"><i></i></span>';
  window.srLinks = () => '<nav class="srlinks"><a href="' + L.discord + '" target="_blank" rel="noopener">💬 디스코드</a><a href="' + L.youtube + '" target="_blank" rel="noopener">▶ 유튜브</a><a href="' + L.blog + '" target="_blank" rel="noopener">☕ 후원·블로그</a></nav>';
})();
