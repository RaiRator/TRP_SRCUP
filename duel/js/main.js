document.addEventListener('visibilitychange', () => { if (!document.hidden && roomId && me) { sb.rpc('touch_room', { p_room: roomId }); refreshRoom(); } });
document.getElementById('brandlogo').innerHTML = srLogo(true);
if (window.srIconLinks) document.getElementById('hsocial').innerHTML = srIconLinks();
if (window.SRI) { const hs = document.getElementById('hsocial'); hs.insertAdjacentHTML('afterbegin', SRI.switcher()); SRI.bindSwitcher(hs); }
boot();
