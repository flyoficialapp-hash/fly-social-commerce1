const MAX_IMAGE_MB = 15;
const MAX_VIDEO_MB = 50;
const MAX_FILE_MB = 50;
const PAGE_SIZE = 30;

let currentUser = null;
let sellerId = null;
let myAvatarUrl = 'default-avatar.png';
let otherAvatarUrl = 'default-avatar.png';
let myLanguage = 'pt';
let otherLanguage = 'pt';
let realtimeChannel = null;
let isSending = false;
let isUploading = false;
let typingTimeout = null;

let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;
let recordingTimer = null;

let recordedVideoBlob = null;
let recordedVideoType = null;

let isCancellingAudio = false;
let touchStartX = 0;
let touchStartY = 0;

// Variáveis de Resposta
let replyToMessage = null; 
let swipeStartX = 0;
let swipeCurrentRow = null;

let isBlockedByMe = false;
let isBlockedByThem = false;

let selectedMessageId = null;
let selectedMessageSender = null;
let selectedMessageContent = '';
let pressTimer = null;

let oldestMessageDate = null;
let hasMoreMessages = true;

// ✅ LISTA COMPLETA DE IDIOMAS
const LANGS = {
  'pt': 'Português', 'en': 'Inglês', 'es': 'Espanhol', 'fr': 'Francês', 'de': 'Alemão', 'it': 'Italiano',
  'ru': 'Russo', 'ja': 'Japonês', 'zh-CN': 'Chinês', 'ar': 'Árabe', 'sw': 'Suaíli', 'ko': 'Coreano',
  'nl': 'Holandês', 'tr': 'Turco', 'hi': 'Hindi', 'af': 'Africâner', 'sq': 'Albanês', 'am': 'Amárico',
  'az': 'Azerbaijano', 'eu': 'Basco', 'be': 'Bielorrusso', 'bn': 'Bengali', 'bs': 'Bósnio', 'bg': 'Búlgaro',
  'ca': 'Catalão', 'ceb': 'Cebuano', 'ny': 'Chichewa', 'hr': 'Croata', 'cs': 'Checo', 'da': 'Dinamarquês',
  'eo': 'Esperanto', 'et': 'Estónio', 'tl': 'Filipino', 'fi': 'Finlandês', 'ka': 'Georgiano', 'el': 'Grego',
  'gu': 'Gujarati', 'ht': 'Crioulo Haitiano', 'he': 'Hebraico', 'hu': 'Húngaro'
};

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function triggerFileUpload(acceptType) {
  const fileInput = document.getElementById('fileInput');
  fileInput.accept = acceptType;
  fileInput.click();
}

function updateKeyboardLanguage(langCode) {
  document.documentElement.lang = langCode;
  const input = document.getElementById('messageInput');
  if (input) input.setAttribute('lang', langCode);
}

function scrollToBottom(smooth = true, force = false) {
  const box = document.getElementById('chatMessages');
  if (!box) return;
  if (force || isScrolledToBottom()) {
    if (smooth) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
    else box.scrollTop = box.scrollHeight;
  }
}

function isScrolledToBottom() {
  const box = document.getElementById('chatMessages');
  if (!box) return true;
  return (box.scrollHeight - box.scrollTop - box.clientHeight) < 60;
}

function handleTyping() {
  if (!realtimeChannel) return;
  realtimeChannel.send({ type: 'broadcast', event: 'typing', payload: { user: currentUser } });
}

function startPressTimer(e, msgId, senderId, content) {
  if (!msgId) return;
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    selectedMessageId = msgId;
    selectedMessageSender = senderId;
    selectedMessageContent = content;
    
    const btnDelete = document.getElementById('btnDeleteOption');
    if (senderId !== currentUser) {
      btnDelete.style.display = 'none';
    } else {
      btnDelete.style.display = 'flex';
    }
    
    document.getElementById('messageOptionsOverlay').style.display = 'flex';
  }, 600);
}

function clearPressTimer() { clearTimeout(pressTimer); }

function closeMessageOptions(event) {
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('messageOptionsOverlay').style.display = 'none';
  selectedMessageId = null;
  selectedMessageSender = null;
  selectedMessageContent = '';
}

