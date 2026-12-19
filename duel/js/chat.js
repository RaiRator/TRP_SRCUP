// ---- 채팅 (방 화면 바깥에 따로 그려서, 3초마다 새로 그려도 입력이 끊기지 않음)
function startChat() {
  const box = document.getElementById('chat'), fab = document.getElementById('chatfab'), sheet = document.getElementById('chatsheet'), log = document.getElementById('chatlog'), badge = document.getElementById('chatbadge');
  let lastId = 0, seen = 0, count = 0;
  box.hidden = false; fab.hidden = false;
  const draw = rows => {
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    log.innerHTML = rows.map(m => `<div class="msg${m.profile_id === me.id ? ' mine' : ''}"><small>${esc(m.profiles?.display_name || '?')}</small>${esc(m.body)}</div>`).join('') || '<div class="mute">첫 메시지를 남겨 보세요.</div>';
    if (atEnd || !sheet.hidden) log.scrollTop = log.scrollHeight;
  };
  const poll = async () => {
    if (document.hidden) return;
    const { data, error } = await sb.from('messages').select('id,profile_id,body,profiles(display_name)').eq('room_id', roomId).order('id', { ascending: false }).limit(100);
    if (error || !data) return;
    const rows = data.reverse(), last = rows.length ? rows[rows.length - 1].id : 0;
    if (last === lastId) return;
    lastId = last; count = rows.length; draw(rows);
    if (!sheet.hidden) seen = count;
    const unread = count - seen; badge.hidden = unread <= 0 || !sheet.hidden; badge.textContent = unread > 9 ? '9+' : unread;
  };
  fab.onclick = () => { const fs = document.getElementById('fabsheet'); if (fs) fs.hidden = true; sheet.hidden = false; seen = count; badge.hidden = true; log.scrollTop = log.scrollHeight; document.getElementById('chatin').focus(); };
  document.getElementById('chatclose').onclick = () => { sheet.hidden = true; };
  document.getElementById('chatform').onsubmit = async ev => {
    ev.preventDefault();
    const inp = document.getElementById('chatin'), t = inp.value.trim(); if (!t) return;
    inp.value = '';
    const { error } = await sb.rpc('send_chat', { p_room: roomId, p_body: t });
    if (error) { inp.value = t; fail({ message: /too fast/.test(error.message) ? '너무 빨리 보내고 있어요. 잠시 후 다시 시도하세요.' : '메시지를 보낼 수 없습니다.' }); return; }
    poll();
  };
  poll(); setInterval(poll, 2500);
}
