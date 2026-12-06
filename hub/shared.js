// SRCUP 공용 설정. 링크는 여기 한 곳만 고치면 허브·사설방 모두 바뀝니다.
(function () {
  const base = (document.currentScript.src || '').replace(/shared\.js.*$/, ''), root = new URL('../', base).href;
  window.SRCUP = {
    base,
    links: {
      discord: 'https://discord.com/invite/kFwm4eQMrg',     // SR컵 디스코드 초대 링크
      youtube: 'https://www.youtube.com/@rairatortaiko', // 유튜브 채널
      fanding: 'https://fanding.kr/@SRCUP/',
    },
    sites: {
      hub: base,
      duel: root + 'duel/',
      random: root,                                 // 랜덤 선곡 사이트(저장소 맨 위)
    },
  };
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = base + 'shared.css';
  fetch(css.href).then(r => r.text()).then(t => { const s = document.createElement('style'); s.textContent = t.replace(/__ROOT__/g, base); document.head.appendChild(s); });
  const L = window.SRCUP.links;
  window.srLogo = (small) => '<span class="srlogo' + (small ? ' sm' : '') + '" role="img" aria-label="SRCUP"><i></i></span>';
  window.srLinks = () => '<nav class="srlinks"><a href="' + L.discord + '" target="_blank" rel="noopener">💬 디스코드</a><a href="' + L.youtube + '" target="_blank" rel="noopener">▶ 유튜브</a><a href="' + L.fanding + '" target="_blank" rel="noopener">💜 후원</a></nav>';
})();