function prepareReplyFromOptions() {
  if (!selectedMessageId) return;
  const isSent = selectedMessageSender === currentUser;
  const senderName = isSent ? 'Tu' : (document.getElementById('chatSellerName').innerText.replace('Você', 'Tu').trim());
  setReplyTo(selectedMessageId, senderName, selectedMessageContent);
  closeMessageOptions();
}

function setupSwipeReply(row) {
  row.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return;
    swipeStartX = e.touches[0].clientX;
    swipeCurrentRow = row;
  }, { passive: true });

  row.addEventListener('touchmove', (e) => {
    if (!swipeCurrentRow) return;
    const deltaX = e.touches[0].clientX - swipeStartX;
    
    if (deltaX > 0 && deltaX < 80) {
      swipeCurrentRow.style.transform = `translateX(${deltaX}px)`;
      if (deltaX > 30) swipeCurrentRow.classList.add('swiping');
    }
  }, { passive: true });

  row.addEventListener('touchend', (e) => {
    if (!swipeCurrentRow) return;
    const deltaX = e.changedTouches[0].clientX - swipeStartX;
    
    if (deltaX > 50) {
      const msgId = swipeCurrentRow.id.replace('msg-', '');
      const msgText = swipeCurrentRow.querySelector('.message-content-text')?.innerText || 'Mídia';
      const isSent = swipeCurrentRow.classList.contains('sent');
      const senderName = isSent ? 'Tu' : (document.getElementById('chatSellerName').innerText.replace('Você', 'Tu').trim());
      
      setReplyTo(msgId, senderName, msgText);
    }
    
    swipeCurrentRow.style.transform = `translateX(0)`;
    swipeCurrentRow.classList.remove('swiping');
    swipeCurrentRow = null;
    swipeStartX = 0;
  });
}

function setReplyTo(msgId, senderName, content) {
  replyToMessage = { id: msgId, name: senderName, content: content };
  document.getElementById('replyPreviewName').innerText = senderName;
  document.getElementById('replyPreviewText').innerText = content;
  document.getElementById('replyPreviewContainer').style.display = 'flex';
  document.getElementById('messageInput').focus();
}

function cancelReply() {
  replyToMessage = null;
  document.getElementById('replyPreviewContainer').style.display = 'none';
}

async function confirmDeleteSingleMessage() {
  const msgIdToDelete = selectedMessageId;
  const msgSender = selectedMessageSender;
  
  if (!msgIdToDelete) return;

  if (msgSender !== currentUser) {
    showToast('Só podes apagar as tuas próprias mensagens.', 'error');
    closeMessageOptions();
    return;
  }

  closeMessageOptions();

  const { error } = await supabaseClient.rpc('delete_single_message', {
    message_id: msgIdToDelete
  });

  if (error) {
    showToast('Erro ao apagar a mensagem: ' + error.message, 'error');
  } else {
    showToast('Mensagem apagada.', 'success');
    const row = document.getElementById(`msg-${msgIdToDelete}`);
    if (row) row.remove();
  }
}

async function checkBlockStatus() {
  const { data: iBlocked } = await supabaseClient.from('blocked_users').select('id').eq('blocker_id', currentUser).eq('blocked_id', sellerId).maybeSingle();
  const { data: theyBlocked } = await supabaseClient.from('blocked_users').select('id').eq('blocker_id', sellerId).eq('blocked_id', currentUser).maybeSingle();
  
  if (iBlocked) {
    isBlockedByMe = true;
    document.getElementById('chatInputArea').style.display = 'none';
    document.getElementById('blockedWarning').style.display = 'block';
    document.getElementById('btnBlockUser').innerHTML = '<i class="fa-solid fa-check"></i> Desbloquear Utilizador';
    document.getElementById('btnBlockUser').classList.remove('danger');
    document.getElementById('btnBlockUser').style.color = 'var(--success)';
  } else if (theyBlocked) {
    isBlockedByThem = true;
    document.getElementById('chatInputArea').style.display = 'none';
    document.getElementById('blockedWarning').innerHTML = '<i class="fa-solid fa-ban"></i> Este utilizador bloqueou-te. Não podes enviar mensagens.';
    document.getElementById('blockedWarning').style.display = 'block';
    document.getElementById('btnBlockUser').style.display = 'none';
  }
}

