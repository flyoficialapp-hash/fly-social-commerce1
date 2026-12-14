/* ═══════════════════════════════════════════════
   FLY · Chat do Grupo v1.1 (Editar + Adicionar Membros)
   ═══════════════════════════════════════════════ */

let currentUser = null;
let groupId = null;
let groupData = null;
let realtimeChannel = null;
let isAdmin = false;
let allFriends = [];
let selectedEditCoverFile = null;

document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  groupId = params.get('id');
  if (!groupId) { window.location.href = 'grupos.html'; return; }

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  // Verificar se é admin no grupo
  const { data: member } = await supabaseClient
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('user_id', currentUser)
    .single();
    
  if (member && (member.role === 'admin' || member.role === 'creator')) {
    isAdmin = true;
  }

  await loadGroupData();
  await loadMessages();
  setupRealtime();
});

// ─── CARREGAR INFO DO GRUPO ───────────────────
async function loadGroupData() {
  const { data: g } = await supabaseClient.from('groups').select('*').eq('id', groupId).single();
  if (!g) { showToast('Grupo não encontrado.', 'error'); window.location.href = 'grupos.html'; return; }
  groupData = g;

  document.getElementById('groupNameHeader').textContent = g.name;
  document.getElementById('groupMembersHeader').textContent = `${g.members_count || 0} membros`;
  if (g.avatar_url || g.cover_url) {
    document.getElementById('groupAvatar').src = g.avatar_url || g.cover_url;
  }
}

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

// ─── ENVIAR MENSAGEM ──────────────────────────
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
      if (payload.new.sender_id === currentUser) return;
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

// ═══════════════════════════════════════════════
// NOVAS FUNCIONALIDADES
// ═══════════════════════════════════════════════

// ─── MODAL INFO DO GRUPO ──────────────────────
async function showGroupInfo() {
  if (!groupData) return;
  
  document.getElementById('infoGroupName').textContent = groupData.name;
  document.getElementById('infoGroupDesc').textContent = groupData.description || 'Sem descrição';
  document.getElementById('infoGroupAvatar').src = groupData.avatar_url || groupData.cover_url || '../assets/default-avatar.png';
  
  if (isAdmin) {
    document.getElementById('adminActions').style.display = 'flex';
  } else {
    document.getElementById('adminActions').style.display = 'none';
  }

  const list = document.getElementById('infoMembersList');
  list.innerHTML = '<p style="color:var(--muted); text-align:center; font-size:0.85rem;">A carregar...</p>';
  
  const { data: members } = await supabaseClient
    .from('group_members')
    .select('user_id, role, profiles:user_id(username, avatar_url)')
    .eq('group_id', groupId);

  if (!members || members.length === 0) {
    list.innerHTML = '<p style="color:var(--muted); text-align:center;">Sem membros.</p>';
  } else {
    list.innerHTML = members.map(m => {
      const name = m.profiles?.username || 'Membro';
      const avatar = m.profiles?.avatar_url || '../assets/default-avatar.png';
      const badge = m.role === 'admin' || m.role === 'creator' ? '<span style="font-size:0.65rem; background:var(--gold); color:#000; padding:2px 6px; border-radius:4px; font-weight:bold; margin-left:5px;">ADMIN</span>' : '';
      return `<div style="display:flex; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid rgba(255,255,255,0.05);">
        <img src="${escapeHtml(avatar)}" style="width:36px; height:36px; border-radius:50%; object-fit:cover;">
        <span style="font-size:0.9rem; color:#fff; flex:1;">${escapeHtml(name)}${badge}</span>
      </div>`;
    }).join('');
  }

  document.getElementById('infoGroupModal').classList.add('open');
}

function closeInfoModal(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('infoGroupModal').classList.remove('open');
}

// ─── EDITAR GRUPO ─────────────────────────────
function openEditGroup() {
  closeInfoModal();
  document.getElementById('editGroupName').value = groupData.name;
  document.getElementById('editGroupDesc').value = groupData.description || '';
  document.getElementById('editGroupPrivate').checked = groupData.is_private;
  
  const preview = document.getElementById('editGroupCoverPreview');
  const placeholder = document.getElementById('editCoverPlaceholder');
  if (groupData.cover_url || groupData.avatar_url) {
    preview.src = groupData.cover_url || groupData.avatar_url;
    preview.style.display = 'block';
    placeholder.style.display = 'none';
  } else {
    preview.src = '';
    preview.style.display = 'none';
    placeholder.style.display = 'flex';
  }
  selectedEditCoverFile = null;

  document.getElementById('editGroupModal').classList.add('open');
}

function closeEditGroup(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('editGroupModal').classList.remove('open');
}

function previewEditCover(event) {
  const file = event.target.files[0];
  if (!file) return;
  selectedEditCoverFile = file;
  const preview = document.getElementById('editGroupCoverPreview');
  preview.src = URL.createObjectURL(file);
  preview.style.display = 'block';
  document.getElementById('editCoverPlaceholder').style.display = 'none';
}

