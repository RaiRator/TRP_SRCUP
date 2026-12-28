// 공용 아바타 + 디스코드 장식(테두리). 로비/대기실/랭크 어디서나 srAv / srDeco 로 같은 모양을 씁니다.
// p = { display_name, avatar_url, avatar_deco, show_deco, is_dummy }
(function () {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const BASE = () => window.SR_DECO_BASE || 'https://cdn.discordapp.com/avatar-decoration-presets/';
  const st = document.createElement('style');
  st.textContent = '.avd{position:relative;display:inline-block;line-height:0;flex:none;vertical-align:middle}' +
    '.avd>.deco{position:absolute;left:-10%;top:-10%;width:120%;height:120%;max-width:none;pointer-events:none;z-index:2;object-fit:contain;border:0;border-radius:0;filter:none}' +
    '.avd>.avs{color:#fff!important;font-size:inherit!important;font-weight:800;font-style:normal}.avs{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;object-fit:cover;background:#2a3050;color:#fff;font-weight:800;line-height:1;overflow:hidden}';
  document.head.appendChild(st);
  const hue = t => [...String(t)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  // 랭크 티어 프레임: 링 크기 / 구멍 크기 비율 (img/frames 이미지 기준). 구멍이 아바타보다 2% 작게 겹쳐서 틈이 안 보이게 함
  const FR = { bronze: 1.1796, silver: 1.1632, gold: 1.1804, platinum: 1.2369, diamond: 1.3468, master: 1.3167 };
  window.SR_FRAMES = FR;
  const FBASE = () => window.SR_FRAME_BASE || 'img/frames/';
  // 테두리 이미지 태그: 선택한 랭크 프레임 우선, 없으면 디스코드 장식 (없거나 끄면 빈 문자열)
  window.srDeco = p => {
    if (!p) return '';
    if (p.frame_id && FR[p.frame_id]) {
      const k = FR[p.frame_id] * 0.98, off = -(k - 1) / 2 * 100;
      return '<img class="deco frm" src="' + FBASE() + p.frame_id + '.png" alt="" style="width:' + (k * 100).toFixed(1) + '%;height:' + (k * 100).toFixed(1) + '%;left:' + off.toFixed(1) + '%;top:' + off.toFixed(1) + '%" onerror="this.remove()">';
    }
    if (!p.avatar_deco || p.show_deco === false || !/^[A-Za-z0-9_]{1,80}$/.test(p.avatar_deco)) return '';
    return '<img class="deco" src="' + BASE() + p.avatar_deco + '.png?size=160&passthrough=false" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">';
  };
  // 아바타만 (원형)
  window.srAvImg = (p, cls) => {
    const nm = (p && p.display_name) || '?', url = p && p.avatar_url;
    return url && /^https:\/\/cdn\.discordapp\.com\//.test(url)
      ? '<img class="' + (cls || 'avs') + '" src="' + esc(url) + '" alt="" referrerpolicy="no-referrer" loading="lazy">'
      : '<span class="' + (cls || 'avs') + '" style="background:linear-gradient(135deg,hsl(' + hue(nm) + ' 60% 46%),hsl(' + (hue(nm) + 50) + ' 60% 28%))">' + (p && p.is_dummy ? (window.SRCUP && SRCUP.icon ? SRCUP.icon('bot') : 'B') : esc([...nm][0] || '?')) + '</span>';
  };
  // 크기 지정한 완성형 (아바타 + 장식)
  window.srAv = (p, size, extra) => '<span class="avd' + (extra ? ' ' + extra : '') + '" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.42) + 'px">' + window.srAvImg(p) + window.srDeco(p) + '</span>';
})();
