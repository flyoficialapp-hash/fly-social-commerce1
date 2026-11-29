let localStream = null;
let currentUser = null;
let targetUserId = null;
let callType = 'video';
let callId = null;
let role = 'caller';
let peer = null;
let currentCall = null;
let facingMode = 'user';
let isMuted = false;
let isVideoOn = true;
let callTimerInterval = null;
let secondsElapsed = 0;
let timerStarted = false;
let callRealtimeChannel = null;
let callTimeout = null;

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function startTimer(elementId) {
  if (timerStarted) return;
  timerStarted = true;
  clearInterval(callTimerInterval);
  secondsElapsed = 0;
  document.getElementById(elementId).innerText = "00:00";
  callTimerInterval = setInterval(() => {
    secondsElapsed++;
    document.getElementById(elementId).innerText = formatTime(secondsElapsed);
  }, 1000);
}

async function initCall() {
  const urlParams = new URLSearchParams(window.location.search);
  targetUserId = urlParams.get('user_id');
  callType = urlParams.get('type') || 'video';
  callId = urlParams.get('call_id');
  role = urlParams.get('role') || 'caller';

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  const { data: profile } = await supabaseClient.from('profiles').select('username, avatar_url').eq('id', targetUserId).single();
  const avatarUrl = profile && profile.avatar_url ? profile.avatar_url : 'default-avatar.png';
  const userName = profile ? profile.username : 'Utilizador FLY';

  if (callType === 'audio') {
    document.getElementById('voiceUI').style.display = 'flex';
    document.getElementById('videoUI').style.display = 'none';
    document.getElementById('voiceName').innerHTML = `${userName} <i class="fa-solid fa-circle-check" style="color: var(--neon); font-size: 1rem;"></i>`;
    document.getElementById('voiceAvatar').src = avatarUrl;
  } else {
    document.getElementById('voiceUI').style.display = 'none';
    document.getElementById('videoUI').style.display = 'flex';
    document.getElementById('remoteVideoAvatar').src = avatarUrl;
  }

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: callType === 'video' ? { facingMode: facingMode } : false,
      audio: true
    });
    if (callType === 'video') {
      document.getElementById('localVideo').srcObject = localStream;
      document.getElementById('localVideo').style.display = 'block';
      document.getElementById('localVideoPlaceholder').style.display = 'none';
    }
  } catch (err) {
    console.error("Erro getUserMedia:", err);
    showToast("Não foi possível aceder à câmara/microfone.", 'error');
    if (callType === 'video') document.getElementById('localVideoPlaceholder').innerHTML = '<i class="fa-solid fa-video-slash"></i>';
    return;
  }

  // Inicializa o PeerJS
  peer = new Peer(currentUser, {
    debug: 2,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
      ]
    }
  });

  peer.on('open', async (id) => {
    console.log("PeerJS ligado com ID:", id);
    
    if (role === 'caller') {
      document.getElementById(callType === 'video' ? 'videoTimer' : 'voiceTimer').innerText = "A chamar...";
      // O Caller agora espera que o Receiver aceite!
      listenForCallAccepted();
      
      // Timeout de 30 segundos se ninguém atender
      callTimeout = setTimeout(async () => {
        showToast("Ninguém atendeu a chamada.", "error");
        await supabaseClient.from('calls').update({ status: 'ended' }).eq('id', callId);
        endCall();
      }, 30000);

    } else {
      // O Receiver já atualizou o estado para 'accepted' no calls.js, 
      // então só precisa avisar que está pronto para receber o stream.
      document.getElementById(callType === 'video' ? 'videoTimer' : 'voiceTimer').innerText = "Conectado!";
      // Se a chamada já estiver aceite, pode começar a contar tempo
      startTimer(callType === 'video' ? 'videoTimer' : 'voiceTimer');
    }
  });

  // Ambos escutam por chamadas PeerJS
  peer.on('call', (call) => {
    if (localStream) call.answer(localStream);
    currentCall = call;
    setupCallEvents(currentCall);
    startTimer(callType === 'video' ? 'videoTimer' : 'voiceTimer');
    if (callTimeout) clearTimeout(callTimeout);
  });
  
  peer.on('error', (err) => {
    console.error("Erro PeerJS:", err);
    showToast("Erro na ligação. Verifica a tua internet.", "error");
  });
}