async function saveGroupEdit() {
  const name = document.getElementById('editGroupName').value.trim();
  const desc = document.getElementById('editGroupDesc').value.trim();
  const isPrivate = document.getElementById('editGroupPrivate').checked;
  const btn = document.getElementById('btnSaveGroup');

  if (name.length < 3) { showToast('Nome muito curto.', 'error'); return; }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A guardar...';

  let coverUrl = groupData.cover_url;
  if (selectedEditCoverFile) {
    const ext = selectedEditCoverFile.name.split('.').pop();
    const fileName = `groups/${Date.now()}.${ext}`;
    const { error: upErr } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedEditCoverFile);
    if (!upErr) {
      const { data } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);
      coverUrl = data.publicUrl;
    }
  }

  const { error } = await supabaseClient
    .from('groups')
    .update({ name, description: desc, cover_url: coverUrl, is_private: isPrivate })
    .eq('id', groupId);

  if (error) {
    showToast('Erro ao guardar: ' + error.message, 'error');
    btn.disabled = false;
    btn.innerHTML = 'Guardar Alterações';
    return;
  }

  groupData.name = name;
  groupData.description = desc;
  groupData.cover_url = coverUrl;
  groupData.is_private = isPrivate;

  document.getElementById('groupNameHeader').textContent = name;
  if (coverUrl) document.getElementById('groupAvatar').src = coverUrl;

  showToast('Grupo atualizado!', 'success');
  closeEditGroup();
  btn.disabled = false;
  btn.innerHTML = 'Guardar Alterações';
}

// ─── ADICIONAR MEMBROS ────────────────────────
async function openAddMembers() {
  closeInfoModal();
  document.getElementById('addMembersModal').classList.add('open');
  document.getElementById('friendsToAddList').innerHTML = '<p style="color:var(--muted); text-align:center; font-size:0.85rem;">A carregar...</p>';
  
  const { data: currentMembers } = await supabaseClient
    .from('group_members')
    .select('user_id')
    .eq('group_id', groupId);
  const memberIds = (currentMembers || []).map(m => m.user_id);

  const { data: friends } = await supabaseClient
    .from('friendships')
    .select('requester_id, addressee_id')
    .eq('status', 'aceite')
    .or(`requester_id.eq.${currentUser},addressee_id.eq.${currentUser}`);

  if (!friends || friends.length === 0) {
    document.getElementById('friendsToAddList').innerHTML = '<p style="color:var(--muted); text-align:center; font-size:0.85rem;">Não tens amigos para adicionar.</p>';
    return;
  }

  const friendIds = friends.map(f => f.requester_id === currentUser ? f.addressee_id : f.requester_id).filter(id => !memberIds.includes(id));

  if (friendIds.length === 0) {
    document.getElementById('friendsToAddList').innerHTML = '<p style="color:var(--muted); text-align:center; font-size:0.85rem;">Todos os teus amigos já estão no grupo.</p>';
    return;
  }

  const { data: profiles } = await supabaseClient
    .from('profiles')
    .select('id, username, avatar_url')
    .in('id', friendIds);

  allFriends = profiles || [];
  renderFriendsToAdd(allFriends);
}

function closeAddMembers(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('addMembersModal').classList.remove('open');
}

function filterFriendsToAdd(query) {
  const q = query.trim().toLowerCase();
  if (!q) { renderFriendsToAdd(allFriends); return; }
  const filtered = allFriends.filter(f => (f.username || '').toLowerCase().includes(q));
  renderFriendsToAdd(filtered);
}

function renderFriendsToAdd(profiles) {
  const list = document.getElementById('friendsToAddList');
  if (profiles.length === 0) {
    list.innerHTML = '<p style="color:var(--muted); text-align:center; font-size:0.85rem;">Sem resultados.</p>';
    return;
  }
  
  list.innerHTML = profiles.map(p => {
    const avatar = p.avatar_url || '../assets/default-avatar.png';
    return `<div style="display:flex; align-items:center; gap:10px; padding:10px; background:rgba(255,255,255,0.04); border-radius:12px;">
      <img src="${escapeHtml(avatar)}" style="width:42px; height:42px; border-radius:50%; object-fit:cover;">
      <span style="flex:1; font-size:0.9rem; color:#fff;">${escapeHtml(p.username)}</span>
      <button onclick="addMemberToGroup('${p.id}', this)" style="background:var(--neon); border:none; color:#000; padding:6px 14px; border-radius:20px; font-weight:bold; font-size:0.8rem; cursor:pointer;">
        Adicionar
      </button>
    </div>`;
  }).join('');
}

async function addMemberToGroup(userId, btnElement) {
  btnElement.disabled = true;
  btnElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  
  const { error } = await supabaseClient
    .from('group_members')
    .insert([{ group_id: groupId, user_id: userId, role: 'member', status: 'active' }]);

  if (error) {
    if (error.code === '23505') {
      showToast('Já é membro.', 'error');
    } else {
      showToast('Erro ao adicionar.', 'error');
    }
    btnElement.disabled = false;
    btnElement.innerHTML = 'Adicionar';
    return;
  }

  showToast('Membro adicionado!', 'success');
  btnElement.style.background = 'var(--success)';
  btnElement.innerHTML = '<i class="fa-solid fa-check"></i>';
  
  groupData.members_count = (groupData.members_count || 0) + 1;
  document.getElementById('groupMembersHeader').textContent = `${groupData.members_count} membros`;
}