async function blockUser() {
  if (isBlockedByMe) {
    if (!confirm('Desbloquear este utilizador?')) return;
    await supabaseClient.from('blocked_users').delete().eq('blocker_id', currentUser).eq('blocked_id', sellerId);
    showToast('Utilizador desbloqueado.', 'success');
    closeChatOptions();
    setTimeout(() => window.location.reload(), 1000);
  } else {
    if (!confirm('Tens a certeza que queres bloquear este utilizador? Não poderás enviar mensagens.')) return;
    await supabaseClient.from('blocked_users').insert([{ blocker_id: currentUser, blocked_id: sellerId }]);
    showToast('Utilizador bloqueado.', 'success');
    closeChatOptions();
    setTimeout(() => window.location.reload(), 1000);
  }
}

async function deleteEntireConversation() {
  if (!confirm('Tens a certeza que queres apagar TODAS as mensagens desta conversa?')) return;
  if (!confirm('AVISO: Esta ação é IRREVERSÍVEL. Confirmas a eliminação?')) return;
  
  document.getElementById('chatMessages').innerHTML = '';
  closeChatOptions();

  const { error } = await supabaseClient.rpc('delete_conversation', { user1_id: currentUser, user2_id: sellerId });

  if (error) { 
    showToast('Erro ao apagar no banco de dados: ' + error.message, 'error'); 
    setTimeout(() => loadMessages(), 1500);
  } else { 
    showToast('Conversa apagada.', 'success'); 
    showEmptyState();
  }
}

function toggleMuteChat() {
  let mutedChats = JSON.parse(localStorage.getItem('fly_muted_chats') || '[]');
  if (mutedChats.includes(sellerId)) {
    mutedChats = mutedChats.filter(id => id !== sellerId);
    showToast('Notificações ativadas.', 'success');
    document.getElementById('btnMuteChat').innerHTML = '<i class="fa-solid fa-bell-slash"></i> Silenciar Notificações';
  } else {
    mutedChats.push(sellerId);
    showToast('Conversa silenciada.', 'success');
    document.getElementById('btnMuteChat').innerHTML = '<i class="fa-solid fa-bell"></i> Ativar Notificações';
  }
  localStorage.setItem('fly_muted_chats', JSON.stringify(mutedChats));
}

function openChatOptions() { 
  const mutedChats = JSON.parse(localStorage.getItem('fly_muted_chats') || '[]');
  if (mutedChats.includes(sellerId)) document.getElementById('btnMuteChat').innerHTML = '<i class="fa-solid fa-bell"></i> Ativar Notificações';
  document.getElementById('chatOptionsOverlay').style.display = 'flex'; 
}

function closeChatOptions(event) { 
  if (event && event.target !== event.currentTarget) return;
  document.getElementById('chatOptionsOverlay').style.display = 'none'; 
}

async function startRecording(type) {
  if (isUploading || isRecording || isSending) return;
  if (isBlockedByMe || isBlockedByThem) { showToast('Não podes enviar mensagens.', 'error'); return; }
  
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showToast('O teu navegador não suporta gravação de media.', 'error'); return;
  }

  isRecording = true;
  isCancellingAudio = false;
  audioChunks = [];
  
  const statusEl = document.getElementById('recordingStatus');
  statusEl.classList.remove('cancel-active');
  document.getElementById('recordingText').innerText = type === 'video' ? 'A gravar vídeo...' : 'A gravar áudio...';
  document.getElementById('slideToCancelText').style.display = type === 'audio' ? 'block' : 'none';
  statusEl.style.display = 'flex';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ 
      audio: true, 
      video: type === 'video' ? { facingMode: 'user' } : false 
    });
    
    let mimeType = type === 'video' ? 'video/webm' : 'audio/webm';
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = type === 'video' ? 'video/mp4' : 'audio/mp4';
    }

    mediaRecorder = new MediaRecorder(stream, { mimeType: mimeType });

    mediaRecorder.ondataavailable = event => { if (event.data.size > 0) audioChunks.push(event.data); };
    mediaRecorder.onstop = async () => {
      const wasCancelled = isCancellingAudio;
      
      const blob = new Blob(audioChunks, { type: mimeType });
      const file = new File([blob], `record_${Date.now()}.${type === 'video' ? 'mp4' : 'webm'}`, { type: mimeType });
      
      stream.getTracks().forEach(track => track.stop());
      
      if (wasCancelled) {
        showToast('Gravação cancelada.', 'error');
        isRecording = false;
        return;
      }

      if (type === 'video') {
        recordedVideoBlob = file;
        recordedVideoType = mimeType;
        const url = URL.createObjectURL(file);
        document.getElementById('recordedVideoPreview').src = url;
        document.getElementById('videoPreviewOverlay').style.display = 'flex';
        isRecording = false;
        return;
      }
      
      await uploadRecordedMedia(file, type);
    };

    mediaRecorder.start();
    recordingTimer = setTimeout(() => { if (mediaRecorder && mediaRecorder.state === 'recording') stopRecording(); }, 30000);
  } catch (err) {
    isRecording = false;
    statusEl.style.display = 'none';
    
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      showToast('Permissão negada. Vai às definições do teu telemóvel.', 'error');
    } else {
      showToast('Erro ao gravar: ' + err.message, 'error');
    }
  }
}

