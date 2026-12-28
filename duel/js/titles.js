// 명예 칭호 정의. 새 칭호는 TITLES 배열에 한 줄만 추가하면 됩니다. (id는 소문자/숫자/_ 만, 한번 정하면 바꾸지 마세요)
// rank: 1~3 = 금/은/동 표시, 0 = 일반.  glow: true 면 은은한 광택.  category 는 SERIES 의 id.
(function () {
  // 색: bg / border / text. 시리즈별 colorType 으로 연결
  const COLORS = {
    blue:   { bg: 'rgba(74,111,165,.18)',  bd: '#5B82B8', tx: '#B8D0EE', glow: 'rgba(120,170,235,.55)' },
    amber:  { bg: 'rgba(245,158,11,.18)',  bd: '#F59E0B', tx: '#FDE68A', glow: 'rgba(245,180,40,.6)' },
    purple: { bg: 'rgba(139,92,246,.18)',  bd: '#8B5CF6', tx: '#DDD6FE', glow: 'rgba(160,120,255,.5)' },
    red:    { bg: 'rgba(220,38,38,.16)',   bd: '#EF4444', tx: '#FECACA', glow: 'rgba(240,80,80,.55)' },
    common: { bg: 'rgba(148,163,184,.14)', bd: '#94A3B8', tx: '#E2E8F0', glow: 'rgba(148,163,184,.4)' }, // 활동 칭호: 일반
    rare:   { bg: 'rgba(56,160,176,.16)',  bd: '#3AA5B5', tx: '#B5E6EE', glow: 'rgba(58,165,181,.45)' },  // 레어
    epic:   { bg: 'rgba(91,33,182,.28)',   bd: '#7C3AED', tx: '#DDD6FE', glow: 'rgba(124,58,237,.6)' }, // 에픽 (다크 바이올렛)
    green:  { bg: 'rgba(16,185,129,.16)',  bd: '#10B981', tx: '#A7F3D0', glow: 'rgba(40,200,150,.5)' }, // 활동 칭호용 (예: 방장왕, 개근상)
  };
  const SERIES = [
    { id: 'srcup2022', name: 'SRCUP 2022' },
    { id: 'coachteam', name: '코치팀전' },
    { id: 'tkc2026',   name: 'TKC 2026' },
    { id: 'host',   name: '방 운영 칭호' },
    { id: 'play',   name: '플레이 스타일 칭호' },
    { id: 'social', name: '소셜 칭호' },
    { id: 'rank',   name: '랭크 칭호' },
  ];
  const TITLES = [
    { id: 'srcup2022_1st', label: 'SRCUP 2022 1st', category: 'srcup2022', colorType: 'blue', rank: 1, glow: true, icon: '👑', desc: 'SRCUP 2022 우승' },
    { id: 'srcup2022_2nd', label: 'SRCUP 2022 2nd', category: 'srcup2022', colorType: 'blue', rank: 2, icon: '🥈', desc: 'SRCUP 2022 준우승' },
    { id: 'srcup2022_3rd', label: 'SRCUP 2022 3rd', category: 'srcup2022', colorType: 'blue', rank: 3, icon: '🥉', desc: 'SRCUP 2022 3위' },

    { id: 'coach',          label: 'SRCUP 코치', category: 'coachteam', colorType: 'amber',  rank: 0, glow: true, icon: '👑', desc: '코치팀전 코치' },
    { id: 'team_sakuragi',  label: '팀 사쿠라기', category: 'coachteam', colorType: 'purple', rank: 0, icon: '', desc: '코치팀전 팀 사쿠라기 팀원' },
    { id: 'team_medori',    label: '팀 메도리',   category: 'coachteam', colorType: 'purple', rank: 0, icon: '', desc: '코치팀전 팀 메도리 팀원' },

    { id: 'tkc2026_1st',       label: 'TKC 2026 1st',   category: 'tkc2026', colorType: 'red', rank: 1, glow: true, icon: '👑', desc: 'TKC 2026 우승' },
    { id: 'tkc2026_2nd',       label: 'TKC 2026 2nd',   category: 'tkc2026', colorType: 'red', rank: 2, icon: '🥈', desc: 'TKC 2026 준우승' },
    { id: 'tkc2026_3rd',       label: 'TKC 2026 3rd',   category: 'tkc2026', colorType: 'red', rank: 3, icon: '🥉', desc: 'TKC 2026 3위' },
    { id: 'tkc2026_finalist',  label: 'TKC 2026 파이널리스트', category: 'tkc2026', colorType: 'red', rank: 0, icon: '🏅', desc: 'TKC 2026 결선 진출' },
    { id: 'tkc2026_staff',     label: 'TKC 2026 스태프', category: 'tkc2026', colorType: 'red', rank: 0, icon: '🛠️', desc: 'TKC 2026 운영 스태프' },

    { id: 'rookie', label: '루키', category: 'host', colorType: 'common', rank: 0, rarity: '일반', icon: '🌱', desc: 'SRCUP 가입 후 첫 사설방 1판 완주' },
    { id: 'host_novice', label: '초보 HOST', category: 'host', colorType: 'common', rank: 0, rarity: '일반', icon: '🏠', desc: '사설방 직접 생성 5회' },
    { id: 'host_pro', label: '프로 HOST', category: 'host', colorType: 'rare', rank: 0, rarity: '레어', icon: '🏡', desc: '사설방 직접 생성 30회' },
    { id: 'host_master', label: '마스터 HOST', category: 'host', colorType: 'epic', rank: 0, rarity: '에픽', glow: true, icon: '🏰', desc: '사설방 직접 생성 100회 (누적 참가자 300명 이상)' },
    { id: 'weekly_regular', label: '주간 출석러', category: 'host', colorType: 'common', rank: 0, rarity: '일반', icon: '📅', desc: '주간 고정 포맷(정기 내전 등) 3주 연속 참여' },
    { id: 'perfect_attendance', label: '개근상', category: 'host', colorType: 'epic', rank: 0, rarity: '에픽', glow: true, icon: '🎖️', desc: '한 시즌(분기) 주간 고정 포맷 10회 이상 참여' },
    { id: 'party_maker', label: '파티 MAKER', category: 'host', colorType: 'rare', rank: 0, rarity: '레어', icon: '🎉', desc: '8인 이상 사설방을 직접 열어 완주 5회' },
    { id: 'random_believer', label: '랜덤 신봉자', category: 'play', colorType: 'common', rank: 0, rarity: '일반', icon: '🎲', desc: '랜덤 선곡 모드로 30판 플레이' },
    { id: 'wheel_of_fate', label: '운명의 수레바퀴', category: 'play', colorType: 'rare', rank: 0, rarity: '레어', icon: '🎡', desc: '랜덤 선곡 모드로 100판 플레이' },
    { id: 'curator', label: '큐레이터', category: 'play', colorType: 'rare', rank: 0, rarity: '레어', icon: '📋', desc: '대기열(온라인 합주) 모드에서 곡 예약 50회' },
    { id: 'fair_player', label: '페어 플레이어', category: 'play', colorType: 'common', rank: 0, rarity: '일반', icon: '🤝', desc: '가/불가 합산 모드 10판 플레이' },
    { id: 'gb_master', label: '가/불가 마스터', category: 'play', colorType: 'epic', rank: 0, rarity: '에픽', glow: true, icon: '🎯', desc: '가/불가 합산 모드 100판 달성 또는 10연승' },
    { id: 'highlight_maker', label: '하이라이트 제조기', category: 'play', colorType: 'epic', rank: 0, rarity: '에픽', glow: true, icon: '🎬', desc: '점수 합계 모드에서 1,000점 이하 차이로 역전승 5회' },
    { id: 'all_rounder', label: '올라운더', category: 'play', colorType: 'rare', rank: 0, rarity: '레어', icon: '🧭', desc: '랜덤/일반/대기열 모든 모드를 각 10판 이상 플레이' },
    { id: 'share_master', label: '공유의 달인', category: 'social', colorType: 'common', rank: 0, rarity: '일반', icon: '📤', desc: '가챠 결과 카드 이미지 저장 또는 공유 5회' },
    { id: 'rival', label: '라이벌', category: 'social', colorType: 'rare', rank: 0, rarity: '레어', icon: '⚔️', desc: '동일한 유저와 사설방에서 20판 이상 대결' },
    { id: 'mood_maker', label: '분위기 메이커', category: 'social', colorType: 'common', rank: 0, rarity: '일반', icon: '💬', desc: '대기실 채팅 100회 이상 작성' },
    { id: 'rank_newbie', label: '랭크 입문자', category: 'rank', colorType: 'common', rank: 0, rarity: '일반', icon: '🔰', desc: '공식 랭크 매치 첫 5판 완주' },
    { id: 'promotion', label: '승급전 돌파', category: 'rank', colorType: 'rare', rank: 0, rarity: '레어', icon: '⏫', desc: '랭크 매치에서 상위 티어로 첫 승급' },
    { id: 'streak5', label: '연승의 기세', category: 'rank', colorType: 'rare', rank: 0, rarity: '레어', icon: '🔥', desc: '사설방 또는 랭크 매치 5연승 달성' },
    { id: 'untouchable', label: '언터처블', category: 'rank', colorType: 'epic', rank: 0, rarity: '에픽', glow: true, icon: '🛡️', desc: '사설방 또는 랭크 매치 15연승 달성' },
    { id: 'veteran', label: '백전노장', category: 'rank', colorType: 'epic', rank: 0, rarity: '에픽', glow: true, icon: '🏆', desc: '사설방 + 랭크 매치 누적 300판 달성' },
  ];
  const ico = e => (window.SRCUP && SRCUP.emojiIcon ? SRCUP.emojiIcon(e) : (e || ''));
  window.SRTITLES = {
    COLORS, SERIES, TITLES,
    byId: id => TITLES.find(t => t.id === id) || null,
    // 칭호 칩 HTML (다른 화면에서도 재사용 가능). t = TITLES 항목, T = 번역 함수
    // 상세 팝업용 와이드 배너: 아이콘 / 풀 네임 + 등급 / 설명
    banner(t, T) {
      const c = COLORS[t.colorType] || COLORS.blue, tr = T || (x => x);
      return '<div class="tban' + (t.glow ? ' glow' : '') + '" style="--tb:' + c.bg + ';--tc:' + c.bd + ';--tt:' + c.tx + ';--tg:' + c.glow + '"><span class="tbi">' + (t.icon ? ico(t.icon) : tr(t.label).slice(0, 1)) + '</span><span class="tbt"><b>' + tr(t.label) + (t.rarity ? ' <u>' + tr(t.rarity) + '</u>' : '') + '</b><small>' + tr(t.desc) + '</small></span></div>';
    },
    chip(t, T, extra, tag, attrs) {
      const c = COLORS[t.colorType] || COLORS.blue, tr = T || (x => x);
      tag = tag || 'span';
      return '<' + tag + (tag === 'button' ? ' type="button"' : '') + (attrs ? ' ' + attrs : '') + ' class="ttl' + (t.glow ? ' glow' : '') + (extra ? ' ' + extra : '') + '" style="--tb:' + c.bg + ';--tc:' + c.bd + ';--tt:' + c.tx + ';--tg:' + c.glow + '">' + (t.icon ? '<i>' + ico(t.icon) + '</i>' : '') + '<b>' + tr(t.label) + '</b>' + (t.rarity ? '<u>' + tr(t.rarity) + '</u>' : '') + '</' + tag + '>';
    },
  };
})();
