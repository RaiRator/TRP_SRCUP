/* SRCUP 랜덤선곡 — 목표 도전 기록 (타이머 + 결과 사진 + 가/불가 → 경험치)
 * index.html 의 목표 뽑기와 연결된다. 서버 계산은 duel/supabase/patch65.sql.
 * 로그인 세션은 사설방(duel/)과 같은 Supabase 프로젝트·같은 주소라서 그대로 공유된다. */
(function () {
  'use strict';

  var C = window.DUEL_CONFIG || {};
  var sb = null;
  try { if (window.supabase && C.SUPABASE_URL) sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_PUBLISHABLE_KEY); } catch (e) { sb = null; }

  var LS_MODE = 'taikoRandom:goalMode', LS_TIMER = 'taikoRandom:drillTimer';
  var GRACE_MS = 4 * 60 * 1000;       // 제한 시간이 끝난 뒤 사진을 올릴 수 있는 여유
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ── 문구 ───────────────────────────────────────────── */
  var D = {
    ko: {
      mode: '기록 도전', mode_sub: '곡을 뽑으면 목표가 나오고 타이머가 시작돼요. 플레이하고 결과를 제출하면 내 프로필에서 체급을 확인할 수 있어요',
      timer: '제한 시간', m6: '6분', m12: '12분 (기본)',
      login: '로그인해야 기록이 스탯에 반영돼요', login_link: 'SR컵 사설방에서 로그인', logged: '로그인됨 · 기록 가능', mine: '내 기록',
      need_unit: '기록 도전을 하려면 위에서 "내 단위"를 먼저 골라주세요.',
      running: '도전 중', time_over: '시간 종료! 지금 결과를 제출하세요', late: '제출 가능 시간이 지났어요. 이번 도전은 기록되지 않아요.',
      left: '제출 마감까지', song: '곡', goal: '목표', goal_clear: '완주(클리어)', goal_normal: function (m, b) { return '가 ' + m + '개 이내 · 불가 ' + b + '개 이내'; },
      cnt_score: '내 결과: 점수', err_score: '점수를 0~1,100,000 사이 숫자로 적어주세요', cnt_miss: '가', cnt_bad: '불가', cleared: '완주했어요', photo_take: '결과 화면 사진 찍기', photo_ok: '사진 선택됨 (다시 찍으려면 누르세요)',
      submit: '기록 제출', giveup: '포기하고 닫기', close: '닫기',
      norec: '이번 도전은 기록되지 않아요', not_approved: '승인된 SR컵 멤버만 기록할 수 있어요',
      err_photo: '결과 화면 사진을 올려주세요', err_stale: '도전을 시작하기 전에 찍은 사진 같아요. 방금 플레이한 결과 화면을 올려주세요.',
      err_num: '가·불가 개수를 숫자로 적어주세요', err_up: '사진 업로드에 실패했어요. 다시 시도해주세요', err_early: '시작한 지 1분도 안 됐어요. 곡을 치고 나서 제출해 주세요.', err_dup: '이미 낸 적 있는 사진이에요. 방금 플레이한 결과 화면을 새로 촬영해 주세요.', err_many: '도전을 너무 많이 시작했어요. 잠시 뒤 다시 해 주세요.', err_sub: '제출에 실패했어요',
      err_time: '제출 가능 시간이 지났어요', err_done: '이미 제출했어요',
      sending: '올리는 중…', res_miss: function (a, b, ok) { return '가 ' + a + ' / ' + b + '개 이내 · ' + (ok ? '성공' : '실패'); }, res_bad: function (a, b, ok) { return '불가 ' + a + ' / ' + b + '개 이내 · ' + (ok ? '성공' : '실패'); }, lose: '목표 미달', lose_sub: '다음엔 달성해 봐요!', gg: '고생하셨어요!', gg_sub: '수고했어요. 판정이 끝나면 알려 드려요.', win: '목표 달성!', win_sub: '기록 반영은 확인이 끝나면 따로 알려 드려요', fail: '목표에 못 미쳐서 이번엔 기록으로 인정되지 않아요', fail_sub: '다시 도전해 보세요!', opt: '(선택) 적으면 정확도가 정확히 반영돼요 · 비우면 80%로 계산', br_fc: '풀콤보', br_pf: '전량', sent: '기록을 제출했어요', pend: '운영진이 사진을 확인하면 내 기록에 반영돼요.', ocr_run: '사진에서 가/불가를 자동으로 확인하는 중… (처음에는 조금 걸려요)', ocr_pass: '사진과 입력값이 일치해요. 기록에 반영됐어요!', prev: function (n) { return '지금까지 확인된 이 곡 최고 기록: ' + n + ' (더 높은 기록만 반영돼요)'; }, pend_t: '확인 대기 중',
      ask_abandon: '진행 중인 도전이 있어요. 포기하고 새 곡을 뽑을까요?',
      mine_title: '내 도전 기록', mine_total: function (n) { return '확인된 기록 ' + n + '곡'; }, mine_empty: '아직 기록이 없어요.',
      oni: '오니', ura: '우라', tries: function (n) { return n + '회'; }
    },
    en: {
      mode: 'Record challenge', mode_sub: 'Draw a song, get a goal and a timer. Play, submit your result, and check your rank on your profile',
      timer: 'Time limit', m6: '6 min', m12: '12 min (default)',
      login: 'Log in to record your results', login_link: 'Log in at the SR Cup room', logged: 'Logged in · recording on', mine: 'My records',
      need_unit: 'Choose "My rank" above first to use goal mode.',
      running: 'In progress', time_over: 'Time is up! Submit your result now', late: 'The submission window has passed. This run will not be recorded.',
      left: 'Submission closes in', song: 'Song', goal: 'Goal', goal_clear: 'Clear the song', goal_normal: function (m, b) { return 'Within ' + m + ' Good · ' + b + ' Bad'; },
      cnt_score: 'My result: Score', err_score: 'Enter a score between 0 and 1,100,000', cnt_miss: 'Good', cnt_bad: 'Bad', cleared: 'I cleared it', photo_take: 'Take a photo of the result screen', photo_ok: 'Photo selected (tap to retake)',
      submit: 'Submit', giveup: 'Give up and close', close: 'Close',
      norec: 'This run will not be recorded', not_approved: 'Only approved SR Cup members can record',
      err_photo: 'Please add a photo of the result screen', err_stale: 'That photo looks older than this run. Upload the result you just played.',
      err_num: 'Enter the counts as numbers', err_up: 'Photo upload failed. Please try again', err_early: 'Less than a minute has passed. Submit after playing the song.', err_dup: 'You already used this photo. Take a new one of the result screen you just played.', err_many: 'Too many attempts started. Try again later.', err_sub: 'Submission failed',
      err_time: 'The submission window has passed', err_done: 'Already submitted',
      sending: 'Uploading…', res_miss: function (a, b, ok) { return 'Good ' + a + ' / max ' + b + ' · ' + (ok ? 'Pass' : 'Fail'); }, res_bad: function (a, b, ok) { return 'Bad ' + a + ' / max ' + b + ' · ' + (ok ? 'Pass' : 'Fail'); }, lose: 'Goal missed', lose_sub: 'Next time!', gg: 'Good job!', gg_sub: 'Well played. We will tell you once it is checked.', win: 'Goal achieved!', win_sub: 'Your record is added once it has been verified', fail: 'You missed the goal, so this run does not count', fail_sub: 'Try again!', opt: '(optional) fill in for exact accuracy · blank counts as 80%', br_fc: 'Full combo', br_pf: 'All perfect', sent: 'Result submitted', pend: 'It counts once the staff verify your photo.', ocr_run: 'Checking the numbers in your photo… (may take a moment)', ocr_pass: 'Photo matches your numbers. Recorded!', prev: function (n) { return 'Verified best for this song so far: ' + n + ' (only higher results count)'; }, pend_t: 'Awaiting review',
      ask_abandon: 'A run is in progress. Give up and draw a new song?',
      mine_title: 'My records', mine_total: function (n) { return 'Verified records: ' + n + ' songs'; }, mine_empty: 'No records yet.',
      oni: 'Oni', ura: 'Ura', tries: function (n) { return n + ' run(s)'; }
    },
    ja: {
      mode: '記録チャレンジ', mode_sub: '曲を引くと目標が出てタイマーが始まります。プレイして結果を提出すると、マイプロフィールで階級を確認できます',
      timer: '制限時間', m6: '6分', m12: '12分 (基本)',
      login: 'ログインすると結果が記録されます', login_link: 'SR杯ルームでログイン', logged: 'ログイン中 · 記録できます', mine: 'マイ記録',
      need_unit: '目標モードを使うには、先に「自分の段位」を選んでください。',
      running: '挑戦中', time_over: '時間終了！結果を提出してください', late: '提出可能時間が過ぎました。今回は記録されません。',
      left: '提出締切まで', song: '曲', goal: '目標', goal_clear: 'クリア', goal_normal: function (m, b) { return '可 ' + m + ' 個以内 · 不可 ' + b + ' 個以内'; },
      cnt_score: '自分の結果: スコア', err_score: 'スコアを0〜1,100,000で入力してください', cnt_miss: '可', cnt_bad: '不可', cleared: 'クリアした', photo_take: '結果画面の写真を撮る', photo_ok: '写真を選択済み（撮り直すにはタップ）',
      submit: '提出', giveup: '諦めて閉じる', close: '閉じる',
      norec: '今回は記録されません', not_approved: '承認済みのSR杯メンバーのみ記録できます',
      err_photo: '結果画面の写真を追加してください', err_stale: '挑戦開始前に撮った写真のようです。今プレイした結果を上げてください。',
      err_num: '数字で入力してください', err_up: '写真のアップロードに失敗しました', err_early: '開始から1分未満です。プレイしてから提出してください。', err_dup: 'すでに使った写真です。今プレイした結果画面を撮り直してください。', err_many: '開始回数が多すぎます。しばらくしてからお試しください。', err_sub: '提出に失敗しました',
      err_time: '提出可能時間が過ぎました', err_done: '提出済みです',
      sending: 'アップロード中…', res_miss: function (a, b, ok) { return '可 ' + a + ' / ' + b + '以内 · ' + (ok ? '成功' : '失敗'); }, res_bad: function (a, b, ok) { return '不可 ' + a + ' / ' + b + '以内 · ' + (ok ? '成功' : '失敗'); }, lose: '目標未達', lose_sub: '次は達成しよう！', gg: 'お疲れさま！', gg_sub: 'お疲れさまでした。判定が終わったらお知らせします。', win: '目標達成！', win_sub: '記録への反映は確認後になります', fail: '目標に届かなかったので今回は記録として認められません', fail_sub: '再挑戦しよう！', opt: '(任意) 入力すると正確な精度で反映 · 空欄は80%で計算', br_fc: 'フルコンボ', br_pf: '全良', sent: '結果を提出しました', pend: '運営が写真を確認すると記録に反映されます。', ocr_run: '写真の数字を自動確認中…（初回は少し時間がかかります）', ocr_pass: '写真と入力値が一致しました。記録に反映されました！', prev: function (n) { return 'この曲の確認済み最高記録: ' + n + '（高い記録のみ反映）'; }, pend_t: '確認待ち',
      ask_abandon: '挑戦中です。諦めて新しい曲を引きますか？',
      mine_title: 'マイ記録', mine_total: function (n) { return '確認済みの記録 ' + n + '曲'; }, mine_empty: 'まだ記録がありません。',
      oni: '鬼', ura: '裏', tries: function (n) { return n + '回'; }
    }
  };
  function lang() { try { if (window.SR && SR.lang) return SR.lang(); } catch (e) {} return lsGet('taikoRandom:lang') || 'ko'; }
  function T(k) { var d = D[lang()] || D.ko; var v = d[k] !== undefined ? d[k] : D.ko[k]; if (typeof v === 'function') return v.apply(null, [].slice.call(arguments, 1)); return v === undefined ? k : v; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function mmss(ms) { ms = Math.max(0, Math.ceil(ms / 1000)); var m = Math.floor(ms / 60), s = ms % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }

  /* ── 스타일 ─────────────────────────────────────────── */
  var st = document.createElement('style');
  st.textContent = [
    '.dr-bar{display:flex;flex-direction:column;gap:8px;background:var(--panel-alt);border:1px solid var(--border);border-radius:10px;padding:10px 12px}',
    '.dr-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    '.dr-sw{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:700;cursor:pointer}',
    '.dr-sw input{width:18px;height:18px;accent-color:var(--gold)}',
    '.dr-sub{font-size:11px;color:var(--text-dim)}',
    '.dr-chip{padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--border);background:var(--panel);color:var(--text-dim);cursor:pointer;font-family:inherit}',
    '.dr-chip.on{background:var(--gold);border-color:var(--gold);color:#1a1408}',
    '.dr-auth{font-size:12px;color:var(--text-dim);margin-left:auto}',
    '.dr-auth a{color:var(--blue)}',
    '.dr-auth.ok{color:var(--picked)}',
    '.dr-panel{border:1px solid var(--gold);border-radius:12px;background:var(--panel);padding:14px;display:flex;flex-direction:column;gap:10px}',
    '.dr-panel[hidden]{display:none}',
    '.dr-top{display:flex;justify-content:space-between;gap:10px;align-items:flex-start}',
    '.dr-song{font-size:14px;font-weight:700;line-height:1.35;word-break:break-word}',
    '.dr-goal{font-size:12px;color:var(--text-dim);margin-top:2px}',
    '.dr-clock{font-size:34px;font-weight:800;font-variant-numeric:tabular-nums;color:var(--gold);line-height:1}',
    '.dr-clock.over{color:var(--red)}',
    '.dr-bar2{height:6px;border-radius:4px;background:var(--border);overflow:hidden}',
    '.dr-bar2>i{display:block;height:100%;background:var(--gold);width:100%;transition:width .25s linear}',
    '.dr-msg{font-size:12px;color:var(--text-dim)}',
    '.dr-msg.err{color:var(--red)}',
    '.dr-msg.warn{color:var(--gold)}',
    '.dr-form{display:flex;flex-direction:column;gap:8px}',
    '.dr-inrow{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px}',
    '.dr-inrow input[type=number]{width:84px;background:var(--panel-alt);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px;font-size:14px;font-family:inherit}',
    '.dr-photo{display:flex;flex-direction:column;gap:8px;font-size:13px}',
    '.dr-photo img{max-height:140px;max-width:100%;object-fit:contain;border-radius:8px;border:1px solid var(--border);align-self:center}',
    '.dr-file{display:flex;align-items:center;justify-content:center;gap:8px;min-height:56px;border:2px dashed var(--blue);border-radius:12px;color:var(--blue);font-weight:700;cursor:pointer;text-align:center;padding:10px;transition:background .2s,transform .12s}',
    '.dr-file:active{transform:scale(.98)}',
    '.dr-file.has{border-style:solid;background:#12293d;color:#cfe8fb}',
    '.dr-file input{display:none}',
    '.dr-btns{display:flex;gap:8px;flex-wrap:wrap}',
    '.dr-btn{padding:9px 16px;border-radius:8px;border:1px solid var(--border);background:var(--panel-alt);color:var(--text);font-weight:700;font-size:13px;cursor:pointer;font-family:inherit}',
    '.dr-btn.pri{background:var(--blue);border-color:var(--blue);color:#fff}',
    '.dr-btn:disabled{opacity:.5;cursor:default}',
    '.dr-res{text-align:center;padding:6px 0}',
    '.dr-xp{font-size:30px;font-weight:800;color:var(--gold)}',
    '.dr-modal{position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px}',
    '.dr-modal[hidden]{display:none}',
    '.dr-box{background:var(--panel);border:1px solid var(--border);border-radius:12px;max-width:560px;width:100%;max-height:82vh;overflow:auto;padding:16px}',
    '.dr-box h3{margin:0 0 6px;font-size:16px}',
    '.dr-li{display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--border);font-size:13px}',
    '.dr-li b{color:var(--gold);white-space:nowrap}',
    '.dr-li small{color:var(--text-dim)}'
  ].join('\n');
  document.head.appendChild(st);

  /* ── DOM ────────────────────────────────────────────── */
  var barEl = document.getElementById('drillBar'), panelEl = document.getElementById('drillPanel');
  if (!barEl || !panelEl) return;
  barEl.className = 'dr-bar';
  barEl.innerHTML =
    '<div class="dr-row dr-modeRow"><label class="dr-sw"><input type="checkbox" id="drMode"><span id="drModeT"></span></label></div>' +
    '<div class="dr-sub" id="drSub"></div>' +
    '<div class="dr-auth" id="drAuth"></div>' +
    '<div class="dr-row dr-timerrow" id="drTimerRow"><span class="dr-lab" id="drTimerL"></span><div class="dr-seg"><button type="button" class="dr-chip" data-m="6" id="drM6"></button>' +
    '<button type="button" class="dr-chip" data-m="12" id="drM12"></button></div></div>' +
    '<button type="button" class="dr-chip dr-mine" id="drMine"></button>';
  panelEl.className = 'dr-panel'; panelEl.hidden = true;
  var modal = document.createElement('div'); modal.className = 'dr-modal'; modal.hidden = true;
  modal.innerHTML = '<div class="dr-box"><h3 id="drMT"></h3><div class="dr-sub" id="drMS"></div><div id="drML"></div><div class="dr-btns" style="margin-top:12px"><button type="button" class="dr-btn" id="drMC"></button></div></div>';
  document.body.appendChild(modal);

  var $ = function (id) { return document.getElementById(id); };
  var modeEl = $('drMode'), authEl = $('drAuth');
  var timerMin = lsGet(LS_TIMER) === '6' ? 6 : 12;
  var user = null, cur = null, tickId = null;
  window.SR_ACTIVITY_FN = function () { return cur && !cur.done ? { kind: 'drill', song: cur.songNo, diff: cur.diff } : null; }; // 친구 창에 '기록 도전 중'으로 보임

  function paintBar() {
    $('drModeT').textContent = T('mode');
    $('drSub').textContent = T('mode_sub');
    $('drTimerL').textContent = T('timer');
    $('drM6').textContent = T('m6'); $('drM12').textContent = T('m12');
    $('drM6').classList.toggle('on', timerMin === 6); $('drM12').classList.toggle('on', timerMin === 12);
    $('drMine').textContent = T('mine'); $('drMine').style.display = user ? '' : 'none';
    authEl.className = 'dr-auth' + (user ? ' ok' : '');
    authEl.innerHTML = user ? esc(T('logged')) : esc(T('login')) + ' · <a href="duel/">' + esc(T('login_link')) + '</a>';
    if (!sb) authEl.textContent = '';
  }
  modeEl.checked = lsGet(LS_MODE) !== '0';   // 기본 켜짐: 기록 도전이 메인
  modeEl.addEventListener('change', function () { lsSet(LS_MODE, modeEl.checked ? '1' : '0'); });
  $('drM6').onclick = function () { timerMin = 6; lsSet(LS_TIMER, '6'); paintBar(); };
  $('drM12').onclick = function () { timerMin = 12; lsSet(LS_TIMER, '12'); paintBar(); };

  /* ── 도전 상태 ──────────────────────────────────────── */
  function elapsed() { return cur ? Date.now() - cur.t0 : 0; }
  function phase() {
    if (!cur) return null;
    if (cur.done) return 'done';
    var e = elapsed(), lim = cur.timer * 60000;
    if (e < lim) return 'running';
    if (e < lim + GRACE_MS) return 'over';
    return 'late';
  }
  function isRunning() { var p = phase(); return p === 'running' || p === 'over'; }

  function goalLine(g) { return g.kind === 'clear' ? T('goal_clear') : T('goal_normal', g.miss, g.bad); }
  // 결과 수치 두 줄 (예: 가 8 / 6개 이내 · 실패). 완주형 목표는 없음.
  function resLines(g) {
    if (g.kind === 'clear' || g.sMiss == null) return '';
    var m = g.sMiss <= g.miss, b = g.sBad <= g.bad;
    return '<div class="dr-msg" style="font-weight:800;color:' + (m ? '#4ade80' : '#ff6b81') + '">' + esc(T('res_miss', g.sMiss, g.miss, m)) + '</div>' +
           '<div class="dr-msg" style="font-weight:800;color:' + (b ? '#4ade80' : '#ff6b81') + '">' + esc(T('res_bad', g.sBad, g.bad, b)) + '</div>';
  }
  function titleOf(g) {
    if (g.title) return g.title;
    try { if (window.SR && SR.songTitle) { var s = SR.songTitle(g.songNo); if (s) return s; } } catch (e) {}
    return '#' + g.songNo;
  }

  // 입력 중이거나 사진을 골랐으면(= 지우면 안 되는 상태) true
  function formDirty() {
    var f = $('drFile'); if (f && f.files && f.files[0]) return true;
    var ids = ['drScore', 'drMiss', 'drBad'];
    for (var i = 0; i < ids.length; i++) { var e = $(ids[i]); if (e && e.value !== '') return true; }
    return false;
  }
  // 등급이 늦게 불러와졌을 때만 쓰는 조용한 갱신: 입력 중이면 패널은 건드리지 않는다
  function softRefresh() { try { if (window.srRefreshCard) srRefreshCard(); if (cur && !formDirty()) render(); } catch (e) {} }

  function render() { try { return render0(); } finally { try { document.dispatchEvent(new Event('sr:drill')); } catch (e) {} } }
  function render0() {
    var p = phase();
    if (!cur || p === null) { panelEl.hidden = true; panelEl.innerHTML = ''; stopTick(); return; }
    panelEl.hidden = false;
    var g = cur;
    if (p === 'done' && g.result) {
      var r = g.result;
      if (r.success === false && r.recorded) { // 목표엔 못 미쳤지만 기록은 제출됨
        panelEl.innerHTML = '<div class="dr-song">' + esc(titleOf(g)) + '</div><div class="dr-res"><div class="dr-xp" style="font-size:24px;color:var(--text-dim,#8b91a3)">' + esc(T(g.kind === 'clear' ? 'gg' : 'lose')) + '</div><div class="dr-msg">' + esc(T(g.kind === 'clear' ? 'gg_sub' : 'lose_sub')) + '</div>' + resLines(g) +
          '<div class="dr-msg" style="margin-top:6px">' + esc(T('sent')) + ' · ' + esc(T('win_sub')) + '</div><div class="dr-msg">' + esc(cur.ocr === 'run' ? T('ocr_run') : cur.ocr === 'pass' ? T('ocr_pass') : T('pend')) + '</div></div>' +
          '<div class="dr-btns"><button type="button" class="dr-btn" id="drClose">' + esc(T('close')) + '</button></div>';
        $('drClose').onclick = function () { cur = null; render(); updateRollBtn(); };
        stopTick(); return;
      }
      if (r.success === false) {
        panelEl.innerHTML = '<div class="dr-song">' + esc(titleOf(g)) + '</div><div class="dr-res"><div class="dr-xp" style="color:var(--red);font-size:20px">' + esc(T('fail')) + '</div><div class="dr-msg">' + esc(T('fail_sub')) + '</div></div>' +
          '<div class="dr-btns"><button type="button" class="dr-btn" id="drClose">' + esc(T('close')) + '</button></div>';
        $('drClose').onclick = function () { cur = null; render(); updateRollBtn(); };
        stopTick(); return;
      }
      var badges = (r.perfect ? T('br_pf') + ' ' : '') + (r.fc ? T('br_fc') : '');
      panelEl.innerHTML = '<div class="dr-song">' + esc(titleOf(g)) + '</div><div class="dr-res"><div class="dr-xp" style="font-size:30px;color:var(--gold,#f0b429);text-shadow:0 0 18px rgba(240,180,41,.45)">' + esc(T('win')) + '</div>' + resLines(g) +
        (badges ? '<div class="dr-msg warn" style="font-size:16px">' + esc(badges) + '</div>' : '') + '<div class="dr-msg" style="margin-top:6px">' + esc(T('sent')) + ' · ' + esc(T('win_sub')) + '</div><div class="dr-msg">' + esc(cur.ocr === 'run' ? T('ocr_run') : cur.ocr === 'pass' ? T('ocr_pass') : T('pend')) + '</div></div>' +
        '<div class="dr-btns"><button type="button" class="dr-btn" id="drClose">' + esc(T('close')) + '</button></div>';
      $('drClose').onclick = function () { cur = null; render(); updateRollBtn(); };
      stopTick(); return;
    }
    if (window.SRG && sb && !window._srgHook) { window._srgHook = 1; SRG.onReady(softRefresh); SRG.load(sb); }
    var lim = g.timer * 60000, e = elapsed();
    var canForm = !!g.id && p !== 'late';
    var html = '<div class="dr-top"><div><div class="dr-song">' + esc(titleOf(g)) + ' <small style="color:var(--text-dim)">' + esc(T(g.diff === 'ura' ? 'ura' : 'oni')) + ' Lv.' + esc(g.level) + '</small>' + (window.SRG ? SRG.chips(g.songNo, g.diff) : '') + '</div>' +
      '<div class="dr-goal">' + esc(T('goal')) + ': ' + esc(goalLine(g)) + '</div></div>' +
      '<div class="dr-clock" id="drClock">--:--</div></div>' +
      '<div class="dr-bar2"><i id="drFill"></i></div>' +
      '<div class="dr-msg" id="drState"></div>';
    if (g.noRec) html += '<div class="dr-msg err">' + esc(g.noRec) + '</div>';
    if (canForm) {
      html += '<div class="dr-form">';
      if (g.kind === 'clear') html += '<label class="dr-inrow"><input type="checkbox" id="drClr"> ' + esc(T('cleared')) + '</label>';
      html += '<div class="dr-inrow">' + esc(T('cnt_score')) + ' <input type="number" id="drScore" min="0" max="1100000" inputmode="numeric" placeholder="1000000"></div>' +
        '<div class="dr-inrow">' + esc(T('cnt_miss')) + ' <input type="number" id="drMiss" min="0" max="3000" inputmode="numeric" placeholder="0"> ' + esc(T('cnt_bad')) + ' <input type="number" id="drBad" min="0" max="3000" inputmode="numeric" placeholder="0"></div>';
      html += '<div class="dr-photo"><label class="dr-file" id="drFB"><span id="drFN">' + esc(T('photo_take')) + '</span><input type="file" id="drFile" accept="image/*" capture="environment"></label><img id="drPrev" alt="" hidden></div>' +
        '<div class="dr-msg" id="drErr"></div>' +
        '<div class="dr-btns"><button type="button" class="dr-btn pri" id="drSubmit">' + esc(T('submit')) + '</button><button type="button" class="dr-btn" id="drGive">' + esc(T('giveup')) + '</button></div></div>';
    } else {
      html += '<div class="dr-btns"><button type="button" class="dr-btn" id="drGive">' + esc(p === 'late' ? T('close') : T('giveup')) + '</button></div>';
    }
    var keep = {}; ['drScore', 'drMiss', 'drBad'].forEach(function (k) { var e = $(k); if (e) keep[k] = e.value; });
    var keepClr = $('drClr') ? $('drClr').checked : false, keepFile = cur && cur.pickedFile;
    panelEl.innerHTML = html;
    Object.keys(keep).forEach(function (k) { var e = $(k); if (e && keep[k] !== '') e.value = keep[k]; });
    if ($('drClr') && keepClr) $('drClr').checked = true;
    var give = $('drGive'); if (give) give.onclick = function () { abandon(); };
    var sub = $('drSubmit'); if (sub) sub.onclick = submit;
    var f = $('drFile');
    if (f && keepFile) { try { var dt = new DataTransfer(); dt.items.add(keepFile); f.files = dt.files; } catch (e) {} } // 다시 그려도 고른 사진 유지
    var showPrev = function () {
      var pv = $('drPrev'), has = !!(f.files && f.files[0]);
      if (has) { pv.src = URL.createObjectURL(f.files[0]); pv.hidden = false; } else pv.hidden = true;
      $('drFB').classList.toggle('has', has);
      $('drFN').textContent = has ? T('photo_ok') : T('photo_take');
    };
    if (f) { f.onchange = function () { if (cur) cur.pickedFile = (f.files && f.files[0]) || null; showPrev(); drAssist(f); }; if (f.files && f.files[0]) showPrev(); }
    if (p !== 'late') startTick();
    tick();
  }

  // 사진 → 점수·가·불가 자동 입력, 모두 사진에서 직접 읽히면 5초 뒤 자동 제출 (취소 가능). 클리어 체크가 필요한 목표는 채우기만 한다.
  function drAssist(f) {
    var file = f.files && f.files[0], mine = cur;
    if (!file || !mine || !mine.id || mine.done || !window.SROcr || !SROcr.assist || !sb) return;
    sb.from('song_grades').select('notes').eq('song_no', mine.songNo).eq('diff', mine.diff).maybeSingle().then(function (r) {
      var notes = r && r.data && r.data.notes; if (!notes || cur !== mine) return;
      SROcr.assist({ file: file, notes: notes, okI: $('drMiss'), ngI: $('drBad'), scI: $('drScore'), anchor: $('drBad').parentElement, canAuto: mine.kind !== 'clear',
        valid: function () { return cur === mine && !mine.done && $('drFile') === f && f.files && f.files[0] === file; },
        submit: function () { if (cur === mine && !mine.done) submit(); } });
    }).catch(function () {});
  }

  function tick() {
    if (!cur) return;
    var p = phase(), lim = cur.timer * 60000, e = elapsed();
    var clock = $('drClock'), fill = $('drFill'), state = $('drState');
    if (!clock) return;
    if (p === 'running') { clock.textContent = mmss(lim - e); clock.classList.remove('over'); fill.style.width = Math.max(0, 100 * (lim - e) / lim) + '%'; state.className = 'dr-msg'; state.textContent = T('running'); }
    else if (p === 'over') { clock.textContent = '00:00'; clock.classList.add('over'); fill.style.width = '0%'; state.className = 'dr-msg warn'; state.textContent = T('time_over') + ' · ' + T('left') + ' ' + mmss(lim + GRACE_MS - e); }
    else if (p === 'late') {
      if (!cur.lateRendered) { cur.lateRendered = true; render(); updateRollBtn(); return; }
      clock.textContent = '00:00'; clock.classList.add('over'); fill.style.width = '0%'; state.className = 'dr-msg err'; state.textContent = T('late'); stopTick();
    }
  }
  function startTick() { if (!tickId) tickId = setInterval(tick, 250); }
  function stopTick() { if (tickId) { clearInterval(tickId); tickId = null; } }

  function updateRollBtn() { try { if (window.SR && SR.refreshGoalBtn) SR.refreshGoalBtn(); } catch (e) {} }

  function abandon() {
    if (cur && cur.id && sb && !cur.done) { try { sb.rpc('drill_cancel', { p_id: cur.id }).then(function () {}, function () {}); } catch (e) {} }
    cur = null; render(); updateRollBtn();
  }

  /* ── 제출 ───────────────────────────────────────────── */
  function photoTime(file) {
    return file.slice(0, 262144).arrayBuffer().then(function (buf) {
      try {
        var dv = new DataView(buf);
        if (dv.getUint16(0) === 0xFFD8) {
          var o = 2;
          while (o + 4 < dv.byteLength) {
            var mk = dv.getUint16(o), len = dv.getUint16(o + 2);
            if (mk === 0xFFE1 && dv.getUint32(o + 4) === 0x45786966) {
              var t = o + 10, le = dv.getUint16(t) === 0x4949;
              var u16 = function (x) { return dv.getUint16(x, le); }, u32 = function (x) { return dv.getUint32(x, le); };
              var rd = function (ifd, want) { var n = u16(t + ifd); for (var i = 0; i < n; i++) { var e = t + ifd + 2 + i * 12; if (u16(e) === want) return { cnt: u32(e + 4), val: e + 8 }; } return null; };
              var ex = rd(u32(t + 4), 0x8769);
              if (ex) {
                var ifd = u32(ex.val), tags = [0x9003, 0x9004];
                for (var k = 0; k < tags.length; k++) {
                  var r = rd(ifd, tags[k]);
                  if (r && r.cnt >= 19) {
                    var so = t + u32(r.val), str = '';
                    for (var q = 0; q < 19; q++) str += String.fromCharCode(dv.getUint8(so + q));
                    var m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(str);
                    if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
                  }
                }
              }
              break;
            }
            o += 2 + len;
          }
        }
      } catch (e) {}
      return file.lastModified || null;
    }, function () { return file.lastModified || null; });
  }
  function shrink(file) {
    if (!file || !file.type || file.type.indexOf('image/') !== 0 || file.size < 600 * 1024 || !window.createImageBitmap) return Promise.resolve(file);
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
      var k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.82); }).then(function (b) { return b && b.size < file.size ? b : file; });
    }).catch(function () { return file; });
  }

  // 사진 속 良·가·불가가 입력값과 맞으면 운영진 확인 없이 반영한다 (통과 못 하면 운영진이 확인).
  function autoCheck(rec, file, miss, bad, result, score) {
    if (!result || !(result.success || result.recorded) || miss == null || bad == null || !window.SROcr) return;
    sb.from('song_grades').select('notes').eq('song_no', rec.songNo).eq('diff', rec.diff).maybeSingle().then(function (r) {
      var notes = r && r.data && r.data.notes; if (!notes) return;
      rec.ocr = 'run'; if (cur === rec) render();
      return window.SROcr.check(file, notes, miss, bad, score).then(function (ok) {
        if (!ok) { rec.ocr = ''; if (cur === rec) render(); return; }
        return sb.rpc('stat_ocr_pass', { p_kind: 'drill', p_id: rec.id }).then(function (x) {
          rec.ocr = (x && x.data === 'auto') ? 'pass' : ''; if (cur === rec) render();
        });
      });
    }).catch(function () { rec.ocr = ''; if (cur === rec) render(); });
  }

  function sha256(blob) {
    if (!window.crypto || !crypto.subtle || !blob.arrayBuffer) return Promise.resolve(null);
    return blob.arrayBuffer().then(function (b) { return crypto.subtle.digest('SHA-256', b); }).then(function (d) {
      return Array.prototype.map.call(new Uint8Array(d), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    }).catch(function () { return null; });
  }

  function submit() {
    var errEl = $('drErr'), btn = $('drSubmit');
    function fail(msg) { errEl.className = 'dr-msg err'; errEl.textContent = msg; btn.disabled = false; }
    if (!cur || !cur.id || cur.done) return;
    var f = $('drFile').files && $('drFile').files[0];
    if (!f) return fail(T('err_photo'));
    var miss = null, bad = null, cleared = null, score = null;
    var mv = $('drMiss').value.trim(), bv = $('drBad').value.trim(), sv = $('drScore').value.trim();
    if (!/^\d+$/.test(sv) || parseInt(sv, 10) > 1100000) return fail(T('err_score'));
    score = parseInt(sv, 10);
    if (cur.kind === 'clear') cleared = !!$('drClr').checked;
    if (!/^\d+$/.test(mv) || !/^\d+$/.test(bv)) return fail(T('err_num'));
    miss = parseInt(mv, 10); bad = parseInt(bv, 10);
    btn.disabled = true; errEl.className = 'dr-msg'; errEl.textContent = T('sending');
    photoTime(f).then(function (pt) {
      if (pt && pt < cur.t0 - 60000) { fail(T('err_stale')); return null; }
      return shrink(f);
    }).then(function (blob) {
      if (!blob) return null;
      var path = user.id + '/drill/' + cur.id + '-' + Date.now() + '.jpg';
      return sha256(blob).then(function (hash) { return uploadAndSubmit(blob, path, hash); });
    }).catch(function (e) { fail(T('err_sub') + ' [' + String((e && e.message) || e).slice(0, 80) + ']'); });

    function uploadAndSubmit(blob, path, hash) {
      return sb.storage.from('results').upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false }).then(function (r) {
        if (r.error) { fail(T('err_up')); return null; }
        return sb.rpc('drill_submit', { p_id: cur.id, p_miss: miss, p_bad: bad, p_cleared: cleared, p_photo: path, p_hash: hash, p_score: score }).then(function (res) {
          if (res.error) {
            var m = String(res.error.message || '');
            fail(/time over/.test(m) ? T('err_time') : /too early/.test(m) ? T('err_early') : /duplicate/.test(m) ? T('err_dup') : /already/.test(m) ? T('err_done') : T('err_sub') + ' [' + m.slice(0, 80) + ']');
            return null;
          }
          cur.done = true; cur.result = res.data; cur.sMiss = miss; cur.sBad = bad; cur.sScore = score;
          lastOut = { songNo: cur.songNo, diff: cur.diff, success: !!(res.data && res.data.success), kind: cur.kind, miss: miss, bad: bad, goalMiss: cur.miss, goalBad: cur.bad, score: score, file: f }; render(); updateRollBtn();
          autoCheck(cur, f, miss, bad, res.data, score);
          return null;
        });
      });
    }
  }

  /* ── 목표가 뽑혔을 때 (index.html 에서 호출) ─────────── */
  function onGoal(g) {
    if (isRunning()) return;
    cur = { songNo: g.songNo, title: g.title, diff: g.diff, level: g.songLevel, grade: g.songGrade, kind: g.kind, miss: g.miss, bad: g.bad,
            tier: g.tier, unit: g.unit, timer: g.timer, t0: Date.now(), id: null, done: false, noRec: '' };
    var mine = cur;
    render(); updateRollBtn();
    if (!sb || !user) { mine.noRec = T('norec') + ' · ' + T('login'); render(); return; }
    if (!g.songNo || (g.diff !== 'oni' && g.diff !== 'ura')) { mine.noRec = T('norec'); render(); return; }
    sb.rpc('drill_start', { p_song: g.songNo, p_diff: g.diff, p_timer: g.timer, p_kind: g.kind,
      p_goal_miss: g.kind === 'normal' ? g.miss : null, p_goal_bad: g.kind === 'normal' ? g.bad : null, p_tier: g.tier || null, p_unit: g.unit || null })
      .then(function (res) {
        if (cur !== mine) return;
        if (res.error) {
          var m = String(res.error.message || '');
          mine.noRec = T('norec') + ' · ' + (/not approved/.test(m) ? T('not_approved') : m);
        } else {
          mine.id = res.data.id;
          mine.t0 = Date.now() - (new Date(res.data.now).getTime() - new Date(res.data.started_at).getTime());
        }
        render();
      }, function () { if (cur === mine) { mine.noRec = T('norec'); render(); } });
  }

  /* ── 새로고침 후 이어하기 ───────────────────────────── */
  function resume() {
    if (!sb || !user || cur) return;
    sb.rpc('drill_active').then(function (res) {
      var d = res && res.data; if (!d || cur) return;
      cur = { id: d.id, songNo: d.song_no, diff: d.diff, level: d.level, grade: d.grade, kind: d.kind, miss: d.goal_miss, bad: d.goal_bad,
              tier: d.tier, unit: d.unit, timer: d.timer_min, t0: Date.now() - (new Date(d.now).getTime() - new Date(d.started_at).getTime()), done: false, noRec: '' };
      render(); updateRollBtn();
    }, function () {});
  }

  /* ── 내 기록 ────────────────────────────────────────── */
  $('drMine').onclick = function () {
    modal.hidden = false; $('drMT').textContent = T('mine_title'); $('drMC').textContent = T('close'); $('drML').innerHTML = ''; $('drMS').textContent = '…';
    sb.rpc('drill_mine', { p_limit: 200 }).then(function (res) {
      var d = res.data; if (!d) { $('drMS').textContent = ''; return; }
      $('drMS').textContent = d.list.length ? T('mine_total', d.songs) : T('mine_empty');
      var pend = (d.pending || []).map(function (x) {
        return '<div class="dr-li"><div>' + esc(x.title || ('#' + x.song_no)) + '<br><small>' + esc(T(x.diff === 'ura' ? 'ura' : 'oni')) + ' Lv.' + esc(x.level) + ' · ' + x.timer + 'm · ' + esc(T('pend_t')) + '</small></div></div>';
      }).join('');
      if (!d.list.length && (d.pending || []).length) $('drMS').textContent = T('pend_t') + ' ' + d.pending.length;
      $('drML').innerHTML = pend + d.list.map(function (x) {
        return '<div class="dr-li"><div>' + esc(x.title || ('#' + x.song_no)) + '<br><small>' + esc(T(x.diff === 'ura' ? 'ura' : 'oni')) + ' Lv.' + esc(x.level) + ' · ' + x.timer + 'm · ' + esc(T('tries', x.tries)) + '</small></div><b>' + esc(T('cnt_miss').replace(/^.*: /, '')) + ' ' + (x.miss == null ? '-' : x.miss) + ' · ' + esc(T('cnt_bad')) + ' ' + (x.bad == null ? '-' : x.bad) + (x.acc != null ? ' · ' + x.acc + '%' : '') + '</b></div>';
      }).join('');
    }, function () { $('drMS').textContent = ''; });
  };
  $('drMC').onclick = function () { modal.hidden = true; };
  modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });

  /* ── 로그인 상태 ────────────────────────────────────── */
  function setUser(u) { user = u || null; paintBar(); if (user) { resume(); if (window.SRG && sb && !window._srgHook) { window._srgHook = 1; SRG.onReady(softRefresh); SRG.load(sb); } } }
  if (sb) {
    sb.auth.getSession().then(function (r) { setUser(r.data && r.data.session ? r.data.session.user : null); }, function () { setUser(null); });
    sb.auth.onAuthStateChange(function (_e, s) { setUser(s ? s.user : null); });
  }
  paintBar();
  document.addEventListener('sr:lang', function () { paintBar(); if (cur) render(); });

  var lastOut = null; // 마지막으로 제출한 도전의 결과 (공유 이미지용)
  window.SRDrill = {
    lastOutcome: function (songNo, diff) { return lastOut && lastOut.songNo === songNo && lastOut.diff === diff ? lastOut : null; },
    outcome: function (songNo, diff) { return lastOut && lastOut.songNo === songNo && lastOut.diff === diff ? (lastOut.success ? 'win' : lastOut.kind === 'clear' ? 'gg' : 'lose') : null; },
    mode: function () { return !!modeEl.checked; },
    // 진행 단계: 0=도전 없음, 3=플레이 중, 4=결과 제출 중(사진·숫자 입력 또는 시간 종료), 5=제출 완료
    step: function () { if (!cur || !cur.id) return 0; if (cur.done) return 5; var p = phase(); return (p === 'over' || formDirty()) ? 4 : 3; },
    timer: function () { return timerMin; },
    running: isRunning,
    onGoal: onGoal,
    confirmAbandon: function () { if (!isRunning()) return true; if (!window.confirm(T('ask_abandon'))) return false; abandon(); return true; },
    needUnitText: function () { return T('need_unit'); }
  };
})();