function handleAudioSwipe(e) {
  if (!isRecording) return;
  const touch = e.touches[0];
  
  if (!touchStartX) {
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
    return;
  }

  const deltaX = touch.clientX - touchStartX;
  const deltaY = touch.clientY - touchStartY;

  if (deltaX < -50 || deltaY < -50) {
    isCancellingAudio = true;
    document.getElementById('recordingStatus').classList.add('cancel-active');
    document.getElementById('slideToCancelText').innerHTML = '<i class="fa-solid fa-xmark"></i> Solta para cancelar';
  } else {
    isCancellingAudio = false;
    document.getElementById('recordingStatus').classList.remove('cancel-active');
    document.getElementById('slideToCancelText').innerHTML = '<i class="fa-solid fa-chevron-left"></i> Desliza para cancelar';
  }
}

function cancelRecording() {
  if (isRecording) {
    isCancellingAudio = true;
    stopRecording();
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    clearTimeout(recordingTimer);
    document.getElementById('recordingStatus').style.display = 'none';
    document.getElementById('recordingStatus').classList.remove('cancel-active');
    touchStartX = 0; touchStartY = 0;
  }
}

function discardRecordedVideo() {
  document.getElementById('videoPreviewOverlay').style.display = 'none';
  document.getElementById('recordedVideoPreview').src = '';
  recordedVideoBlob = null;
  recordedVideoType = null;
  isRecording = false;
}

async function sendRecordedVideo() {
  if (!recordedVideoBlob) return;
  const file = recordedVideoBlob;
  const type = 'video';
  
  discardRecordedVideo();
  await uploadRecordedMedia(file, type);
}

async function uploadRecordedMedia(file, type) {
  const fileName = `chats/${currentUser}_${Date.now()}_rec.webm`;
  const chatBox = document.getElementById('chatMessages');
  
  const tempRow = document.createElement('div');
  tempRow.className = 'message-row sent';
  tempRow.innerHTML = `<div class="message"><i class="fa-solid fa-spinner fa-spin"></i> A enviar ${type}...</div>`;
  chatBox.appendChild(tempRow);
  scrollToBottom(false, true);
  isUploading = true;

  const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, file, { cacheControl: '3600', upsert: false, contentType: file.type });
  
  if (uploadError) {
    tempRow.remove(); isUploading = false; showToast('Erro no upload.', 'error'); return;
  }

  const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);
  const fileUrl = publicUrl.publicUrl;

  const { data: inserted, error: dbError } = await supabaseClient.from('messages').insert([{ sender_id: currentUser, receiver_id: sellerId, content: '', file_url: fileUrl, file_type: file.type, is_read: false }]).select().single();
  tempRow.remove(); isUploading = false;

  if (dbError) { showToast('Upload feito mas falhou gravar. A RLS pode ter bloqueado.', 'error'); return; }
  appendMessage(inserted, false);
  showToast('Enviado! ✅', 'success');
}

