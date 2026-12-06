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
  const svg = (p, n) => '<svg viewBox="0 0 24 24" width="' + n + '" height="' + n + '" fill="currentColor" aria-hidden="true">' + p + '</svg>';
  const P = { discord: '<path d="M20.32 4.37a19.8 19.8 0 0 0-4.89-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.26a18.3 18.3 0 0 0-5.48 0 12.6 12.6 0 0 0-.62-1.26.08.08 0 0 0-.08-.04c-1.7.29-3.34.8-4.89 1.52a.07.07 0 0 0-.03.03C.53 8.09-.32 11.7.1 15.26a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 6 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-2a.08.08 0 0 0-.04-.11 13.1 13.1 0 0 1-1.87-.9.08.08 0 0 1-.01-.13c.13-.09.25-.19.37-.28a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01c.12.1.24.19.37.28a.08.08 0 0 1-.01.13c-.6.35-1.23.65-1.88.9a.08.08 0 0 0-.04.11c.36.7.78 1.37 1.23 2a.08.08 0 0 0 .08.03 19.8 19.8 0 0 0 6.01-3.03.08.08 0 0 0 .03-.06c.5-4.12-.62-7.7-2.68-10.86a.06.06 0 0 0-.03-.03zM8.02 13.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42z"/>', fanding: '<path d="M12 21s-6.7-4.35-9.3-8.2C.9 10.1 1.4 6.7 4.2 5c2.3-1.4 5-.7 6.8 1.2.4.4.7.9 1 1.4.3-.5.6-1 1-1.4C14.8 4.3 17.5 3.6 19.8 5c2.8 1.7 3.3 5.1 1.5 7.8C18.7 16.65 12 21 12 21z"/>', youtube: '<path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8zM9.6 15.6V8.4L15.8 12l-6.2 3.6z"/>' };
  window.srIcon = (k, n) => svg(P[k], n || 18);
  const item = [['discord', '디스코드'], ['fanding', '후원(펀딩)'], ['youtube', '유튜브']];
  window.srLinks = () => '<nav class="srlinks">' + item.map(x => '<a href="' + L[x[0]] + '" target="_blank" rel="noopener">' + svg(P[x[0]], 18) + '<span>' + x[1] + '</span></a>').join('') + '</nav>';
  window.srIconLinks = () => item.map(x => '<a href="' + L[x[0]] + '" target="_blank" rel="noopener" title="' + x[1] + '" aria-label="' + x[1] + '">' + svg(P[x[0]], 18) + '</a>').join('');
})();
