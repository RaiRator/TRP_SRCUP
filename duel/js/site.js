// 사이트 공지 배너 + 점검 모드 화면 (사설방·랭크·프로필 공용). 서버의 site_status() 를 읽는다.
(function () {
  const T = s => (window.SRI && SRI.T ? SRI.T(s) : s);
  if (window.SRI) SRI.add({
    '공지': ['Notice', 'お知らせ'],
    '점검 중이에요': ['Under maintenance', 'メンテナンス中です'],
    '점검 중입니다. 잠시 후 다시 접속해 주세요.': ['We are under maintenance. Please come back later.', 'メンテナンス中です。しばらくしてからもう一度お試しください。'],
    '점검 모드 ON · 운영진만 이용할 수 있어요': ['Maintenance mode ON · staff only', 'メンテナンスモード ON・運営のみ利用可'],
    '새로고침': ['Reload', '再読み込み'],
    '닫기': ['Close', '閉じる']
  });
  const css = document.createElement('style');
  css.textContent = '.srnotice{display:flex;gap:8px;align-items:flex-start;max-width:720px;margin:0 auto 10px;padding:10px 12px;border-radius:12px;border:1px solid rgba(58,165,181,.55);background:rgba(58,165,181,.12);color:var(--text,#e9edf8);font-size:14px;line-height:1.5}'
    + '.srnotice.mt{border-color:rgba(230,160,40,.7);background:rgba(230,160,40,.14)}.srnotice b{white-space:nowrap}.srnotice span{flex:1;word-break:break-word;white-space:pre-wrap}'
    + '.srnotice button{min-height:28px;padding:0 8px;background:transparent;border:0;color:inherit;font:inherit;opacity:.7;cursor:pointer}'
    + '.srmaint{max-width:420px;margin:12vh auto 0;text-align:center;line-height:1.7}.srmaint h2{margin:8px 0}.srmaint .ic{font-size:44px}';
  document.head.appendChild(css);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function banner(cls, html, onClose) {
    const d = document.createElement('div'); d.className = 'srnotice ' + cls; d.innerHTML = html + (onClose ? '<button aria-label="' + esc(T('닫기')) + '">✕</button>' : '');
    if (onClose) d.querySelector('button').onclick = () => { d.remove(); onClose(); };
    const host = document.querySelector('main') || document.body; host.insertBefore(d, host.firstChild);
  }
  // true 를 돌려주면 점검 화면으로 막힌 것 → 호출한 쪽은 그대로 종료
  window.srSite = async function (sb, role, root) {
    try {
      const r = await sb.rpc('site_status'); if (r.error || !r.data) return false; const s = r.data;
      if (s.maint && role !== 'admin') {
        root.className = ''; root.innerHTML = '<div class="srmaint"><div class="ic">' + ((window.SRCUP && SRCUP.icon) ? SRCUP.icon('wrench') : '') + '</div><h2>' + esc(T('점검 중이에요')) + '</h2><div>' + esc(s.maint_msg || T('점검 중입니다. 잠시 후 다시 접속해 주세요.')) + '</div><p><button onclick="location.reload()">' + esc(T('새로고침')) + '</button></p></div>';
        return true;
      }
      if (s.maint) banner('mt', '<b>' + ((window.SRCUP && SRCUP.icon) ? SRCUP.icon('wrench') : '') + '</b><span>' + esc(T('점검 모드 ON · 운영진만 이용할 수 있어요')) + '</span>');
      if (s.notice_on && s.notice) {
        let seen = 0; try { seen = +localStorage.getItem('srNoticeSeen') || 0; } catch (_) {}
        if (s.notice_id > seen) banner('', '<b>' + ((window.SRCUP && SRCUP.icon) ? SRCUP.icon('megaphone') : '') + ' ' + esc(T('공지')) + '</b><span>' + esc(s.notice) + '</span>', () => { try { localStorage.setItem('srNoticeSeen', String(s.notice_id)); } catch (_) {} });
      }
    } catch (_) {}
    return false;
  };
})();