async function initChat() {
  const urlParams = new URLSearchParams(window.location.search);
  sellerId = urlParams.get('seller_id');
  if (!sellerId) { window.location.href = 'chat.html'; return; }

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  const { data: me } = await supabaseClient.from('profiles').select('avatar_url, language').eq('id', currentUser).single();
  if (me) {
    if (me.avatar_url) myAvatarUrl = me.avatar_url;
    if (me.language) { myLanguage = me.language; updateKeyboardLanguage(myLanguage); }
  }

  const { data: other } = await supabaseClient.from('profiles').select('username, avatar_url, language, message_privacy, hide_online_status').eq('id', sellerId).single();
  if (other) {
    if (other.avatar_url) otherAvatarUrl = other.avatar_url;
    if (other.language) otherLanguage = other.language;
    
    document.getElementById('chatSellerName').innerHTML = `${currentUser === sellerId ? 'Você' : other.username} <i class="fa-solid fa-circle-check" style="color: var(--neon); font-size: 0.8rem;"></i>`;
    document.getElementById('chatAvatar').src = otherAvatarUrl;

    if (other.hide_online_status) {
      const statusEl = document.querySelector('.chat-status');
      statusEl.innerHTML = '<i class="fa-solid fa-circle" style="font-size:0.5rem; color:var(--text-muted);"></i> Offline';
      statusEl.style.color = 'var(--text-muted)';
      const dot = document.querySelector('.chat-status .dot');
      if (dot) dot.style.display = 'none';
    }
  }

  await checkBlockStatus();

  if (!isBlockedByMe && !isBlockedByThem && other) {
    if (other.message_privacy === 'ninguem') {
      isBlockedByThem = true;
      document.getElementById('chatInputArea').style.display = 'none';
      document.getElementById('blockedWarning').innerHTML = '<i class="fa-solid fa-lock"></i> Este utilizador não aceita mensagens.';
      document.getElementById('blockedWarning').style.display = 'block';
    } else if (other.message_privacy === 'amigos') {
      const { data: friendship } = await supabaseClient.from('friendships').select('id').eq('status', 'aceite').or(`and(requester_id.eq.${currentUser},addressee_id.eq.${sellerId}),and(requester_id.eq.${sellerId},addressee_id.eq.${currentUser})`).maybeSingle();
      
      if (!friendship) {
        isBlockedByThem = true;
        document.getElementById('chatInputArea').style.display = 'none';
        document.getElementById('blockedWarning').innerHTML = '<i class="fa-solid fa-lock"></i> Este utilizador só aceita mensagens de amigos.';
        document.getElementById('blockedWarning').style.display = 'block';
      }
    }
  }

  await loadMessages();
  subscribeToRealtime();
  markAsRead();

  document.getElementById('messageInput').addEventListener('focus', () => { setTimeout(() => scrollToBottom(false, true), 300); });
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', () => { setTimeout(() => scrollToBottom(false, true), 100); }); }
  window.addEventListener('beforeunload', () => { if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') markAsRead(); });
}

async function loadMessages(isLoadMore = false) {
  const chatBox = document.getElementById('chatMessages');
  const btnLoadMore = document.getElementById('btnLoadMoreMessages');

  if (!isLoadMore) {
    chatBox.innerHTML = '';
    oldestMessageDate = null;
    hasMoreMessages = true;
    btnLoadMore.style.display = 'none';
  } else {
    btnLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  }

  let query = supabaseClient.from('messages')
    .select('*')
    .or(`and(sender_id.eq.${currentUser},receiver_id.eq.${sellerId}),and(sender_id.eq.${sellerId},receiver_id.eq.${currentUser})`)
    .order('created_at', { ascending: false })
    .limit(PAGE_SIZE);

  if (isLoadMore && oldestMessageDate) {
    query = query.lt('created_at', oldestMessageDate);
  }

  const { data: messages, error } = await query;
  
  if (error) { showToast('Erro ao carregar mensagens.', 'error'); return; }
  
  if (!messages || messages.length === 0) { 
    if (!isLoadMore) showEmptyState(); 
    hasMoreMessages = false;
    btnLoadMore.style.display = 'none';
    return; 
  }

  oldestMessageDate = messages[messages.length - 1].created_at;
  hasMoreMessages = messages.length === PAGE_SIZE;

  const sortedMessages = messages.reverse();

  if (isLoadMore) {
    const scrollPosBefore = chatBox.scrollHeight;
    for (const msg of sortedMessages) await appendMessage(msg, true);
    chatBox.scrollTop = chatBox.scrollHeight - scrollPosBefore;
    btnLoadMore.innerHTML = '<i class="fa-solid fa-arrow-up"></i> Carregar anteriores';
  } else {
    for (const msg of sortedMessages) await appendMessage(msg, false);
    setTimeout(() => scrollToBottom(false, true), 150);
  }

  btnLoadMore.style.display = hasMoreMessages ? 'block' : 'none';
  await markAsRead();
}

function showEmptyState() {
  const chatBox = document.getElementById('chatMessages');
  chatBox.innerHTML = `<div class="empty-state"><i class="fa-regular fa-comments"></i><h3>Ainda não há mensagens</h3><p>Diz olá! 👋</p></div>`;
}

async function markAsRead() {
  if (document.visibilityState !== 'visible') return;
  await supabaseClient.from('messages').update({ is_read: true }).eq('receiver_id', currentUser).eq('sender_id', sellerId).eq('is_read', false);
}

async function appendMessage(msg, isPrepend = false, isTemp = false) {
  const chatBox = document.getElementById('chatMessages');
  const emptyState = chatBox.querySelector('.empty-state');
  if (emptyState) chatBox.innerHTML = '';
  if (msg.id && document.getElementById(`msg-${msg.id}`)) return;

  const isSent = msg.sender_id === currentUser;
  const dateObj = msg.created_at ? new Date(msg.created_at) : new Date();
  const time = dateObj.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });

  const row = document.createElement('div');
  row.className = `message-row ${isSent ? 'sent' : 'received'}`;
  row.id = `msg-${msg.id || 'temp-' + Date.now()}`;
  
  setupSwipeReply(row);
  
  if (!isTemp) {
    row.onmousedown = (e) => startPressTimer(e, msg.id, msg.sender_id, msg.content);
    row.onmouseup = clearPressTimer;
    row.onmouseleave = clearPressTimer;
    row.ontouchstart = (e) => startPressTimer(e, msg.id, msg.sender_id, msg.content);
    row.ontouchend = clearPressTimer;
  }

  let contentHtml = '';
  if (msg.file_url) {
    const safeUrl = escapeHtml(msg.file_url);
    const type = msg.file_type || '';
    if (type.startsWith('image/')) { 
      contentHtml = `<img src="${safeUrl}" class="message-image" onclick="window.open(this.src, '_blank')" alt="Imagem">`; 
    } else if (type.startsWith('video/')) { 
      contentHtml = `<video src="${safeUrl}" controls playsinline preload="metadata" class="message-video"></video>`; 
    } else if (type.startsWith('audio/')) { 
      contentHtml = `<audio src="${safeUrl}" controls class="message-audio"></audio>`; 
    } else {
      const fileExt = type.split('/')[1] ? type.split('/')[1].toUpperCase() : 'FICHEIRO';
      contentHtml = `
        <a href="${safeUrl}" target="_blank" download class="file-attachment-card">
          <i class="fa-solid fa-file-arrow-down"></i>
          <div class="file-attachment-info">
            <span class="file-attachment-name">Documento Anexado</span>
            <span class="file-attachment-size">Formato: ${fileExt}</span>
          </div>
        </a>
      `;
    }
  }

  const safeText = escapeHtml(msg.content || '');
  let textHtml = safeText ? `<div class="message-content-text">${safeText}</div>` : '';
  const shouldTranslate = !isSent && myLanguage !== otherLanguage && msg.content && msg.content.trim().length > 0;

  if (shouldTranslate) {
    textHtml = `<div class="translated-tag" id="tag-${row.id}"><i class="fa-solid fa-spinner fa-spin"></i> A traduzir...</div><div class="translated-text" id="text-${row.id}">${safeText}</div>`;
  }

  let receiptHtml = '';
  if (isSent && !isTemp) {
    receiptHtml = msg.is_read ? '<i class="fa-solid fa-check-double read-receipt"></i>' : '<i class="fa-solid fa-check read-receipt" style="color: rgba(255,255,255,0.5);"></i>';
  } else if (isTemp) {
    receiptHtml = '<i class="fa-solid fa-clock" style="color: rgba(255,255,255,0.5); font-size: 0.75rem;"></i>';
  }

  const swipeIcon = `<i class="fa-solid fa-reply swipe-reply-icon"></i>`;

  row.innerHTML = `
    ${swipeIcon}
    ${!isSent ? `<img src="${escapeHtml(otherAvatarUrl)}" class="msg-avatar" alt="">` : ''}
    <div class="message">
      ${contentHtml}
      ${textHtml}
      <div class="message-footer">
        <span class="message-time">${time}</span>
        ${receiptHtml}
      </div>
    </div>
  `;

  if (isPrepend) {
    chatBox.insertBefore(row, chatBox.children[1] || chatBox.firstChild);
  } else {
    chatBox.appendChild(row);
    scrollToBottom(false);
  }

  if (shouldTranslate) { translateMessage(msg.content, otherLanguage, myLanguage, row.id); }
}

