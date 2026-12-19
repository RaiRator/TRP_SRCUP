// SRCUP 허브 공지: 사설방 운영 페이지에서 올린 공지를 허브에서도 보여 줍니다. (공개 읽기 전용)
(function () {
  var URL0 = 'https://ejfdohqpytqadocbkorg.supabase.co', KEY = 'sb_publishable_AqZ0xv0Pn8lLC1EvmzVP7g_aeyttXlI';
  var L = (window.SRI && SRI.lang) || 'ko', tt = { ko: ['📢 공지', '🛠️ 점검 중'], en: ['📢 Notice', '🛠️ Maintenance'], ja: ['📢 お知らせ', '🛠️ メンテナンス中'] }[L] || ['📢 공지', '🛠️ 점검 중'];
  var css = document.createElement('style');
  css.textContent = '.hubnotice{margin:0 0 14px;padding:12px 14px;border-radius:14px;border:1px solid rgba(58,160,227,.55);background:rgba(58,160,227,.12);font-size:14px;line-height:1.55;animation:rise .5s ease both}.hubnotice.mt{border-color:rgba(230,160,40,.7);background:rgba(230,160,40,.14)}.hubnotice b{display:block;margin-bottom:2px}.hubnotice span{white-space:pre-wrap;word-break:break-word}';
  document.head.appendChild(css);
  function add(cls, title, text) {
    var d = document.createElement('div'); d.className = 'hubnotice ' + cls;
    var b = document.createElement('b'); b.textContent = title; var s = document.createElement('span'); s.textContent = text;
    d.appendChild(b); d.appendChild(s);
    var m = document.querySelector('.menu'); if (m && m.parentNode) m.parentNode.insertBefore(d, m);
  }
  fetch(URL0 + '/rest/v1/rpc/site_status', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: '{}' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (s) {
      if (!s) return;
      if (s.maint) add('mt', tt[1], s.maint_msg || '');
      if (s.notice_on && s.notice) add('', tt[0], s.notice);
    }).catch(function () {});
})();
