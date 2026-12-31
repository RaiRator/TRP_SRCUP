// Public values only. Never put a service_role / secret key here.
window.DUEL_CONFIG = {
  SUPABASE_URL: 'https://ejfdohqpytqadocbkorg.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_AqZ0xv0Pn8lLC1EvmzVP7g_aeyttXlI',
  USE_VERIFY_FUNCTION: true, // verify-guild 함수 사용
  DISCORD_GUILD_ID: '992023307639603320' // SR컵 서버 ID
};

// 로그인 잠금 보강: 다른 탭이 로그인 잠금(navigator.locks)을 붙잡고 멈춰 있으면 getSession 이 끝없이 기다리는 문제가 있어,
// 4초 안에 잠금을 못 얻으면 잠금 없이 진행한다. (모든 페이지의 supabase.createClient 에 자동 적용)
(function () {
  try {
    var S = window.supabase; if (!S || !S.createClient || S.__srLock) return;
    var orig = S.createClient;
    function lock(name, acquireTimeout, fn) {
      if (!(navigator.locks && navigator.locks.request) || !window.AbortController) return fn();
      var ac = new AbortController(), got = false, tm = setTimeout(function () { ac.abort(); }, 4000);
      return navigator.locks.request(name, { signal: ac.signal }, function () { got = true; clearTimeout(tm); return fn(); })
        .catch(function (e) { if (!got && e && e.name === 'AbortError') return fn(); throw e; });
    }
    S.createClient = function (url, key, opts) {
      opts = opts || {}; opts.auth = opts.auth || {};
      if (!opts.auth.lock && opts.auth.persistSession !== false) opts.auth.lock = lock;
      return orig.call(S, url, key, opts);
    };
    S.__srLock = true;
  } catch (e) {}
})();