async function translateMessage(text, source, target, rowId) {
  try {
    const { data, error } = await supabaseClient.functions.invoke('translate-message', { body: { text, source, target } });
    const tag = document.getElementById(`tag-${rowId}`);
    const textDiv = document.getElementById(`text-${rowId}`);
    
    if (error || !data || data.error) { 
      if (tag) tag.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Falha na tradução`; 
      if (textDiv) textDiv.innerText = text; 
      return; 
    }
    if (tag) tag.innerHTML = `<i class="fa-solid fa-language"></i> Traduzido de ${LANGS[source] || source}`;
    if (textDiv) textDiv.innerText = data.translated || text;
  } catch (err) { 
    const tag = document.getElementById(`tag-${rowId}`); 
    if (tag) tag.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Erro`; 
  }
}

async function sendMessage() {
  if (isSending) return;
  if (isBlockedByMe || isBlockedByThem) { showToast('Não podes enviar mensagens.', 'error'); return; }
  
  const input = document.getElementById('messageInput');
  let text = input.value.trim();
  if (!text) return;
  
  const currentReply = replyToMessage;
  cancelReply();
  
  let finalContent = text;
  if (currentReply) {
    finalContent = `> ${currentReply.name}: ${currentReply.content}\n\n${text}`;
  }
  
  isSending = true; 
  input.value = '';
  
  const tempId = 'temp-' + Date.now();
  
  appendMessage({
    id: tempId,
    sender_id: currentUser,
    receiver_id: sellerId,
    content: finalContent,
    created_at: new Date().toISOString(),
    is_read: false
  }, false, true);

  try {
    const { data: inserted, error } = await supabaseClient.from('messages').insert([{ sender_id: currentUser, receiver_id: sellerId, content: finalContent, is_read: false }]).select().single();
    
    if (error) throw error;
    
    const tempRow = document.getElementById(`msg-${tempId}`);
    if (tempRow) tempRow.remove();
    
    appendMessage(inserted, false, false);
  } catch (err) {
    const tempRow = document.getElementById(`msg-${tempId}`);
    if (tempRow) {
      const footer = tempRow.querySelector('.message-footer');
      const timeSpan = footer.querySelector('.message-time');
      
      // ✅ Tratamento do erro da RLS (Bloqueio de mensagem)
      if (err.message.includes('violates row-level security policy')) {
        timeSpan.innerHTML = `<i class="fa-solid fa-ban"></i> Bloqueado`;
        showToast('Não podes enviar mensagem. O utilizador bloqueou-te ou a privacidade não permite.', 'error');
      } else {
        timeSpan.innerHTML = `<i class="fa-solid fa-circle-exclamation msg-error" onclick="retryMessage('${tempId}', \`${text.replace(/`/g, '\\`')}\`, ${JSON.stringify(currentReply).replace(/"/g, '&quot;')})"></i> Falhou`;
        showToast('Falha ao enviar. Tenta novamente.', 'error');
      }
      timeSpan.style.color = 'var(--danger)';
      timeSpan.style.fontWeight = 'bold';
    }
  } finally {
    isSending = false; 
  }
}

