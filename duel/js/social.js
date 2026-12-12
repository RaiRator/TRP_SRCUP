// 관전 응원 반응 (기본 마스코트 이모티콘)
const EMO = { cheer: 'img/mascot-cheer.webp', happy: 'img/mascot-happy.webp', shock: 'img/mascot-shock.webp', face: 'img/mascot-face.webp' };
let emoLast = null, emoBusy = false, emoRoom = null;
function spawnEmo(k) {
  try {
    const box = document.getElementById('emofx'); if (!box || !EMO[k]) return;
    if (box.children.length > 24) return;
    const im = document.createElement('img'); im.src = EMO[k]; im.alt = '';
    im.style.left = (8 + Math.random() * 78) + '%'; im.style.animationDuration = (2.2 + Math.random() * 1.2) + 's';
    box.appendChild(im); setTimeout(() => im.remove(), 3600);
  } catch (e) {}
}
async function emoPoll(room) {
  if (emoBusy) return; emoBusy = true;
  try {
    if (emoRoom !== room) { emoRoom = room; emoLast = null; }
    let qy = sb.from('reactions').select('id,profile_id,k').eq('room_id', room).order('id', { ascending: false }).limit(20);
    if (emoLast !== null) qy = sb.from('reactions').select('id,profile_id,k').eq('room_id', room).gt('id', emoLast).order('id').limit(20);
    const r = await qy; if (r.error || !r.data) return;
    const rows = emoLast === null ? [] : r.data;
    if (emoLast === null) emoLast = r.data.length ? r.data[0].id : 0;
    else if (rows.length) emoLast = rows[rows.length - 1].id;
    rows.filter(x => x.profile_id !== me.id).forEach((x, i) => setTimeout(() => spawnEmo(x.k), i * 180));
  } catch (e) {} finally { emoBusy = false; }
}
let emoSentAt = 0;
function emoSend(k) {
  const now = Date.now(); if (now - emoSentAt < 1500) return; emoSentAt = now;
  spawnEmo(k);
  sb.rpc('send_reaction', { p_room: roomId, p_k: k }).then(() => {}, () => {});
}
function emoBarHtml() { return Object.keys(EMO).map(k => `<button type="button" class="emob" data-emo="${k}" aria-label="응원"><img src="${EMO[k]}" alt=""></button>`).join(''); }