// ✅ O Caller fica a ouvir o banco de dados até o Receiver aceitar
function listenForCallAccepted() {
  callRealtimeChannel = supabaseClient.channel('call-status-' + callId)
    .on('postgres_changes', 
      { event: 'UPDATE', schema: 'public', table: 'calls', filter: `id=eq.${callId}` }, 
      async (payload) => {
        if (payload.new.status === 'accepted') {
          if (callTimeout) clearTimeout(callTimeout);
          if (localStream) {
            currentCall = peer.call(targetUserId, localStream);
            setupCallEvents(currentCall);
          }
          await supabaseClient.removeChannel(callRealtimeChannel);
        } else if (payload.new.status === 'declined' || payload.new.status === 'ended') {
          showToast("Chamada recusada ou terminada.", "error");
          setTimeout(endCall, 1000);
        }
      }
    ).subscribe();
}

function setupCallEvents(call) {
  if (!call) return;
  call.on('stream', (remoteStream) => {
    if (callType === 'video') {
      const remoteVideo = document.getElementById('remoteVideo');
      remoteVideo.srcObject = remoteStream;
      remoteVideo.style.display = 'block';
      document.getElementById('remotePlaceholder').style.display = 'none';
    } else {
      const audio = new Audio();
      audio.srcObject = remoteStream;
      audio.play();
    }
    startTimer(callType === 'video' ? 'videoTimer' : 'voiceTimer');
  });
  call.on('close', () => { endCall(); });
  call.on('error', (err) => { console.error("Erro na chamada:", err); });
}

function toggleMute() {
  if (!localStream) return;
  const audioTrack = localStream.getAudioTracks()[0];
  isMuted = !isMuted;
  audioTrack.enabled = !isMuted;
  document.getElementById('btnMuteVoice')?.classList.toggle('active', isMuted);
  document.getElementById('btnMuteVideo')?.classList.toggle('active', isMuted);
}

function toggleVideo() {
  if (!localStream) return;
  const videoTrack = localStream.getVideoTracks()[0];
  if (!videoTrack) return;
  isVideoOn = !isVideoOn;
  videoTrack.enabled = isVideoOn;
  document.getElementById('localVideo').style.display = isVideoOn ? 'block' : 'none';
  document.getElementById('localVideoPlaceholder').style.display = isVideoOn ? 'none' : 'flex';
  document.getElementById('btnVideoCam').classList.toggle('active', isVideoOn);
}

async function switchCamera() {
  if (!localStream || callType !== 'video') return;
  showToast('A trocar de câmara...', 'success');
  localStream.getVideoTracks().forEach(track => track.stop());
  facingMode = facingMode === 'user' ? 'environment' : 'user';

  try {
    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facingMode } }, audio: false
    });
    const newVideoTrack = newStream.getVideoTracks()[0];

    if (currentCall && currentCall.peerConnection) {
      const senders = currentCall.peerConnection.getSenders();
      const videoSender = senders.find(s => s.track && s.track.kind === 'video');
      if (videoSender) await videoSender.replaceTrack(newVideoTrack);
    }

    const oldVideoTrack = localStream.getVideoTracks()[0];
    if (oldVideoTrack) localStream.removeTrack(oldVideoTrack);
    localStream.addTrack(newVideoTrack);
    document.getElementById('localVideo').srcObject = localStream;
  } catch (err) {
    showToast('Não foi possível inverter a câmara.', 'error');
    facingMode = facingMode === 'user' ? 'environment' : 'user';
  }
}

async function endCall() {
  if (callRealtimeChannel) await supabaseClient.removeChannel(callRealtimeChannel);
  if (callTimeout) clearTimeout(callTimeout);
  if (currentCall) currentCall.close();
  if (peer) peer.destroy();
  if (localStream) localStream.getTracks().forEach(track => track.stop());
  clearInterval(callTimerInterval);
  
  if (callId) await supabaseClient.from('calls').update({ status: 'ended' }).eq('id', callId);
  window.location.href = `conversa.html?seller_id=${targetUserId}`;
}

initCall();