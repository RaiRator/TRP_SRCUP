// 곡 능력치 등급(처리/체력/테크) 공용 모듈 — 사설방·랭크·곡 열람 화면에서 같이 쓴다.
(function () {
  const map = new Map(), subs = [];
  let ready = false, loading = null;
  const KEY = 'srGradesV3';
  const ORDER = { 'SS': 11, 'S+': 10, 'S': 9, 'A+': 8, 'A': 7, 'B+': 6, 'B': 5, 'C': 4, 'D': 3, 'E': 2, 'F': 1 };
  const norm = g => g;   // F~SS 열한 단계 그대로 사용
  const AX = [['proc', '처리', 'g_proc'], ['stam', '체력', 'g_stam'], ['tech', '테크', 'g_tech']];
  const css = document.createElement('style');
  css.textContent = '.gchips{display:flex;gap:4px;flex-wrap:wrap;margin-top:5px}'
    + '.gchip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px 1px 6px;border-radius:999px;font-size:11px;line-height:18px;font-weight:700;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);color:#c3c9d8;white-space:nowrap}'
    + '.gchip b{font-size:12px}'
    + '.gchip.gF b{color:#6b7286}.gchip.gE b{color:#7d869c}.gchip.gD b{color:#8e97ad}.gchip.gC b{color:#9aa3b5}.gchip.gB b{color:#55d68a}.gchip.gA b{color:#5ab4ff}.gchip.gS b{color:#ffcf40}.gchip.gSS b{background:linear-gradient(90deg,#ff7ab8,#b07bff,#5ab4ff);-webkit-background-clip:text;background-clip:text;color:transparent}.gchip.gSp b{color:#ffe08a}.gchip.gAp b{color:#8fd0ff}.gchip.gBp b{color:#8ee6b0}'
    + '.gchip.gS,.gchip.gSp{border-color:rgba(255,207,64,.45)}.gchip.gSS{border-color:rgba(176,123,255,.6)}.gchip.gA{border-color:rgba(90,180,255,.35)}'
    + '.gchip.gx b{color:#6b7286}';
  document.head.appendChild(css);
  const CLS = { 'SS': 'gSS', 'S+': 'gSp', 'A+': 'gAp', 'B+': 'gBp' };
  const cls = g => CLS[g] || ('g' + (g || 'x'));
  function chip(label, g) { return '<span class="gchip ' + cls(g) + '">' + label + ' <b>' + (g || '–') + '</b></span>'; }
  const api = {
    map, ORDER, AX, norm,
    get: (no, diff) => map.get(no + ':' + (diff === 'ura' ? 'ura' : 'oni')) || null,
    chips(no, diff) {
      const r = api.get(no, diff); if (!r) return '';
      return '<div class="gchips">' + AX.map(a => chip(a[1], r[a[0]])).join('') + '</div>';
    },
    onReady(cb) { if (ready) cb(); else subs.push(cb); },
    async load(sb) {
      if (ready) return; if (loading) return loading;
      loading = (async () => {
        let rows = null;
        try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (c && Date.now() - c.t < 3600e3) rows = c.rows; } catch (_) {}
        if (!rows) {
          rows = [];
          for (let from = 0; ; from += 1000) {
            const { data, error } = await sb.from('song_grades').select('song_no,diff,notes,g_proc,g_stam,g_tech').order('song_no').range(from, from + 999);
            if (error) throw error; rows.push(...data); if (data.length < 1000) break;
          }
          try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), rows })); } catch (_) {}
        }
        rows.forEach(r => map.set(r.song_no + ':' + r.diff, { notes: r.notes, proc: norm(r.g_proc), stam: norm(r.g_stam), tech: norm(r.g_tech) }));
        ready = true; subs.splice(0).forEach(f => { try { f(); } catch (_) {} });
      })().catch(() => { loading = null; });
      return loading;
    }
  };
  window.SRG = api;
})();
