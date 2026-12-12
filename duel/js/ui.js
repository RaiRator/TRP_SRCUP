const IS_PC = !(matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)), pcBlock = () => IS_PC && !(me && me.role === 'admin');
const T = (...a) => (window.SRI ? SRI.T(...a) : a[0].replace(/\{(\d+)\}/g, (_, i) => a[+i + 1] ?? '')), SRI_KO = !window.SRI || SRI.lang === 'ko';
let mkMode = 'random', pickHold = 0, moveSel = null, cardSel = null, cardPopTarget = null;
// 바뀐 부분만 고쳐 그리기: 화면 전체를 갈아끼우지 않아 깜빡임·사진 재로딩·입력 초기화가 없다
function morphInto(root, html) { const t = document.createElement('template'); t.innerHTML = html; if (window.SRI && SRI.walk) [...t.content.children].forEach(c => SRI.walk(c)); morphKids(root, t.content); }
function morphKids(a, b) {
  const A = [...a.childNodes], B = [...b.childNodes], n = Math.max(A.length, B.length);
  for (let i = 0; i < n; i++) {
    const x = A[i], y = B[i];
    if (!y) { x.remove(); continue; }
    if (!x) { a.appendChild(y); continue; }
    if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) { a.replaceChild(y, x); continue; }
    if (x.nodeType === 3 || x.nodeType === 8) { if (x.data !== y.data) x.data = y.data; continue; }
    for (const at of [...x.attributes]) if (!y.hasAttribute(at.name) && !(x.nodeName === 'DETAILS' && at.name === 'open')) x.removeAttribute(at.name);
    for (const at of [...y.attributes]) { if (x.nodeName === 'DETAILS' && at.name === 'open') continue; if (x.getAttribute(at.name) !== at.value) x.setAttribute(at.name, at.value); }
    if (x.nodeName === 'INPUT' || x.nodeName === 'TEXTAREA' || x.nodeName === 'SELECT' || x.hasAttribute('data-dl')) continue;
    morphKids(x, y);
  }
}
window.addEventListener('focus', () => { if (pickHold) setTimeout(() => { pickHold = 0; }, 2500); });
function askText(title, ph) {
  return new Promise(res => {
    const w = document.createElement('div'); w.className = 'modal';
    w.innerHTML = `<div class="mbox"><b>${esc(title)}</b><input id="mi" type="text" inputmode="text" autocomplete="off" placeholder="${esc(ph || '')}" maxlength="40"><div class="mbtn"><button class="ghost" id="mc">${esc(T('취소'))}</button><button id="mo">${esc(T('확인'))}</button></div></div>`;
    document.body.appendChild(w);
    const mi = w.querySelector('#mi'), done = v => { w.remove(); res(v); };
    w.querySelector('#mc').onclick = () => done(null); w.querySelector('#mo').onclick = () => done(mi.value);
    mi.onkeydown = e => { if (e.key === 'Enter') done(mi.value); }; w.onclick = e => { if (e.target === w) done(null); };
    setTimeout(() => mi.focus(), 50);
  });
}
var _dsT = 0, _dsP = null;
function dsync(now) { // 디스코드 현황판 동기화(실패해도 무시, 10초에 1번)
  const left = _dsT + 10000 - Date.now();
  if (left > 0 && !now) { if (!_dsP) _dsP = setTimeout(() => { _dsP = null; dsync(); }, left); return Promise.resolve(); }
  _dsT = Date.now(); return Promise.race([sb.functions.invoke('notify-room', { body: { sync: true } }).catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
}