async function retryMessage(tempId, text, replyData) {
  const tempRow = document.getElementById(`msg-${tempId}`);
  if (tempRow) tempRow.remove();
  
  const input = document.getElementById('messageInput');
  input.value = text;
  
  if (replyData) setReplyTo(replyData.id, replyData.name, replyData.content);
  
  await sendMessage();
}

async function uploadMedia(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (isUploading) { showToast('Já tens um ficheiro a enviar...', 'error'); event.target.value = ''; return; }
  if (isBlockedByMe || isBlockedByThem) { showToast('Não podes enviar mensagens.', 'error'); event.target.value = ''; return; }
  
  const isImage = file.type.startsWith('image/');
  const isVideo = file.type.startsWith('video/');
  const sizeMB = file.size / 1024 / 1024;
  const limitMB = isVideo ? MAX_VIDEO_MB : (isImage ? MAX_IMAGE_MB : MAX_FILE_MB);
  
  if (sizeMB > limitMB) { showToast(`Ficheiro muito grande (${sizeMB.toFixed(2)}MB). Máx: ${limitMB}MB.`, 'error'); event.target.value = ''; return; }

  let fileExt = file.name.split('.').pop().toLowerCase();
  if (!fileExt || fileExt.length > 5) fileExt = isVideo ? 'mp4' : (isImage ? 'jpg' : 'file');

  const fileName = `chats/${currentUser}_${Date.now()}.${fileExt}`;
  const chatBox = document.getElementById('chatMessages');
  
  const tempRow = document.createElement('div');
  tempRow.className = 'message-row sent';
  tempRow.innerHTML = `<div class="message"><i class="fa-solid fa-spinner fa-spin"></i> A enviar...</div>`;
  chatBox.appendChild(tempRow);
  scrollToBottom(false, true);
  isUploading = true;

  const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, file, { cacheControl: '3600', upsert: false, contentType: file.type });
  
  if (uploadError) {
    tempRow.remove(); isUploading = false; event.target.value = ''; showToast('Erro no upload.', 'error'); return;
  }

  const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName);
  const fileUrl = publicUrl.publicUrl;

  const { data: inserted, error: dbError } = await supabaseClient.from('messages').insert([{ sender_id: currentUser, receiver_id: sellerId, content: '', file_url: fileUrl, file_type: file.type, is_read: false }]).select().single();
  tempRow.remove(); isUploading = false; event.target.value = '';

  if (dbError) { showToast('Upload feito mas falhou gravar.', 'error'); return; }
  appendMessage(inserted, false, false);
  showToast('Enviado! ✅', 'success');
}

