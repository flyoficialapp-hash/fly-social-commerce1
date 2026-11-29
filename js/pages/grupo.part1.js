/* =========================================
   FLY · CHAT DO GRUPO (v2.0)
   ========================================= */

let _gId = null;
let _uId = null;
let _uName = "Utilizador";
let _uAvatar = "../assets/default-avatar.png";
let _realtimeChannel = null;

// Inicialização
async function initGroupChat() {
  // 1. Pega o ID do grupo da URL
  const urlParams = new URLSearchParams(window.location.search);
  _gId = urlParams.get('id');
  if (!_gId) {
    if (typeof showToast === 'function') showToast('Grupo não encontrado.', 'error');
    return;
  }

  // 2. Pega o utilizador atual
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) return;
  _uId = session.user.id;

  // 3. Pega os dados do perfil
  const { data: profile } = await supabaseClient.from('profiles').select('username, avatar_url').eq('id', _uId).single();
  if (profile) {
    _uName = profile.username || 'Utilizador';
    _uAvatar = profile.avatar_url || '../assets/default-avatar.png';
  }

  // 4. Carrega info do grupo (nome, avatar)
  const { data: group } = await supabaseClient.from('groups').select('name, avatar_url').eq('id', _gId).single();
  if (group) {
    document.getElementById('groupNameHeader').innerText = group.name;
    if (group.avatar_url) {
      document.getElementById('groupAvatar').src = group.avatar_url;
    }
  }

  // 5. Carrega mensagens e ativa o Realtime
  await loadGroupMessages();
  setupGroupRealtime();
}

// Carregar Mensagens
async function loadGroupMessages() {
  const container = document.getElementById('messagesContainer');
  container.innerHTML = '<div class="empty-msg"><i class="fa-solid fa-spinner fa-spin"></i><p>A carregar mensagens...</p></div>';

  const { data: messages, error } = await supabaseClient
    .from('group_messages')
    .select('*')
    .eq('group_id', _gId)
    .order('created_at', { ascending: true });

  if (error) {
    container.innerHTML = '<div class="empty-msg"><i class="fa-solid fa-triangle-exclamation" style="color:var(--danger)"></i><p>Erro ao carregar mensagens.</p></div>';
    return;
  }

  container.innerHTML = '';
  if (messages.length === 0) {
    container.innerHTML = '<div class="empty-msg" id="emptyMsg"><i class="fa-solid fa-comments"></i><p>Sê o primeiro a falar!</p></div>';
    return;
  }

  messages.forEach(msg => renderMessageBubble(msg));
  scrollToBottom();
}

// Renderizar Mensagem na Tela
function renderMessageBubble(msg) {
  const container = document.getElementById('messagesContainer');
  const empty = document.getElementById('emptyMsg');
  if (empty) empty.remove();

  const isMe = msg.sender_id === _uId; // Assumindo que a coluna é sender_id
  const div = document.createElement('div');
  div.className = `msg-g ${isMe ? 'me' : 'them'}`;
  
  // Formatar hora
  const time = new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  let contentHtml = '';
  if (msg.media_url) {
    if (msg.media_type === 'video') {
      contentHtml = `<video src="${msg.media_url}" controls playsinline></video>`;
    } else {
      contentHtml = `<img src="${msg.media_url}" onclick="window.open('${msg.media_url}', '_blank')">`;
    }
  } else {
    contentHtml = escapeHtml(msg.content || '');
  }

  // Se não for eu, mostra o nome de quem enviou (se a tabela tiver a coluna sender_name)
  const senderName = !isMe ? `<div class="msg-g-sender">${escapeHtml(msg.sender_name || 'Membro')}</div>` : '';

  div.innerHTML = `
    ${senderName}
    <div class="msg-g-bubble">${contentHtml}</div>
    <div class="msg-g-time">${time}</div>
  `;
  container.appendChild(div);
  scrollToBottom();
}

function scrollToBottom() {
  const container = document.getElementById('messagesContainer');
  container.scrollTop = container.scrollHeight;
}

function escapeHtml(text) {
  if (!text) return '';
  return text.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// Enviar Mensagem de Texto
async function sendGroupMessage() {
  const input = document.getElementById('groupMessageInput');
  const text = input.value.trim();
  if (!text) return;

  input.value = ''; // Limpa o campo imediatamente

  const msgData = {
    group_id: _gId,
    sender_id: _uId,
    content: text,
    media_url: null,
    media_type: null
  };

  // 1. UI Otimista (Adiciona logo na tela para não parecer que travou)
  const fakeMsg = {
    ...msgData,
    created_at: new Date().toISOString(),
    sender_name: _uName
  };
  renderMessageBubble(fakeMsg);

  // 2. Envia para a Base de Dados
  const { error } = await supabaseClient.from('group_messages').insert([msgData]);
  
  if (error) {
    if (typeof showToast === 'function') showToast('Erro ao enviar: ' + error.message, 'error');
    console.error(error);
  }
}

// Enviar Mídia (Foto/Vídeo)
async function sendGroupMedia(event) {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = ''; // Limpa o input file

  if (typeof showToast === 'function') showToast('A carregar mídia...', 'success');

  const ext = file.name.split('.').pop();
  const fileName = `groups/${_gId}/${Date.now()}.${ext}`;
  const isVideo = file.type.startsWith('video/');

  // 1. Upload
  const { error: upErr } = await supabaseClient.storage.from('fly_bucket').upload(fileName, file);
  if (upErr) {
    if (typeof showToast === 'function') showToast('Erro no upload.', 'error');
    return;
  }

  const { data: pub } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);

  const msgData = {
    group_id: _gId,
    sender_id: _uId,
    content: null,
    media_url: pub.publicUrl,
    media_type: isVideo ? 'video' : 'image'
  };

  // 2. UI Otimista
  const fakeMsg = {
    ...msgData,
    created_at: new Date().toISOString(),
    sender_name: _uName
  };
  renderMessageBubble(fakeMsg);

  // 3. Envia para a Base de Dados
  const { error } = await supabaseClient.from('group_messages').insert([msgData]);
  if (error) {
    if (typeof showToast === 'function') showToast('Erro ao enviar mídia.', 'error');
  }
}

// Realtime (Para receber mensagens de outros utilizadores)
function setupGroupRealtime() {
  if (_realtimeChannel) supabaseClient.removeChannel(_realtimeChannel);

  _realtimeChannel = supabaseClient.channel('group_chat_' + _gId)
    .on('postgres_changes', { 
      event: 'INSERT', 
      schema: 'public', 
      table: 'group_messages',
      filter: `group_id=eq.${_gId}`
    }, payload => {
      const newMsg = payload.new;
      // Se a mensagem for minha, ignora porque a UI Otimista já a mostrou
      if (newMsg.sender_id === _uId) return;
      
      renderMessageBubble(newMsg);
    })
    .subscribe();
}

// Botão de Info (Apenas um toast por agora)
function showGroupInfo() {
  if (typeof showToast === 'function') showToast('Info do grupo em breve.', 'success');
}

// Iniciar
document.addEventListener('DOMContentLoaded', initGroupChat);