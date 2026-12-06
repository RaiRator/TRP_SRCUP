// SRCUP 다국어(한/EN/日). 허브·사설방 공용.
// 언어 설정은 랜덤 선곡 사이트와 같은 저장 키를 써서, 한 곳에서 바꾸면 모두 따라갑니다.
// 사전은 SRI.add({ '한국어 문구': ['English', '日本語'] }). 문구 안의 {0} {1} 은 바뀌는 부분(이름, 숫자)입니다.
// 사전에 없는 문구는 한국어 그대로 보입니다.
(function () {
  const KEY = 'taikoRandom:lang', LANGS = ['ko', 'en', 'ja'];
  let lang = 'ko';
  try { const v = localStorage.getItem(KEY); if (LANGS.includes(v)) lang = v; } catch (e) {}
  const idx = lang === 'en' ? 0 : lang === 'ja' ? 1 : -1;
  const exact = new Map(), pats = [];
  const HAN = /[가-힣]/;
  const fill = (s, a) => s.replace(/\{(\d+)\}/g, (_, i) => (a[i] === undefined ? '' : a[i]));
  const SRI = window.SRI = {
    lang, loc: lang === 'en' ? 'en-US' : lang === 'ja' ? 'ja-JP' : 'ko-KR',
    add(d) {
      for (const k in d) {
        if (/\{\d+\}/.test(k)) {
          const names = [], src = k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\d+)\}/g, (_, i) => { names.push(Number(i)); return '(.+?)'; });
          pats.push({ re: new RegExp('^' + src + '$'), names, v: d[k] });
        }
        exact.set(k, d[k]);
      }
    },
    // 코드에서 직접 만드는 문구: T('{0} 승', name)
    T(ko, ...a) {
      if (idx < 0) return fill(ko, a);
      const core = ko.trim(), v = exact.get(core);
      if (v && v[idx] !== undefined) return ko.slice(0, ko.indexOf(core)) + fill(v[idx], a) + ko.slice(ko.indexOf(core) + core.length);
      return fill(ko, a);
    },
    // 문구 하나 번역(없으면 null)
    tr(text) {
      if (idx < 0) return null;
      const v = exact.get(text); if (v) return v[idx] === undefined ? null : v[idx];
      for (const p of pats) {
        const m = p.re.exec(text); if (!m) continue;
        const t = p.v[idx]; if (t === undefined) return null;
        return t.replace(/\{(\d+)\}/g, (_, i) => { const g = p.names.indexOf(Number(i)); return g >= 0 ? m[g + 1] : ''; });
      }
      return null;
    },
    set(l) { try { localStorage.setItem(KEY, l); } catch (e) {} location.reload(); },
    // 언어 버튼 (한 / EN / 日)
    switcher() {
      return '<span class="langsw" role="group" aria-label="Language">' + [['ko', '한'], ['en', 'EN'], ['ja', '日']].map(x => '<button type="button" class="lsb' + (x[0] === lang ? ' on' : '') + '" data-lang="' + x[0] + '">' + x[1] + '</button>').join('') + '</span>';
    },
    bindSwitcher(root) { (root || document).querySelectorAll('.lsb').forEach(b => { b.onclick = () => { if (b.dataset.lang !== lang) SRI.set(b.dataset.lang); }; }); },
  };
  document.documentElement.lang = lang;

  // 화면 번역: 글자 노드와 placeholder/title/aria-label 만 바꾼다. 채팅 본문처럼 data-nt 가 붙은 곳은 건드리지 않는다.
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  function node(n) {
    const t = n.data; if (!HAN.test(t)) return;
    const core = t.trim(), r = SRI.tr(core); if (r === null) return;
    n.data = t.replace(core, () => r);
  }
  function attrs(e) {
    for (const a of ATTRS) { const v = e.getAttribute && e.getAttribute(a); if (v && HAN.test(v)) { const r = SRI.tr(v.trim()); if (r !== null) e.setAttribute(a, r); } }
  }
  function walk(root) {
    if (idx < 0 || !root) return;
    if (root.nodeType === 3) { if (!(root.parentElement && root.parentElement.closest('[data-nt],script,style,textarea'))) node(root); return; }
    if (root.nodeType !== 1 || root.closest('[data-nt],script,style')) return;
    attrs(root); root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(e => { if (!e.closest('[data-nt]')) attrs(e); });
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n; const list = [];
    while ((n = w.nextNode())) { const p = n.parentElement; if (p && !p.closest('[data-nt],script,style,textarea')) list.push(n); }
    list.forEach(node);
  }
  SRI.walk = walk;
  function start() {
    if (idx < 0) return;
    document.title = SRI.tr(document.title) || document.title;
    walk(document.body);
    let busy = false;
    new MutationObserver(ms => {
      if (busy) return; busy = true;
      try { for (const m of ms) { if (m.type === 'childList') m.addedNodes.forEach(walk); else if (m.type === 'characterData') walk(m.target); } } finally { busy = false; }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  // 공용 용어: 랜덤 선곡 사이트의 번역을 그대로 가져온 것
  SRI.add({
    '디스코드': ['Discord', 'Discord'], '유튜브': ['YouTube', 'YouTube'], '후원(펀딩)': ['Support (Funding)', '支援(ファンディング)'],
    '오니': ['Oni', '表'], '우라': ['Ura', '裏'], '카테고리': ['Category', 'カテゴリ'],
    '남코오리지널': ['Namco Original', 'ナムコオリジナル'], '게임뮤직': ['Game Music', 'ゲームミュージック'], '보컬로이드': ['Vocaloid', 'ボーカロイド'],
    '버라이어티': ['Variety', 'バラエティ'], '동요': ["Children's Song", 'キッズ'], '애니메이션': ['Anime', 'アニメ'], '클래식': ['Classical', 'クラシック'], '팝': ['Pop', 'ポップス'], '기타': ['Other', 'その他'],
    '하': ['Low', '下'], '중하': ['Mid-Low', '中下'], '중': ['Mid', '中'], '중상': ['Mid-High', '中上'], '상': ['High', '上'], '최상': ['Top', '最上'], '최상+': ['Top+', '最上+'],
    '졸업': ['Graduate', '卒業'], '졸업+': ['Graduate+', '卒業+'], '개인차': ['Varies', '個人差'], '등급없음': ['No rank', '等級なし'],
    '비공식 팬 서비스입니다.': ['Unofficial fan service.', '非公式ファンサービスです。'],
  });
})();