async function startCall(type) {
  if (!currentUser || !sellerId) return;
  if (isBlockedByMe || isBlockedByThem) { showToast('Não podes ligar para este utilizador.', 'error'); return; }
  const { data: call, error } = await supabaseClient.from('calls').insert([{ caller_id: currentUser, receiver_id: sellerId, type, status: 'ringing' }]).select().single();
  if (error || !call) { showToast('Não foi possível iniciar a chamada.', 'error'); return; }
  window.location.href = `chamada.html?user_id=${sellerId}&type=${type}&call_id=${call.id}&role=caller`;
}

function handleKeyPress(e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }

function subscribeToRealtime() {
  realtimeChannel = supabaseClient.channel('chat-room-' + currentUser + '-' + sellerId)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
      const newMsg = payload.new;
      const isThisConversation = (newMsg.sender_id === sellerId && newMsg.receiver_id === currentUser) || (newMsg.sender_id === currentUser && newMsg.receiver_id === sellerId);
      if (!isThisConversation) return;
      if (newMsg.sender_id === currentUser) return;
      if (document.getElementById(`msg-${newMsg.id}`)) return;
      appendMessage(newMsg, false, false);
      markAsRead();
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) => {
      const deletedMsg = payload.old;
      const row = document.getElementById(`msg-${deletedMsg.id}`);
      if (row) row.remove();
    })
    .on('broadcast', { event: 'typing' }, (payload) => {
      if (payload.payload.user === sellerId) {
        const typingIndicator = document.getElementById('typingIndicator');
        typingIndicator.style.display = 'flex';
        clearTimeout(typingTimeout);
        typingTimeout = setTimeout(() => { typingIndicator.style.display = 'none'; }, 3000);
      }
    })
    .subscribe();
}

initChat();