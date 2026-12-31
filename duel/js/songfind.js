// 사진으로 곡 찾기: 선곡 화면(노란 박스 / 제목칸) 사진 → 맨 윗줄 일본어 원제를 읽어 곡 DB와 비교 → 후보 3개.
// 사진은 폰 안에서만 처리되고 밖으로 나가지 않는다.  사용: SRFind.open({ songs: [...], onPick(song) })
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s\u0000-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u2000-\u206f\u3000-\u303f★☆]+/g, '');
  // 번체·간체·일본 신자체 차이(예: 德/徳, 錄/录/録)를 하나로 맞춰 한자끼리 비교
  const VAR = { '德': '徳', '錄': '録', '录': '録', '统': '統', '學': '学', '圖': '図', '國': '国', '園': '園', '园': '園', '圜': '園', '圈': '園', '飛': '飛', '鳥': '鳥', '島': '鳥', '岛': '鳥', '為': '為', '为': '為', '傑': '傑', '梅': '梅', '龍': '竜', '龙': '竜', '戰': '戦', '战': '戦', '體': '体', '体': '体', '樂': '楽', '乐': '楽', '歲': '歳', '岁': '歳', '關': '関', '关': '関', '閉': '閉', '门': '門', '開': '開', '開': '開', '帶': '帯', '带': '帯', '會': '会', '会': '会', '傳': '伝', '传': '伝', '黑': '黒', '黒': '黒', '澤': '沢', '泽': '沢', '亂': '乱', '乱': '乱', '當': '当', '当': '当', '來': '来', '来': '来', '燈': '灯', '灯': '灯', '覺': '覚', '觉': '覚', '擊': '撃', '击': '撃', '聲': '声', '声': '声', '號': '号', '号': '号', '嶽': '岳', '鬱': '鬱', '郁': '鬱', '憂': '憂', '忧': '憂', '傷': '傷', '伤': '傷', '悲': '悲', '哀': '哀', '壞': '壊', '坏': '壊', '實': '実', '实': '実', '寫': '写', '写': '写', '氣': '気', '气': '気', '點': '点', '点': '点', '總': '総', '总': '総', '藝': '芸', '艺': '芸', '處': '処', '处': '処', '變': '変', '变': '変', '舊': '旧', '旧': '旧', '證': '証', '证': '証', '轉': '転', '转': '転', '遊': '遊', '游': '遊', '遲': '遅', '迟': '遅', '長': '長', '长': '長', '難': '難', '难': '難', '願': '願', '愿': '願', '鐵': '鉄', '铁': '鉄', '鋼': '鋼', '钢': '鋼' };
  const kan = s => (String(s || '').match(/[\u4e00-\u9fff]/g) || []).map(c => VAR[c] || c).join('');
  // Ratcliff/Obershelp 유사도 (파이썬 difflib.SequenceMatcher.ratio 와 같은 방식)
  function matches(a, b) {
    if (!a.length || !b.length) return 0;
    let best = 0, ia = 0, ib = 0;
    const prev = new Array(b.length + 1).fill(0);
    let row = new Array(b.length + 1).fill(0);
    for (let i = 1; i <= a.length; i++) {
      const cur = new Array(b.length + 1).fill(0);
      for (let j = 1; j <= b.length; j++) if (a[i - 1] === b[j - 1]) { cur[j] = row[j - 1] + 1; if (cur[j] > best) { best = cur[j]; ia = i; ib = j; } }
      row = cur;
    }
    if (!best) return 0;
    return best + matches(a.slice(0, ia - best), b.slice(0, ib - best)) + matches(a.slice(ia), b.slice(ib));
  }
  const ratio = (a, b) => (a && b) ? 2 * matches(a, b) / (a.length + b.length) : 0;
  function score(text, s, oni) {
    let best = 0; const t = norm(text);
    for (const f of [s.title, s.title_en]) if (f) best = Math.max(best, ratio(t, norm(f)));
    const k1 = kan(text), k2 = kan(s.title);
    if (k1.length >= 2 && k2.length >= 2) best = Math.max(best, 0.9 * ratio(k1, k2));
    // 읽은 줄에 DB 제목의 한자가 순서대로 대부분 들어 있으면(읽기에서 글자가 덧붙은 경우) 보조 점수
    if (k2.length >= 4 && k1.length >= 3) { const c = matches(k1, k2) / k2.length; if (c >= 0.75) best = Math.max(best, 0.7 * c); }
    if (oni && s.oni && s.oni === oni) best += 0.06;
    return best;
  }
  // 읽은 줄(위에서부터)로 후보를 만든다. 맨 윗줄 우선, 그 줄에서 후보가 약하면 다음 줄도 함께 본다.
  function rank(songs, lines, oni) {
    const res = [];
    for (const s of songs) {
      let sc = lines.length ? score(lines[0], s, oni) : 0;
      if (sc < 0.45) for (let i = 1; i < lines.length; i++) sc = Math.max(sc, score(lines[i], s, oni) * 0.95);
      res.push({ s, sc });
    }
    res.sort((a, b) => b.sc - a.sc);
    return res.slice(0, 3).filter(r => r.sc >= 0.28);
  }

  function open(opt) {
    const songs = opt.songs || [];
    const m = document.createElement('div'); m.className = 'modal-bg sfmodal'; m.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;padding:14px';
    m.innerHTML = '<div class="rbox" style="max-width:420px;width:100%;max-height:88dvh;overflow:auto"><b>사진으로 곡 찾기</b><p class="mute" style="margin:6px 0 10px;font-size:13px">선곡 화면에서 곡을 고른 채로, 노란 테두리의 곡 이름이 잘 보이게 찍어 주세요. 사진은 폰 안에서만 처리돼요.</p><div style="display:flex;gap:8px"><label class="filebtn" style="flex:1;margin:0;text-align:center"><span>📷 카메라로 찍기</span><input type="file" accept="image/*" capture="environment" class="sff sfcam"></label><label class="filebtn" style="flex:1;margin:0;text-align:center"><span>🖼️ 갤러리</span><input type="file" accept="image/*" class="sff"></label></div><div class="sfr" style="margin-top:12px"></div><button class="ghost sfx" style="margin-top:10px;width:100%">닫기</button></div>';
    document.body.appendChild(m);
    const R = m.querySelector('.sfr'), close = () => m.remove();
    m.querySelector('.sfx').onclick = close; m.addEventListener('click', e => { if (e.target === m) close(); });
    const onFile = async e => {
      const f = e.target.files[0]; if (!f) return;
      R.innerHTML = '<div class="mute">곡 이름을 읽는 중… (처음 한 번은 읽기 모델을 내려받느라 조금 걸려요)</div>';
      try {
        if (!window.SROcr || !SROcr.titleRead) throw new Error('읽기 기능을 불러오지 못했어요');
        const r = await Promise.race([SROcr.titleRead(f), new Promise((_, j) => setTimeout(() => j(new Error('시간이 너무 오래 걸려요. 다시 시도해 주세요.')), 60000))]);
        const cands = rank(songs, r.lines, r.oni);
        const seen = r.lines.length ? '<div class="mute" style="font-size:12px;margin-bottom:6px">읽은 글자: ' + esc(r.lines[0]) + '</div>' : '';
        const weak = cands.length && cands[0].sc < 0.45;
        if (!cands.length) { R.innerHTML = seen + '<div>곡을 찾지 못했어요. 노란 테두리 안의 제목이 크게 보이게 다시 찍거나, 이름으로 검색해 주세요.</div>'; return; }
        R.innerHTML = seen + (weak ? '<div class="mute" style="margin-bottom:6px">확실한 후보가 없어요. 신곡이라 목록에 없을 수도 있어요. 비슷한 곡:</div>' : '<div style="margin-bottom:6px">이 곡이 맞나요?</div>') + cands.map((c, i) => '<button class="ghost sfc" data-i="' + i + '" style="display:block;width:100%;text-align:left;margin-top:6px;padding:10px 12px"><b>' + esc(c.s.title) + '</b>' + (c.s.title_ko ? '<br><span class="mute" style="font-size:13px">' + esc(c.s.title_ko) + '</span>' : '') + '<span class="mute" style="font-size:12px"> · 오니 ★' + esc(c.s.oni == null ? '?' : c.s.oni) + (i === 0 && c.sc >= 0.6 ? ' · 유력' : '') + '</span></button>').join('');
        R.querySelectorAll('.sfc').forEach(b => b.onclick = () => { const c = cands[+b.dataset.i]; close(); if (opt.onPick) opt.onPick(c.s); });
      } catch (err) { R.innerHTML = '<div style="color:#ff8a8a">' + esc(err.message || err) + '</div>'; }
      e.target.value = '';
    };
    m.querySelectorAll('.sff').forEach(i => { i.onchange = onFile; });
  }
  window.SRFind = { open, rank };
})();
