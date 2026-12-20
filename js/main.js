document.addEventListener('visibilitychange', () => { if (!document.hidden && roomId && me) { window._back = true; sb.rpc('touch_room', { p_room: roomId }); refreshRoom(); } });
document.getElementById('brandlogo').innerHTML = srLogo(true);
if (window.srIconLinks) document.getElementById('hsocial').innerHTML = srIconLinks();
if (window.SRI) { const hs = document.getElementById('hsocial'); hs.insertAdjacentHTML('afterbegin', SRI.switcher()); SRI.bindSwitcher(hs); }
boot();

// 하단 고정 액션 바: 곡 미니카드·설정·준비/시작·채팅 버튼을 한 곳으로 모은다 (ID·이벤트는 그대로)
(function () {
  const bar = document.getElementById('actbar'); if (!bar) return;
  ['songmini', 'gearfab', 'readyfab', 'chatfab'].forEach(id => { const e = document.getElementById(id); if (e) bar.appendChild(e); });
  const sync = () => { const vis = [...bar.children].some(c => !c.hidden); if (bar.hidden === vis) bar.hidden = !vis; document.body.classList.toggle('hasbar', vis); document.documentElement.style.setProperty('--abh', (vis ? bar.offsetHeight : 0) + 'px'); };
  new MutationObserver(sync).observe(bar, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true });
  if (window.ResizeObserver) new ResizeObserver(sync).observe(bar);
  sync();
})();
