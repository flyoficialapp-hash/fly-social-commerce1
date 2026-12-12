/* ═══════════════════════════════════════════════
   FLY · Chat do Grupo v1.0
   ═══════════════════════════════════════════════ */

let currentUser = null;
let groupId = null;
let groupData = null;
let realtimeChannel = null;

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  groupId = params.get('id');
  if (!groupId) { window.location.href = 'grupos.html'; return; }

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  // Carregar info do grupo
  const { data: g } = await supabaseClient.from('groups').select('*').eq('id', groupId).single();
  if (!g) { showToast('Grupo não encontrado.', 'error'); window.location.href = 'grupos.html'; return; }
  groupData = g;

  document.getElementById('groupNameHeader').textContent = g.name;
  document.getElementById('groupMembersHeader').textContent = `${g.members_count || 0} membros`;
  if (g.avatar_url || g.cover_url) {
    document.getElementById('groupAvatar').src = g.avatar_url || g.cover_url;
  }

  await loadMessages();
  setupRealtime();
});

// ─── CARREGAR MENSAGENS ───────────────────────
async function loadMessages() {
  const container = document.getElementById('messagesContainer');
  const { data: msgs, error } = await supabaseClient
    .from('group_messages')
    .select('*, profiles:sender_id(username, avatar_url)')
    .eq('group_id', groupId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) { console.error(error); return; }
  if (!msgs || msgs.length === 0) {
    container.innerHTML = `<div class="empty-msg"><i class="fa-solid fa-comments"></i><p>Sê o primeiro a falar!</p></div>`;
    return;
  }

  container.innerHTML = '';
  msgs.forEach(m => container.appendChild(renderMessage(m)));
  scrollToBottom();
}

function renderMessage(m) {
  const isMe = m.sender_id === currentUser;
  const senderName = m.profiles?.username || 'Membro';
  const time = formatTime(m.created_at);

  let mediaHtml = '';
  if (m.media_url && m.media_type === 'image') {
    mediaHtml = `<img src="${escapeHtml(m.media_url)}" alt="media">`;
  } else if (m.media_url && m.media_type === 'video') {
    mediaHtml = `<video src="${escapeHtml(m.media_url)}" controls playsinline preload="metadata"></video>`;
  }

  const div = document.createElement('div');
  div.className = `msg-g ${isMe ? 'me' : 'them'}`;
  div.innerHTML = `
    ${!isMe ? `<span class="msg-g-sender">${escapeHtml(senderName)}</span>` : ''}
    <div class="msg-g-bubble">${mediaHtml}${m.content ? escapeHtml(m.content) : ''}</div>
    <span class="msg-g-time">${time}</span>
  `;
  return div;
}

function formatTime(iso) {
  const d = new Date(iso);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function scrollToBottom() {
  const c = document.getElementById('messagesContainer');
  c.scrollTop = c.scrollHeight;
}

// ─── ENVIAR ───────────────────────────────────
async function sendGroupMessage() {
  const input = document.getElementById('groupMessageInput');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';

  const { error } = await supabaseClient.from('group_messages').insert([{
    group_id: groupId, sender_id: currentUser, content: text
  }]);

  if (error) {
    showToast('Erro ao enviar: ' + error.message, 'error');
    input.value = text;
  }
}

async function sendGroupMedia(event) {
  const file = event.target.files[0];
  if (!file) return;
  const isVideo = file.type.startsWith('video/');
  const ext = file.name.split('.').pop();
  const fileName = `groups/${groupId}/${Date.now()}.${ext}`;

  showToast('A enviar media...', 'success');

  const { error: upErr } = await supabaseClient.storage.from('fly_bucket').upload(fileName, file);
  if (upErr) { showToast('Erro: ' + upErr.message, 'error'); return; }

  const { data: pub } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);
  await supabaseClient.from('group_messages').insert([{
    group_id: groupId, sender_id: currentUser,
    content: '', media_url: pub.publicUrl, media_type: isVideo ? 'video' : 'image'
  }]);

  event.target.value = '';
}

// ─── REALTIME ─────────────────────────────────
function setupRealtime() {
  realtimeChannel = supabaseClient
    .channel(`group-${groupId}`)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'group_messages',
      filter: `group_id=eq.${groupId}`
    }, async (payload) => {
      if (payload.new.sender_id === currentUser) return; // evita duplicar
      // Buscar perfil do remetente
      const { data: prof } = await supabaseClient
        .from('profiles').select('username, avatar_url').eq('id', payload.new.sender_id).single();
      const msg = { ...payload.new, profiles: prof };
      const container = document.getElementById('messagesContainer');
      const empty = container.querySelector('.empty-msg');
      if (empty) empty.remove();
      container.appendChild(renderMessage(msg));
      scrollToBottom();
    })
    .subscribe();
}

// ─── INFO DO GRUPO ────────────────────────────
function showGroupInfo() {
  if (!groupData) return;
  const info = `Grupo: ${groupData.name}\n\n${groupData.description || 'Sem descrição'}\n\n${groupData.members_count || 0} membros`;
  alert(info);
}