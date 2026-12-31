// 결과 화면 사진 읽기 (휴대폰 안에서만 실행, 사진은 밖으로 나가지 않음).
// PaddleOCR(PP-OCRv3) 탐지·인식 모델을 onnxruntime-web으로 돌리고, 인식 결과는 숫자만 고른다.
//  - SROcr.check(file, notes, ok, ng, score): 점수·良·可·不可가 사진에서 같은 열로 읽히고 노트 수와 맞으면 true
//  - SROcr.scores(file): 점수 후보 (결과 칩용)
// 모델: js/ocr/det.onnx (2.4MB), js/ocr/rec.onnx (10MB). 처음 한 번 내려받으면 브라우저에 저장된다.
(function () {
  const SCRIPT = (document.currentScript && document.currentScript.src) || '';
  const MODELS = window.SROCR_MODELS || SCRIPT.replace(/[^/]*$/, '') + 'ocr/';
  const ORT_BASE = window.SROCR_ORT || 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/';
  const MAXS = 1280, MAXS2 = 1920;   // 처음엔 1280, 못 읽으면 1920으로 한 번 더
  // 인식 모델 출력 칸 번호 (0=빈칸). 숫자 0~9에 해당하는 칸만 쓴다.
  const DIDX = [0, 26, 93, 25, 94, 632, 631, 933, 29, 27, 1109], DCH = '_0123456789';
  let sess = null;

  function loadScript(src) {
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
  }
  function engine() {
    return sess || (sess = (async () => {
      if (!window.ort) await loadScript(ORT_BASE + 'ort.min.js');
      ort.env.wasm.wasmPaths = ORT_BASE; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = true;   // 읽기 작업을 별도 워커에서 돌려 화면이 멈추지 않게 한다
      const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
      const [det, rec] = await Promise.all([ort.InferenceSession.create(MODELS + 'det.onnx', o), ort.InferenceSession.create(MODELS + 'rec.onnx', o)]);
      return { det, rec };
    })().catch(e => { sess = null; throw e; }));
  }

  // 곡 이름 전용 인식 모델 (가타카나·히라가나·일본 한자를 추가로 학습한 것). 숫자 읽기용 rec.onnx 는 그대로 둔다.
  let sessT = null;
  function titleEngine() {
    return sessT || (sessT = engine().then(async E => ({ det: E.det, rec: await ort.InferenceSession.create(MODELS + 'rec_title.onnx?v=1', { executionProviders: ['wasm'], graphOptimizationLevel: 'all' }) })).catch(e => { sessT = null; throw e; }));
  }
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  async function loadImage(file, MAXS) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, MAXS / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.floor(bmp.width * s)), h = Math.max(1, Math.floor(bmp.height * s));
    const c = cv(w, h), x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close(); return c;
  }

  // 글자 영역 찾기 (DB 후처리: 임계값 → 팽창 → 연결 덩어리 → 바깥 여백)
  async function detect(E, img, cfgs) {
    const h = img.height, w = img.width, H = Math.max(32, Math.round(h / 32) * 32), W = Math.max(32, Math.round(w / 32) * 32);
    const rc = cv(W, H), rx = rc.getContext('2d', { willReadFrequently: true }); rx.imageSmoothingQuality = 'high'; rx.drawImage(img, 0, 0, W, H);
    const d = rx.getImageData(0, 0, W, H).data, f = new Float32Array(3 * H * W), mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225], N = H * W;
    for (let i = 0; i < N; i++) { // BGR 순서
      f[i] = (d[i * 4 + 2] / 255 - mean[0]) / std[0]; f[N + i] = (d[i * 4 + 1] / 255 - mean[1]) / std[1]; f[2 * N + i] = (d[i * 4] / 255 - mean[2]) / std[2];
    }
    const out = await E.det.run({ [E.det.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, H, W]) });
    const p = out[E.det.outputNames[0]].data;
    // 같은 확률 지도에서 설정을 달리해 여러 번 뽑는다: 세로로 붙은 작은 숫자(가·불가)가 한 상자로 합쳐지는 것을 막기 위해 팽창 없는 판도 함께 쓴다.
    const all = [];
    for (const [thr, dil] of (cfgs || [[0.3, 1], [0.3, 0], [0.2, 0]])) {
      const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = p[i] > thr ? 1 : 0;
      let dm = m;
      if (dil) { dm = new Uint8Array(N); // 2x2 팽창
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; dm[i] = m[i] | (x > 0 ? m[i - 1] : 0) | (y > 0 ? m[i - W] : 0) | (x > 0 && y > 0 ? m[i - W - 1] : 0); } }
      const seen = new Uint8Array(N), stack = [], sx = w / W, sy = h / H;
      for (let s = 0; s < N; s++) {
        if (!dm[s] || seen[s]) continue;
        let x0 = W, y0 = H, x1 = 0, y1 = 0, sum = 0, cnt = 0; stack.length = 0; stack.push(s); seen[s] = 1;
        while (stack.length) {
          const i = stack.pop(), x = i % W, y = (i - x) / W; cnt++; sum += p[i];
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx;
            if (dm[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
          }
        }
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (bw < 3 || bh < 3 || sum / cnt < 0.5) continue;
        const u = bw * bh * 1.6 / (2 * (bw + bh));
        const bx = [Math.max(0, x0 - u) * sx, Math.max(0, y0 - u) * sy, Math.min(W, x0 + bw + u) * sx, Math.min(H, y0 + bh + u) * sy];
        if (!all.some(o => iou(o, bx) > 0.8)) all.push(bx);
      }
    }
    return all;
  }
  function iou(a, b) {
    const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); if (w <= 0 || h <= 0) return 0;
    const i = w * h; return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
  }

  // 글자 영역 하나를 숫자로 읽기 (숫자 칸만 비교하는 CTC 디코딩)
  async function recog(E, img, b) {
    const x0 = Math.trunc(b[0]), y0 = Math.trunc(b[1]), x1 = Math.trunc(b[2]), y1 = Math.trunc(b[3]);
    let cw = x1 - x0, ch = y1 - y0; if (cw < 2 || ch < 2) return '';
    let c = cv(cw, ch); c.getContext('2d').drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
    if (ch > cw * 1.5) { const r = cv(ch, cw), x = r.getContext('2d'); x.translate(0, cw); x.rotate(-Math.PI / 2); x.drawImage(c, 0, 0); c = r; const t = cw; cw = ch; ch = t; }
    const nw = Math.min(320, Math.max(8, Math.ceil(48 * cw / ch))), rc = cv(nw, 48), rx = rc.getContext('2d', { willReadFrequently: true });
    rx.imageSmoothingQuality = 'high'; rx.drawImage(c, 0, 0, nw, 48);
    const d = rx.getImageData(0, 0, nw, 48).data, N = nw * 48, f = new Float32Array(3 * N);
    if (mode === 1) {   // 초록 채널만 쓰고 대비를 늘려 (붉은 테두리 글자 vs 분홍 줄무늬 배경) 글자 윤곽을 또렷하게
      const h = new Uint32Array(256); for (let i = 0; i < N; i++) h[d[i * 4 + 1]]++;
      let a = 0, lo = 0, hi = 255; while (lo < 255 && (a += h[lo]) < N * 0.02) lo++; a = 0; while (hi > 0 && (a += h[hi]) < N * 0.3) hi--;
      const sp = Math.max(30, hi - lo);
      for (let i = 0; i < N; i++) { const v = Math.max(0, Math.min(255, (d[i * 4 + 1] - lo) * 255 / sp)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; }
    }
    for (let i = 0; i < N; i++) { f[i] = (d[i * 4 + 2] / 255 - 0.5) / 0.5; f[N + i] = (d[i * 4 + 1] / 255 - 0.5) / 0.5; f[2 * N + i] = (d[i * 4] / 255 - 0.5) / 0.5; }
    const out = await E.rec.run({ [E.rec.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, 48, nw]) });
    const o = out[E.rec.outputNames[0]], T = o.dims[1], V = o.dims[2], data = o.data; let s = '', last = -1;
    for (let t = 0; t < T; t++) {
      let bi = 0, bv = -Infinity; for (let k = 0; k < DIDX.length; k++) { const v = data[t * V + DIDX[k]]; if (v > bv) { bv = v; bi = k; } }
      if (bi !== last && bi !== 0) s += DCH[bi]; last = bi;
    }
    return s;
  }

  const cache = new WeakMap();
  // 사진 속 숫자 글자 영역 목록: [{ t:'971', b:[x0,y0,x1,y1] }]
  function read(file, big) {
    const key = big ? 'b' : 's', m = cache.get(file) || {}; cache.set(file, m);
    if (m[key]) return m[key];
    const pr = (async () => {
      const E = await engine(), img = await loadImage(file, big ? MAXS2 : MAXS), boxes = await detect(E, img), res = [];
      // 세로로 쌓인 숫자(가·불가 등)가 한 상자로 합쳐졌을 수 있어, 키가 유난히 큰 상자는 2~3등분한 상자도 함께 읽는다.
      const cand = [];
      for (const b of boxes) {
        cand.push(b); const w = b[2] - b[0], h = b[3] - b[1], r = h / Math.max(1, w);
        if (r > 1.9 && r < 5) { const k = r < 3.3 ? 2 : 3; for (let i = 0; i < k; i++) cand.push([b[0], b[1] + h * i / k, b[2], b[1] + h * (i + 1) / k]); }
      }
      // 같은 상자를 여백만 달리해 여러 번 읽어(한 번 읽어 틀리는 1·0·6·8 등을 보완) 서로 다른 읽기를 모두 후보로 둔다.
      for (const b of cand) {
        const w = b[2] - b[0], h = b[3] - b[1], seen = new Map();
        for (const f of [0, -0.12, 0.12, -0.22]) {
          if (f && seen.size && [...seen.keys()][0].length > 4) break;   // 점수처럼 긴 숫자는 한 번만 읽는다 (시간 절약)
          const bb = [b[0] - w * f, b[1] - h * f, b[2] + w * f, b[3] + h * f], t = await recog(E, img, bb);
          if (t && t.length <= 7) seen.set(t, (seen.get(t) || 0) + 1);
        }
        for (const [t, v] of seen) res.push({ t, n: +t, b, v });   // v: 몇 번의 읽기에서 같은 값이 나왔는가
      }
      return res;
    })();
    m[key] = pr; pr.catch(() => { delete m[key]; }); return pr;
  }

  // 良·可·不可 세 숫자가 위→아래로 같은 열(오른쪽 끝이 비슷)에 놓여 있는가
  function aligned(res, vals) {
    const cand = vals.map(v => res.filter(r => r.n === v)); if (cand.some(c => !c.length)) return false;
    for (const a of cand[0]) for (const b of cand[1]) for (const c of cand[2]) {
      const hh = [a, b, c].map(r => r.b[3] - r.b[1]), h = (hh[0] + hh[1] + hh[2]) / 3, ys = [a, b, c].map(r => (r.b[1] + r.b[3]) / 2);
      if (!(ys[0] < ys[1] && ys[1] < ys[2])) continue; if (ys[2] - ys[0] > h * 8) continue;
      const xr = [a, b, c].map(r => r.b[2]); if (Math.max(...xr) - Math.min(...xr) > h * 1.2) continue;
      return true;
    }
    return false;
  }

  // 良·可·不可 세 숫자 찾기: 같은 열에 위→아래로 놓이고 합이 노트 수인 조합. 후보가 둘 이상이면(값이 다르면) 틀릴 위험이 있어 포기한다.
  function findTriple(res, notes) {
    const found = new Map(), scs = res.filter(r => r.t.length >= 6 && r.n >= 100000 && r.n <= 1100000);
    // 점수 ≈ 100만 × (량 + 가/2) / 노트 수 (+ 연타 보너스 0~4%) 로 어긋나는 조합은 버린다. 점수가 사진에서 안 읽히면 이 검사는 건너뛴다.
    const scoreOk = (a, b, lo = -0.012, hi = 0.045) => !scs.length || scs.some(s => { const d = (s.n - 1e6 * (a + b / 2) / notes) / 1e6; return d >= lo && d <= hi; });
    for (const a of res) for (const b of res) {
      if (a === b) continue; const cn = notes - a.n - b.n; if (cn < 0) continue;
      for (const c of res) {
        if (c === a || c === b || c.n !== cn) continue;
        const hh = [a, b, c].map(r => r.b[3] - r.b[1]), h = (hh[0] + hh[1] + hh[2]) / 3, ys = [a, b, c].map(r => (r.b[1] + r.b[3]) / 2);
        if (!(ys[0] < ys[1] && ys[1] < ys[2])) continue; if (ys[2] - ys[0] > h * 8) continue;
        const xr = [a, b, c].map(r => r.b[2]); if (Math.max(...xr) - Math.min(...xr) > h * 1.2) continue;
        if (Math.max(...hh) > Math.min(...hh) * 1.8) continue;
        if (!scoreOk(a.n, b.n)) continue;
        found.set(b.n + ':' + c.n, { ok: b.n, ng: c.n, a: a.n });
      }
    }
    if (found.size) return found.size === 1 ? withScore([...found.values()][0], scs, notes) : null;
    return withScore(derive(res, notes, scs, scoreOk), scs, notes);
  }

  // 점수: 구한 세 값과 공식이 맞는 점수 후보 중 값이 하나로 정해질 때만 돌려준다 (여러 번 읽혀 가장 일관된 값 우선).
  function withScore(r, scs, notes) {
    if (!r) return r; const w = new Map();
    for (const s of scs) { const d = (s.n - 1e6 * (r.a + r.ok / 2) / notes) / 1e6; if (d >= -0.012 && d <= 0.045) w.set(s.n, Math.max(w.get(s.n) || 0, s.v || 1)); }
    const arr = [...w.entries()].sort((x, y) => y[1] - x[1]);
    r.score = arr.length === 1 || (arr.length > 1 && arr[0][1] > arr[1][1] && arr[0][1] >= 2) ? arr[0][0] : null;
    delete r.a; return r;
  }

  // 세 숫자 중 두 개만 확실히 읽혔을 때: 나머지 하나는 노트 수에서 빼서 구한다.
  // 읽힌 두 숫자가 같은 열에서 위아래로 놓여 있고, 구한 값이 점수 공식과도 맞고, 해석이 하나뿐일 때만 인정한다.
  function derive(res, notes, scs, scoreOk) {
    if (!scs.length) return null;   // 점수가 안 읽히면 검산할 수 없어 포기
    const found = new Map(), c = res.filter(r => r.n <= notes && (r.v || 0) >= 2);   // 여러 번 읽어도 같게 나온 숫자만 믿는다
    for (const p of c) for (const q of c) {
      if (p === q) continue;
      const hp = p.b[3] - p.b[1], hq = q.b[3] - q.b[1], h = (hp + hq) / 2, d = (q.b[1] + q.b[3]) / 2 - (p.b[1] + p.b[3]) / 2;
      if (!(d > h * 0.6 && d < h * 4.5)) continue;                       // q가 p 바로 아래쪽 줄
      if (Math.abs(p.b[2] - q.b[2]) > h * 1.2 || Math.max(hp, hq) > Math.min(hp, hq) * 1.8) continue;
      const rest = notes - p.n - q.n; if (rest < 0) continue;
      const tries = [[p.n, q.n, rest], [rest, p.n, q.n], [p.n, rest, q.n]];   // (량,가)→불가 / (가,불가)→량 / (량,불가)→가
      tries.forEach((v, i) => {
        if (i === 2 && d < h * 1.9) return;                              // 한 줄 건너뛴 배치는 간격이 충분히 클 때만
        if (i < 2 && d > h * 3.2) return;
        const [a, b, g] = v; if (a < b || a < g) return;                // 량이 가장 크다는 가정
        if (!scoreOk(a, b, -0.005, 0.036)) return;
        found.set(b + ':' + g, { ok: b, ng: g, a, derived: true });
      });
    }
    return found.size === 1 ? [...found.values()][0] : null;
  }


  // ───── 곡 제목 읽기 (선곡 화면 사진 → 맨 윗줄 일본어 원제) ─────
  let KEYS = null;
  function keys() { return KEYS || (KEYS = fetch(MODELS + 'keys_title.txt?v=1').then(r => { if (!r.ok) throw new Error('keys'); return r.text(); }).then(t => t.split('\n')).catch(e => { KEYS = null; throw e; })); }
  // 글자 영역 하나를 모든 글자(한자·가나·영문·숫자)로 읽기
  async function recogText(E, K, img, b, mode) {
    const x0 = Math.max(0, Math.trunc(b[0])), y0 = Math.max(0, Math.trunc(b[1])), x1 = Math.min(img.width, Math.trunc(b[2])), y1 = Math.min(img.height, Math.trunc(b[3]));
    const cw = x1 - x0, ch = y1 - y0; if (cw < 4 || ch < 4) return '';
    const c = cv(cw, ch); c.getContext('2d').drawImage(img, x0, y0, cw, ch, 0, 0, cw, ch);
    const nw = Math.min(1200, Math.max(16, Math.ceil(48 * cw / ch))), rc = cv(nw, 48), rx = rc.getContext('2d', { willReadFrequently: true });
    rx.imageSmoothingQuality = 'high'; rx.drawImage(c, 0, 0, nw, 48);
    const d = rx.getImageData(0, 0, nw, 48).data, N = nw * 48, f = new Float32Array(3 * N);
    for (let i = 0; i < N; i++) { f[i] = (d[i * 4 + 2] / 255 - 0.5) / 0.5; f[N + i] = (d[i * 4 + 1] / 255 - 0.5) / 0.5; f[2 * N + i] = (d[i * 4] / 255 - 0.5) / 0.5; }
    const out = await E.rec.run({ [E.rec.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, 48, nw]) });
    const o = out[E.rec.outputNames[0]], T = o.dims[1], V = o.dims[2], data = o.data; let s = '', last = -1;
    for (let t = 0; t < T; t++) {
      let bi = 0, bv = -Infinity; for (let k = 0; k < V; k++) { const v = data[t * V + k]; if (v > bv) { bv = v; bi = k; } }
      if (bi !== last && bi !== 0) s += bi <= K.length ? K[bi - 1] : ' '; last = bi;
    }
    return s;
  }
  // 노란 테두리 박스(목록 화면) 또는 위쪽 제목칸(난이도 화면)을 찾아 그 안의 글자를 위에서부터 읽는다. 반환: { lines:[글자…], oni:숫자|null }
  async function titleRead(file) {
    const E = await titleEngine(), K = await keys(), img = await loadImage(file, 1920), W = img.width, H = img.height;
    const px = img.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, cov = new Uint32Array(H);
    for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2]; if (r > 130 && g > 150 && b < 115 && g - b > 80 && g > r + 5 && Math.abs(r - g) < 70) n++; } cov[y] = n; }
    // 노란 행들을 연속 구간(틈 ≤14px)으로 묶고, 위·아래 테두리 쌍(간격 8~30% H) 중 합이 가장 큰 것을 선택 (무지개 버튼 연두색 오검출 방지)
    const runs = []; { let rs = -1, rl = -1, rn = 0; for (let y = 0; y <= H; y++) { const on = y < H && cov[y] > W * 0.15; if (on) { if (rs < 0) { rs = y; rn = 0; } rl = y; rn++; } else if (rs >= 0 && (y >= H || y - rl > 14)) { runs.push([rs, rl, rn]); rs = -1; } } }
    let ya = -1, yb = -1, cnt = 0, bestN = 0;
    for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) { const g = runs[j][0] - runs[i][1]; if (g < H * 0.08 || g > H * 0.3) continue; const n = runs[i][2] + runs[j][2]; if (n > bestN) { bestN = n; ya = runs[i][0]; yb = runs[j][1]; cnt = n; } }
    if (ya < 0) for (const r of runs) if (r[2] > bestN) { bestN = r[2]; ya = r[0]; yb = r[1]; cnt = r[2]; }
    let top, bot;   // top: 제목 영역, bot: 난이도(★ 숫자) 영역
    if (cnt > 30 && yb - ya > H * 0.08) {
      const h = yb - ya, cc = new Uint32Array(W);   // 노란 테두리의 좌우 범위(양옆 플레이어 패널 제외)
      for (let y = ya; y <= yb; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2]; if (r > 130 && g > 150 && b < 115 && g - b > 80 && g > r + 5 && Math.abs(r - g) < 70) cc[x]++; }
      let xa = 0, xb = W - 1; while (xa < W && cc[xa] < h * 0.1) xa++; while (xb > xa && cc[xb] < h * 0.1) xb--;
      const bw = xb - xa, ok = bw > W * 0.4, x0 = ok ? xa + bw * 0.13 : 0, x1 = ok ? xb - bw * 0.13 : W;
      top = [x0, ya, x1, ya + h * 0.55]; bot = [x0, ya + h * 0.5, x1, yb];
    }
    else {   // 난이도 선택 화면: 연보라색 제목 패널(가로로 넓은 띠)을 찾아 그 안을 읽는다. 못 찾으면 위쪽 45%
      const lc = new Uint32Array(H);
      for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2], d = b - g; if (b > 150 && r > 140 && g > 130 && d > 12 && d < 70 && b >= r - 5 && b - r < 50) n++; } lc[y] = n; }
      let s0 = -1, e0 = -1, last = -1;
      for (let y = 0; y < H; y++) { if (lc[y] > W * 0.35) { if (s0 < 0) s0 = y; else if (y - last > 45) { if (last - s0 > 50) break; s0 = y; } last = y; } }
      if (s0 >= 0 && last - s0 > 50) { e0 = last; top = [0, Math.max(0, s0 - 6), W, Math.min(H, e0 + 6)]; bot = [0, e0, W, Math.min(H, e0 + H * 0.5)]; }
      else { top = [0, 0, W, H * 0.45]; bot = [0, H * 0.4, W, H * 0.9]; }
    }
    const crop = (r) => { const x = Math.max(0, r[0]), y = Math.max(0, r[1]), w = Math.min(W, r[2]) - x, h = Math.min(H, r[3]) - y, k = r.k || 1, c = cv(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))); const cx = c.getContext('2d'); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, x, y, w, h, 0, 0, c.width, c.height); return c; };
    top.k = 1.6; const tc = crop(top), raw = (await detect(E, tc, [[0.3, 1]])).filter(b => (b[2] - b[0]) > 10 && (b[3] - b[1]) > 7 && !((b[2] - b[0]) < (b[3] - b[1]) * 1.8 && b[0] < tc.width * 0.22)).sort((a, b) => a[1] - b[1]);
    // 같은 줄(세로로 많이 겹치는) 상자는 한 줄로 합쳐서, 위에서부터 최대 3줄
    const rows = []; for (const b of raw) { const r = rows.find(r => Math.min(r[3], b[3]) - Math.max(r[1], b[1]) > 0.5 * Math.min(r[3] - r[1], b[3] - b[1])); if (r) { r[0] = Math.min(r[0], b[0]); r[1] = Math.min(r[1], b[1]); r[2] = Math.max(r[2], b[2]); r[3] = Math.max(r[3], b[3]); } else rows.push(b.slice()); }
    rows.sort((a, b) => a[1] - b[1]); rows.length = Math.min(rows.length, 3);
    window.SROcr && (window.SROcr._last = { top: top.slice(), ya, yb, W, H, raw: raw.map(b => b.slice()), rows: rows.map(b => b.slice()) });
    const lines = []; for (const b of rows) { const hh = b[3] - b[1], pb = [b[0] - hh * 0.25, b[1] - hh * 0.18, b[2] + hh * 0.25, b[3] + hh * 0.12];   // 상자가 글자에 딱 붙어 있어서 여백을 조금 줘야 잘 읽는다
      let t = (await recogText(E, K, tc, pb)).trim(); try { const t2 = (await recogText(E, K, tc, pb, 1)).trim(); if (t2.replace(/\s/g, '').length > t.replace(/\s/g, '').length) t = t2; } catch (_) {}
      if (t.replace(/\s/g, '').length >= 2) lines.push(t); }
    // 오니 ★ 숫자: 난이도 영역에서 숫자 상자를 읽어 가장 오른쪽 1~10 값
    let oni = null;
    try {
      const bc = crop(bot), bb = (await detect(E, bc)).filter(b => (b[3] - b[1]) > 10 && (b[2] - b[0]) < (b[3] - b[1]) * 3.2); let bx = -1;
      for (const b of bb) { const t = await recog(E, bc, b); const n = +t; if (t && n >= 1 && n <= 10 && b[0] > bx) { bx = b[0]; oni = n; } }
    } catch (_) {}
    return { lines, oni };
  }

  window.SROcr = {
    read, _findTriple: findTriple, titleRead,
    // 사진만으로 가·불가를 읽는다. 노트 수와 맞는 한 가지 조합이 있을 때만 값을 돌려주고, 아니면 null.
    auto: function (file, notes) {
      return Promise.race([(async () => {
        try { if (!(notes > 0)) return null; for (const big of [false, true]) { const r = findTriple(await read(file, big), notes); if (r) return r; } return null; } catch (_) { return null; }
      })(), new Promise(r => setTimeout(() => r(null), 25000))]);
    },
    // 읽은 값과 입력값(점수·가·불가)이 모두 맞고 良+可+不可 = 노트 수이면 true. 못 읽거나 애매하면 false(운영진 확인으로 넘어감).
    check: function (file, notes, ok, ng, score) {   // 25초 안에 못 끝나면 사람 확인으로 넘김 (모바일에서 멈추지 않게)
      return Promise.race([window.SROcr._check_inner(file, notes, ok, ng, score), new Promise(r => setTimeout(() => r(false), 25000))]);
    },
    _check_inner: async function (file, notes, ok, ng, score) {
      try {
        const good = notes - ok - ng; if (!(notes > 0) || good < 0 || ok < 0 || ng < 0) return false;
        const sS = score > 0 ? String(score) : '';
        // 점수: 그대로 읽히거나, 첫 자리 한 글자만 빠진 경우까지 인정
        const scOk = res => !(score > 0) || res.some(r => r.n === score || (r.t.length >= 5 && r.t.length === sS.length - 1 && sS.endsWith(r.t)));
        for (const big of [false, true]) {
          const res = await read(file, big);
          if (scOk(res) && aligned(res, [good, ok, ng])) return true;
        }
        return false;
      } catch (_) { return false; }
    },
    scores: async function (file) {
      const res = await read(file), m = new Map();
      res.forEach(r => { if (r.t.length >= 5 && r.n <= 1100000 && r.n % 10 === 0) m.set(r.n, Math.max(m.get(r.n) || 0, r.b[3] - r.b[1])); });
      return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
    }
  };

  // 사진 → 가·불가·점수 자동 입력 + (조건이 맞으면) 5초 뒤 자동 제출. 세 화면(방·랭크·기록 도전)이 함께 쓴다.
  //  cfg: { file, notes, okI, ngI, scI, anchor, canAuto, submit(), valid() }
  //  - 사진에서 직접 읽은 값만 자동 제출 대상이다. 계산으로 구한 값이 섞이면 채우기만 하고 사용자가 확인해 제출한다.
  const _T = s => (window.SRI ? SRI.T(s) : s);
  const ev0 = (el, n) => el && el.dispatchEvent(new Event(n, { bubbles: true }));
  async function assist(cfg) {
    const { file, notes, okI, ngI, scI, anchor } = cfg;
    if (!file || !(notes > 0) || !okI || !ngI || !anchor) return;
    if (anchor._ocrBox) { if (anchor._ocrBox._stop) anchor._ocrBox._stop(); anchor._ocrBox.remove(); }
    const box = document.createElement('div'); anchor._ocrBox = box; box.style.cssText = 'margin:8px 0;padding:8px 10px;border-radius:10px;background:rgba(255,255,255,.06);font-size:13px;line-height:1.5';
    box.textContent = _T('📷 사진에서 값을 읽는 중…'); anchor.insertAdjacentElement('afterend', box);
    const ok2 = () => (cfg.valid ? cfg.valid() : true) && anchor._ocrBox === box;
    let r = null; try { r = await SROcr.auto(file, notes); } catch (_) {}
    if (!ok2()) return;
    if (!r) { box.textContent = _T('가·불가를 읽지 못했어요. 직접 입력해 주세요.'); return; }
    const touched = [okI, ngI, scI].some(i => i && i.value !== '' && !i._ocrFilled);
    if (!touched) {
      okI.value = r.ok; ngI.value = r.ng; okI._ocrFilled = ngI._ocrFilled = true;
      if (scI && r.score != null) { scI.value = r.score; scI._ocrFilled = true; }
      [okI, ngI, scI].forEach(i => i && ev0(i, 'input'));
    }
    const sum = _T('가 {0} · 불가 {1}').replace('{0}', r.ok).replace('{1}', r.ng) + (scI && r.score != null ? ' · ' + _T('점수 {0}').replace('{0}', r.score.toLocaleString()) : '');
    const full = !r.derived && (!scI || r.score != null);
    if (touched || !cfg.canAuto || !full) {
      box.textContent = '📷 ' + _T('사진에서 읽어 채웠어요') + ' (' + sum + '). ' + (r.derived ? _T('일부는 계산으로 구한 값이에요. 사진과 맞는지 확인하고 제출해 주세요.') : _T('사진과 맞는지 확인해 주세요.')); box.style.color = '#8ae65c'; return;
    }
    let n = 5, tm = null; const cancel = msg => { clearInterval(tm); box._stop = null; [okI, ngI, scI].forEach(i => i && i.removeEventListener('input', onEdit)); box.innerHTML = ''; box.textContent = msg; };
    const onEdit = e => { if (e.isTrusted) cancel(_T('직접 수정해서 자동 제출을 멈췄어요. 확인 후 제출 버튼을 눌러 주세요.')); };
    [okI, ngI, scI].forEach(i => i && i.addEventListener('input', onEdit)); box._stop = () => { clearInterval(tm); [okI, ngI, scI].forEach(i => i && i.removeEventListener('input', onEdit)); };
    const line = document.createElement('div'), btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'ghost'; btn.style.cssText = 'margin-top:6px;min-height:34px;padding:4px 14px'; btn.textContent = _T('취소 · 직접 확인');
    box.innerHTML = ''; box.appendChild(line); box.appendChild(btn); box.style.color = '#8ae65c';
    const draw = () => { line.textContent = '📷 ' + sum + ' — ' + _T('{0}초 뒤 자동으로 제출해요').replace('{0}', n); }; draw();
    btn.onclick = () => cancel(_T('자동 제출을 취소했어요. 값을 확인하고 제출 버튼을 눌러 주세요.'));
    tm = setInterval(async () => {
      if (!ok2()) { clearInterval(tm); return; }
      if (--n > 0) { draw(); return; }
      clearInterval(tm); box._stop = null; [okI, ngI, scI].forEach(i => i && i.removeEventListener('input', onEdit));
      box.textContent = _T('제출하는 중…'); try { await cfg.submit(); } catch (_) {}
    }, 1000);
  }
  window.SROcr.assist = assist;

  // 방 결과 제출
  document.addEventListener('change', ev => {
    const inp = ev.target; if (!inp || inp.type !== 'file' || !/^ph-\d+$/.test(inp.id || '') || !inp.files[0]) return;
    const ord = inp.id.slice(3), okI = document.getElementById('ok-' + ord), ngI = document.getElementById('ng-' + ord); if (!okI || !ngI) return;
    const row = (window._sl || []).find(x => String(x.ord) === ord), gr = row && window.SRG ? SRG.get(row.song_no, row.difficulty) : null; if (!gr || !gr.notes) return;
    const file = inp.files[0];
    assist({ file, notes: gr.notes, okI, ngI, scI: document.getElementById('sc-' + ord), anchor: (ngI.closest('.grid2') || ngI), canAuto: true,
      valid: () => inp.files[0] === file, submit: () => { const b = document.querySelector('[data-sub="' + ord + '"]'); if (b && !b.disabled) b.click(); } });
  });

  // 점수 칩: 사진을 고르면 읽은 점수 후보를 보여 주고, 눌러야 입력된다. 실패해도 제출에는 영향 없음.
  document.addEventListener('change', async ev => {
    const inp = ev.target; if (!inp || inp.type !== 'file' || !/^ph(-|$)/.test(inp.id || '')) return;
    const sc = document.getElementById(inp.id.replace(/^ph/, 'sc')); if (!sc || !inp.files[0]) return;
    let box = document.getElementById('ocr-' + inp.id); if (box) box.remove();
    box = document.createElement('div'); box.id = 'ocr-' + inp.id; box.className = 'ocrhint'; box.style.cssText = 'margin:6px 0;font-size:13px;color:var(--dim)';
    const t = s => (window.SRI ? SRI.T(s) : s);
    box.textContent = t('📷 사진에서 점수를 읽는 중…'); sc.insertAdjacentElement('afterend', box);
    const file = inp.files[0];
    try {
      const c = await SROcr.scores(file); if (inp.files[0] !== file) return;
      if (!c.length) { box.textContent = t('점수를 읽지 못했어요. 직접 입력해 주세요.'); return; }
      box.innerHTML = ''; const lb = document.createElement('span'); lb.textContent = t('사진에서 읽은 점수 (눌러서 입력):') + ' '; box.appendChild(lb);
      c.forEach(n => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.style.cssText = 'min-height:34px;font-size:14px;padding:4px 10px;margin:2px 4px 2px 0;border-radius:999px'; b.textContent = n.toLocaleString(); b.onclick = () => { sc.value = n; sc.dispatchEvent(new Event('input', { bubbles: true })); }; box.appendChild(b); });
      const n = document.createElement('div'); n.textContent = t('틀릴 수 있어요. 사진과 꼭 비교해 보세요.'); box.appendChild(n);
    } catch (e) { box.remove(); }
  });
})();
