let currentUser = null;
let hostId = null;
let liveId = null;
let role = 'viewer';
let peer = null;
let currentCall = null;
let localStream = null;
let facingMode = 'user';
let realtimeChannel = null;

const urlParams = new URLSearchParams(window.location.search);
hostId = urlParams.get('host');
role = urlParams.get('role') || 'viewer';

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

async function initLive() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  const { data: profile } = await supabaseClient.from('profiles').select('username, avatar_url').eq('id', hostId).single();
  if (profile) {
    document.getElementById('hostName').innerText = profile.username;
    if (profile.avatar_url) document.getElementById('hostAvatar').src = profile.avatar_url;
  }

  if (role === 'host') {
    const { data: live, error } = await supabaseClient.from('lives').insert([{ host_id: currentUser, title: 'Live de ' + (profile ? profile.username : 'User'), status: 'active' }]).select().single();
    if (error) { showToast('Erro ao iniciar a live. Verifica se a tabela existe.', 'error'); return; }
    liveId = live.id;
    
    document.getElementById('waitingText').innerText = "A ligar a câmara...";
    await startCamera();
    startHostPeer();
    
    document.getElementById('hostControls').style.display = 'flex';
    document.getElementById('viewerControls').style.display = 'none';
    document.getElementById('btnClose').style.display = 'none';
  } else {
    document.getElementById('waitingScreen').style.display = 'flex';
    document.getElementById('waitingText').innerText = "A ligar à transmissão...";
    const { data: live } = await supabaseClient.from('lives').select('id').eq('host_id', hostId).eq('status', 'active').maybeSingle();
    if (live) liveId = live.id;
    startViewerPeer();
    document.getElementById('hostControls').style.display = 'none';
    document.getElementById('viewerControls').style.display = 'flex';
    document.getElementById('btnClose').style.display = 'block';
  }
  setupRealtimeChat();
}

async function startCamera() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facingMode, width: { ideal: 720 }, height: { ideal: 1280 } },
      audio: true
    });
    const localVideo = document.getElementById('localVideo');
    localVideo.srcObject = localStream;
    localVideo.style.display = 'block';
    document.getElementById('waitingScreen').style.display = 'none';
  } catch (err) {
    showToast('Erro ao aceder à câmara. Usa HTTPS.', 'error');
  }
}

function startHostPeer() {
  peer = new Peer('host_' + currentUser, {
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }] }
  });
  peer.on('open', () => { console.log('Host Peer Aberto'); });
  peer.on('call', (call) => {
    call.answer(localStream);
    call.on('stream', (remoteStream) => { /* Host ignora stream de volta */ });
  });
}

async function switchCamera() {
  if (!localStream) return;
  facingMode = facingMode === 'user' ? 'environment' : 'user';
  localStream.getVideoTracks().forEach(t => t.stop());
  await startCamera();
}

function startViewerPeer() {
  peer = new Peer(null, {
    config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }] }
  });
  peer.on('open', () => {
    currentCall = peer.call('host_' + hostId, new MediaStream());
    currentCall.on('stream', (remoteStream) => {
      const remoteVideo = document.getElementById('remoteVideo');
      remoteVideo.srcObject = remoteStream;
      remoteVideo.play();
      document.getElementById('waitingScreen').style.display = 'none';
    });
    currentCall.on('close', () => endLive());
  });
  peer.on('error', (err) => {
    if (err.type === 'peer-unavailable') {
      showToast('A live já terminou.', 'error');
      setTimeout(endLive, 2000);
    }
  });
}

function setupRealtimeChat() {
  if (!liveId) return;
  realtimeChannel = supabaseClient.channel('live-chat-' + liveId)
    .on('broadcast', { event: 'comment' }, (payload) => { addCommentToUI(payload.payload.user, payload.payload.text); })
    .subscribe();
}

function sendComment() {
  const input = document.getElementById('liveCommentInput');
  const text = input.value.trim();
  if (!text || !realtimeChannel) return;
  input.value = '';
  supabaseClient.from('profiles').select('username').eq('id', currentUser).single().then(({ data }) => {
    const username = data ? data.username : 'Utilizador';
    realtimeChannel.send({ type: 'broadcast', event: 'comment', payload: { user: username, text: text } });
    addCommentToUI(username, text);
  });
}
function handleComment(e) { if (e.key === 'Enter') sendComment(); }
function addCommentToUI(user, text) {
  const box = document.getElementById('commentsBox');
  const bubble = document.createElement('div');
  bubble.className = 'comment-bubble';
  bubble.innerHTML = `<strong>${escapeHtml(user)}</strong> ${escapeHtml(text)}`;
  box.appendChild(bubble);
  box.scrollTop = box.scrollHeight;
}
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

async function endLive() {
  if (role === 'host' && liveId) await supabaseClient.from('lives').update({ status: 'ended' }).eq('id', liveId);
  if (currentCall) currentCall.close();
  if (peer) peer.destroy();
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  if (realtimeChannel) await supabaseClient.removeChannel(realtimeChannel);
  window.location.href = 'home.html';
}

initLive();