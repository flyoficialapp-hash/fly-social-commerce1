/* ═══════════════════════════════════════════════
   FLY · LIVE & BATTLE v2.0
   ═══════════════════════════════════════════════ */

let currentUser = null;
let hostId = null;
let liveId = null;
let role = 'viewer';
let peer = null;
let currentCall = null;
let localStream = null;
let facingMode = 'user';
let realtimeChannel = null;

// Battle state
let currentBattle = null;
let battleTimerInterval = null;
let battleVotesChannel = null;
let battleVotesA = 0;
let battleVotesB = 0;
let hasVotedInBattle = false;
let battlePeerA = null;
let battlePeerB = null;
let battleCallA = null;
let battleCallB = null;

const urlParams = new URLSearchParams(window.location.search);
hostId = urlParams.get('host');
role = urlParams.get('role') || 'viewer';
const battleIdParam = urlParams.get('battle_id');
const roleBattleParam = urlParams.get('battle_role'); // 'host_a', 'host_b', 'viewer'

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

// ═══════════════════════════════════════════════
// INIT PRINCIPAL
// ═══════════════════════════════════════════════
async function initLive() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  // Se está a vir de uma batalha (URL params)
  if (battleIdParam && roleBattleParam) {
    await entrarModoBatalha(battleIdParam, roleBattleParam);
    return;
  }

  // Se é host sem parâmetros → mostra ecrã de escolha
  if (role === 'host' && !hostId) {
    hostId = currentUser;
    document.getElementById('choiceScreen').style.display = 'flex';
    return;
  }

  // Se é host de live normal (tem host=currentUser) → mostra escolha
  if (role === 'host') {
    hostId = currentUser;
    document.getElementById('choiceScreen').style.display = 'flex';
    return;
  }

  // Se é viewer de uma live existente → live normal
  if (role === 'viewer' && hostId) {
    await iniciarLiveNormalViewer();
    return;
  }

  // Fallback: mostra ecrã de escolha
  document.getElementById('choiceScreen').style.display = 'flex';
}

// ═══════════════════════════════════════════════
// MENU DE ESCOLHA
// ═══════════════════════════════════════════════
function abrirBattleMenu() {
  document.getElementById('choiceScreen').style.display = 'none';
  document.getElementById('battleMenuScreen').style.display = 'flex';
}

function mostrarEntrarBatalha() {
  document.getElementById('battleMenuScreen').style.display = 'none';
  document.getElementById('joinCodeScreen').style.display = 'flex';
  setTimeout(() => document.getElementById('battleCodeInput').focus(), 100);
}

function voltarAoMenuBatalha() {
  document.getElementById('joinCodeScreen').style.display = 'none';
  document.getElementById('battleMenuScreen').style.display = 'flex';
}

// ═══════════════════════════════════════════════
// CRIAR BATALHA (HOST A)
// ═══════════════════════════════════════════════
async function criarBatalha() {
  const { data, error } = await supabaseClient.rpc('create_battle', { battle_title: 'Batalha FLY' });
  if (error) { showToast('Erro: ' + error.message, 'error'); return; }

  currentBattle = data;
  document.getElementById('battleMenuScreen').style.display = 'none';
  document.getElementById('battleWaitScreen').style.display = 'flex';
  document.getElementById('displayBattleCode').innerText = data.battle_code;

  // Iniciar câmara para host A
  await startCamera();
  document.getElementById('liveScreen').style.display = 'block';
  document.getElementById('waitingScreen').style.display = 'flex';
  document.getElementById('waitingText').innerText = 'A preparar a batalha...';

  // Criar Peer para Host A
  iniciarPeerBatalha('host_a', data.id);

  // Escutar entrada do oponente via Realtime
  supabaseClient.channel('battle-' + data.id)
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'live_battles',
      filter: `id=eq.${data.id}`
    }, async (payload) => {
      if (payload.new.status === 'active' && payload.new.host_b_id) {
        await iniciarBatalhaAtiva(payload.new);
      }
    })
    .subscribe();
}

function copiarCodigoBatalha() {
  if (!currentBattle) return;
  navigator.clipboard.writeText(currentBattle.battle_code).then(() => {
    showToast('Código copiado!', 'success');
  });
}

async function cancelarBatalha() {
  if (!currentBattle) return;
  if (!confirm('Cancelar esta batalha?')) return;
  await supabaseClient.rpc('finish_battle', { b_id: currentBattle.id, cancelled: true });
  window.location.href = 'home.html';
}

// ═══════════════════════════════════════════════
// ENTRAR BATALHA (HOST B)
// ═══════════════════════════════════════════════
async function entrarBatalha() {
  const code = document.getElementById('battleCodeInput').value.trim().toUpperCase();
  if (code.length !== 6) { showToast('O código tem 6 caracteres.', 'error'); return; }

  const { data, error } = await supabaseClient.rpc('join_battle', { b_code: code });
  if (error) { showToast('Erro: ' + error.message, 'error'); return; }

  currentBattle = data;
  document.getElementById('joinCodeScreen').style.display = 'none';
  document.getElementById('liveScreen').style.display = 'block';
  document.getElementById('waitingScreen').style.display = 'flex';
  document.getElementById('waitingText').innerText = 'A ligar à batalha...';

  await startCamera();
  iniciarPeerBatalha('host_b', data.id);
  await iniciarBatalhaAtiva(data);
}

// ═══════════════════════════════════════════════
// ENTRAR COMO VIEWER DA BATALHA
// ═══════════════════════════════════════════════
async function entrarModoBatalha(battleId, battleRole) {
  const { data: battle, error } = await supabaseClient
    .from('live_battles').select('*').eq('id', battleId).single();

  if (error || !battle) { showToast('Batalha não encontrada.', 'error'); return; }

  currentBattle = battle;

  if (battleRole === 'host_a' || battleRole === 'host_b') {
    await startCamera();
    document.getElementById('liveScreen').style.display = 'block';
    iniciarPeerBatalha(battleRole, battle.id);
  } else {
    // VIEWER
    document.getElementById('liveScreen').style.display = 'block';
    document.getElementById('waitingScreen').style.display = 'flex';
    document.getElementById('waitingText').innerText = 'A ligar à batalha...';
    document.getElementById('battleVoteButtons').style.display = 'flex';
    document.getElementById('hostControls').style.display = 'none';
    document.getElementById('viewerControls').style.display = 'flex';
  }

  await iniciarBatalhaAtiva(battle);
}

// ═══════════════════════════════════════════════
// INICIAR BATALHA ATIVA (chamado por todos)
// ═══════════════════════════════════════════════
async function iniciarBatalhaAtiva(battle) {
  currentBattle = battle;

  // Buscar info dos dois hosts
  const { data: profiles } = await supabaseClient
    .from('profiles').select('id, username, avatar_url')
    .in('id', [battle.host_a_id, battle.host_b_id]);
  
  const hostA = profiles?.find(p => p.id === battle.host_a_id);
  const hostB = profiles?.find(p => p.id === battle.host_b_id);

  document.getElementById('battleLabelA').innerText = hostA ? hostA.username.toUpperCase() : 'HOST A';
  document.getElementById('battleLabelB').innerText = hostB ? hostB.username.toUpperCase() : 'HOST B';
  document.getElementById('hostName').innerText = 'Batalha FLY';
  if (hostA && hostA.avatar_url) document.getElementById('hostAvatar').src = hostA.avatar_url;

  document.getElementById('battleStreams').style.display = 'flex';
  document.getElementById('battleTimer').style.display = 'flex';
  document.getElementById('waitingScreen').style.display = 'none';

  if (role === 'host' || roleBattleParam) {
    document.getElementById('hostControls').style.display = 'flex';
    document.getElementById('viewerControls').style.display = 'none';
  } else {
    document.getElementById('hostControls').style.display = 'none';
    document.getElementById('viewerControls').style.display = 'flex';
    document.getElementById('battleVoteButtons').style.display = 'flex';
  }

  // Ligar PeerJS viewers aos 2 hosts
  if (!roleBattleParam || (roleBattleParam !== 'host_a' && roleBattleParam !== 'host_b')) {
    conectarViewerBatalha(battle);
  }

  // Timer
  iniciarTimerBatalha(battle);

  // Carregar votos iniciais
  await carregarVotosBatalha(battle.id);

  // Realtime votos + chat
  setupRealtimeBatalha(battle.id);
  setupRealtimeChatBatalha(battle.id);

  // Se sou host e tenho host_b → ligo-me ao outro host também
  if (roleBattleParam === 'host_a' && battle.host_b_id) {
    ligarHostsBatalha(battle);
  }
  if (roleBattleParam === 'host_b' && battle.host_a_id) {
    ligarHostsBatalha(battle);
  }
}

// ═══════════════════════════════════════════════
// PEERJS - BATALHA
// ═══════════════════════════════════════════════
function iniciarPeerBatalha(battleRole, battleId) {
  if (peer) { peer.destroy(); }

  const myPeerId = `battle_${battleId}_${battleRole}`;
  
  peer = new Peer(myPeerId, {
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
      ]
    }
  });

  peer.on('open', () => {
    console.log('Peer batalha aberto:', myPeerId);
  });

  peer.on('call', (call) => {
    call.answer(localStream);
    call.on('stream', (remoteStream) => {
      // Determinar de quem é o stream
      const otherRole = battleRole === 'host_a' ? 'host_b' : 'host_a';
      const videoEl = battleRole === 'host_a' ? 'battleVideoB' : 'battleVideoA';
      const video = document.getElementById(videoEl);
      if (video) {
        video.srcObject = remoteStream;
        video.play();
        document.getElementById('waitingScreen').style.display = 'none';
      }
    });
  });

  peer.on('error', (err) => console.error('Peer error:', err));
}

function ligarHostsBatalha(battle) {
  const myRole = roleBattleParam;
  const otherRole = myRole === 'host_a' ? 'host_b' : 'host_a';
  const otherPeerId = `battle_${battle.id}_${otherRole}`;

  setTimeout(() => {
    const call = peer.call(otherPeerId, localStream);
    if (call) {
      call.on('stream', (remoteStream) => {
        const videoEl = myRole === 'host_a' ? 'battleVideoB' : 'battleVideoA';
        const video = document.getElementById(videoEl);
        if (video) { video.srcObject = remoteStream; video.play(); }
      });
    }
  }, 2000);
}

function conectarViewerBatalha(battle) {
  // Viewer conecta-se aos 2 hosts
  const peerIdA = `battle_${battle.id}_host_a`;
  const peerIdB = `battle_${battle.id}_host_b`;

  setTimeout(() => {
    // Host A
    battleCallA = peer.call(peerIdA, new MediaStream());
    if (battleCallA) {
      battleCallA.on('stream', (s) => {
        const v = document.getElementById('battleVideoA');
        if (v) { v.srcObject = s; v.play(); document.getElementById('waitingScreen').style.display = 'none'; }
      });
    }

    // Host B
    battleCallB = peer.call(peerIdB, new MediaStream());
    if (battleCallB) {
      battleCallB.on('stream', (s) => {
        const v = document.getElementById('battleVideoB');
        if (v) { v.srcObject = s; v.play(); }
      });
    }
  }, 2000);
}

// ═══════════════════════════════════════════════
// TIMER DA BATALHA (sincronizado com servidor)
// ═══════════════════════════════════════════════
function iniciarTimerBatalha(battle) {
  if (battleTimerInterval) clearInterval(battleTimerInterval);

  const updateTimer = async () => {
    const { data } = await supabaseClient.from('live_battles').select('ends_at, status').eq('id', battle.id).single();
    if (!data) return;

    if (data.status === 'finished' || data.status === 'cancelled') {
      clearInterval(battleTimerInterval);
      return;
    }

    const now = new Date();
    const endsAt = new Date(data.ends_at);
    const diff = Math.max(0, Math.floor((endsAt - now) / 1000));

    if (diff <= 0) {
      clearInterval(battleTimerInterval);
      return;
    }

    const mins = Math.floor(diff / 60).toString().padStart(2, '0');
    const secs = (diff % 60).toString().padStart(2, '0');
    const timerEl = document.getElementById('battleTimerText');
    if (timerEl) timerEl.innerText = `${mins}:${secs}`;

    const timerWrapper = document.getElementById('battleTimer');
    if (timerWrapper && diff < 60) timerWrapper.classList.add('danger');
  };

  updateTimer();
  battleTimerInterval = setInterval(updateTimer, 1000);
}

// ═══════════════════════════════════════════════
// VOTOS
// ═══════════════════════════════════════════════
async function carregarVotosBatalha(battleId) {
  const { data: votes } = await supabaseClient.from('battle_votes').select('voted_for').eq('battle_id', battleId);
  if (!votes || !currentBattle) return;
  
  battleVotesA = votes.filter(v => v.voted_for === currentBattle.host_a_id).length;
  battleVotesB = votes.filter(v => v.voted_for === currentBattle.host_b_id).length;
  atualizarVotosUI();
}

function atualizarVotosUI() {
  const badgeA = document.getElementById('votesBadgeA');
  const badgeB = document.getElementById('votesBadgeB');
  if (badgeA) badgeA.innerText = battleVotesA;
  if (badgeB) badgeB.innerText = battleVotesB;
}

async function votarBatalha(choice) {
  if (!currentBattle || hasVotedInBattle) return;
  if (!role || role === 'host') { showToast('Só os viewers podem votar.', 'error'); return; }
  if (roleBattleParam === 'host_a' || roleBattleParam === 'host_b') {
    showToast('Hosts não podem votar.', 'error'); return;
  }

  const votedForId = choice === 'A' ? currentBattle.host_a_id : currentBattle.host_b_id;

  // ✅ VERIFICAÇÃO LOCAL: precisa ter avatar e conta +24h
  const { data: me } = await supabaseClient.from('profiles').select('avatar_url, created_at').eq('id', currentUser).single();
  if (!me) return;
  
  if (!me.avatar_url || me.avatar_url.includes('default-avatar')) {
    showToast('Precisas de foto de perfil para votar.', 'error'); return;
  }
  const hoursOld = (Date.now() - new Date(me.created_at).getTime()) / 3600000;
  if (hoursOld < 24) {
    showToast('A conta precisa de ter +24h para votar.', 'error'); return;
  }

  const btnA = document.querySelector('.vote-a');
  const btnB = document.querySelector('.vote-b');
  if (btnA) btnA.disabled = true;
  if (btnB) btnB.disabled = true;

  const { error } = await supabaseClient.from('battle_votes').insert([{
    battle_id: currentBattle.id,
    voter_id: currentUser,
    voted_for: votedForId
  }]);

  if (error) {
    if (error.message.includes('duplicate') || error.code === '23505') {
      showToast('Já votaste nesta batalha.', 'error');
    } else {
      showToast(error.message || 'Erro ao votar.', 'error');
    }
    if (btnA) btnA.disabled = true;
    if (btnB) btnB.disabled = true;
    return;
  }

  hasVotedInBattle = true;
  showToast(`Votaste no Host ${choice}! 🔥`, 'success');

  if (choice === 'A') battleVotesA++; else battleVotesB++;
  atualizarVotosUI();
}

// ═══════════════════════════════════════════════
// REALTIME DA BATALHA
// ═══════════════════════════════════════════════
function setupRealtimeBatalha(battleId) {
  if (battleVotesChannel) supabaseClient.removeChannel(battleVotesChannel);

  battleVotesChannel = supabaseClient.channel('battle-realtime-' + battleId)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'battle_votes',
      filter: `battle_id=eq.${battleId}`
    }, (payload) => {
      if (payload.new.voted_for === currentBattle.host_a_id) battleVotesA++;
      else battleVotesB++;
      atualizarVotosUI();
    })
    .on('postgres_changes', {
      event: 'UPDATE', schema: 'public', table: 'live_battles',
      filter: `id=eq.${battleId}`
    }, (payload) => {
      if (payload.new.status === 'finished' || payload.new.status === 'cancelled') {
        mostrarResultadoBatalha(payload.new);
      }
    })
    .subscribe();
}

async function mostrarResultadoBatalha(battle) {
  if (battleTimerInterval) clearInterval(battleTimerInterval);

  document.getElementById('liveScreen').style.display = 'none';
  const resultScreen = document.getElementById('battleResultScreen');
  resultScreen.style.display = 'flex';

  // Buscar nomes dos hosts
  const { data: profiles } = await supabaseClient
    .from('profiles').select('id, username').in('id', [battle.host_a_id, battle.host_b_id]);
  const hostA = profiles?.find(p => p.id === battle.host_a_id);
  const hostB = profiles?.find(p => p.id === battle.host_b_id);

  document.getElementById('resultNameA').innerText = hostA ? hostA.username : 'Host A';
  document.getElementById('resultNameB').innerText = hostB ? hostB.username : 'Host B';
  document.getElementById('resultVotesA').innerText = battleVotesA;
  document.getElementById('resultVotesB').innerText = battleVotesB;

  const winner = battle.winner_id;
  if (winner === battle.host_a_id) {
    document.getElementById('crownA').style.display = 'block';
    document.getElementById('resultA').classList.add('winner');
    document.getElementById('resultTitle').innerText = 'VITÓRIA!';
    document.getElementById('resultSubtitle').innerText = (hostA?.username || 'Host A') + ' venceu!';
  } else if (winner === battle.host_b_id) {
    document.getElementById('crownB').style.display = 'block';
    document.getElementById('resultB').classList.add('winner');
    document.getElementById('resultTitle').innerText = 'VITÓRIA!';
    document.getElementById('resultSubtitle').innerText = (hostB?.username || 'Host B') + ' venceu!';
  } else {
    document.getElementById('resultTitle').innerText = 'EMPATE TÉCNICO!';
    document.getElementById('resultSubtitle').innerText = 'Ambos tiveram a mesma pontuação';
  }

  if (battle.status === 'cancelled') {
    document.getElementById('resultTitle').innerText = 'BATALHA CANCELADA';
    document.getElementById('resultSubtitle').innerText = 'Um dos hosts desistiu.';
  }
}

// ═══════════════════════════════════════════════
// CHAT (batalha + live normal)
// ═══════════════════════════════════════════════
function setupRealtimeChatBatalha(battleId) {
  if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient.channel('battle-chat-' + battleId)
    .on('broadcast', { event: 'comment' }, (payload) => {
      addCommentToUI(payload.payload.user, payload.payload.text);
    })
    .subscribe();
}

function setupRealtimeChat() {
  if (!liveId) return;
  if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient.channel('live-chat-' + liveId)
    .on('broadcast', { event: 'comment' }, (payload) => {
      addCommentToUI(payload.payload.user, payload.payload.text);
    })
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

// ═══════════════════════════════════════════════
// LIVE NORMAL (mantém o comportamento original)
// ═══════════════════════════════════════════════
async function iniciarLiveNormal() {
  document.getElementById('choiceScreen').style.display = 'none';
  document.getElementById('liveScreen').style.display = 'block';

  const { data: profile } = await supabaseClient.from('profiles').select('username, avatar_url').eq('id', currentUser).single();
  if (profile) {
    document.getElementById('hostName').innerText = profile.username;
    if (profile.avatar_url) document.getElementById('hostAvatar').src = profile.avatar_url;
  }

  const { data: live, error } = await supabaseClient.from('lives').insert([{
    host_id: currentUser, title: 'Live de ' + (profile ? profile.username : 'User'),
    status: 'active', live_type: 'normal'
  }]).select().single();

  if (error) { showToast('Erro ao iniciar a live.', 'error'); return; }
  liveId = live.id;

  document.getElementById('waitingScreen').style.display = 'flex';
  document.getElementById('waitingText').innerText = 'A ligar a câmara...';
  await startCamera();
  startHostPeer();
  document.getElementById('hostControls').style.display = 'flex';
  document.getElementById('viewerControls').style.display = 'none';
  setupRealtimeChat();
}

async function iniciarLiveNormalViewer() {
  document.getElementById('liveScreen').style.display = 'block';
  document.getElementById('waitingScreen').style.display = 'flex';

  const { data: profile } = await supabaseClient.from('profiles').select('username, avatar_url').eq('id', hostId).single();
  if (profile) {
    document.getElementById('hostName').innerText = profile.username;
    if (profile.avatar_url) document.getElementById('hostAvatar').src = profile.avatar_url;
  }

  document.getElementById('waitingText').innerText = "A ligar à transmissão...";
  const { data: live } = await supabaseClient.from('lives').select('id').eq('host_id', hostId).eq('status', 'active').maybeSingle();
  if (live) liveId = live.id;

  startViewerPeer();
  document.getElementById('hostControls').style.display = 'none';
  document.getElementById('viewerControls').style.display = 'flex';
  setupRealtimeChat();
}

async function startCamera() {
  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: facingMode, width: { ideal: 480 }, height: { ideal: 854 } },
      audio: true
    });
    const localVideo = document.getElementById('localVideo');
    if (localVideo) {
      localVideo.srcObject = localStream;
      localVideo.style.display = 'block';
    }
  } catch (err) {
    showToast('Erro na câmara. Usa HTTPS.', 'error');
  }
}

function startHostPeer() {
  peer = new Peer('host_' + currentUser, {
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
      ]
    }
  });
  peer.on('call', (call) => { call.answer(localStream); });
}

function startViewerPeer() {
  peer = new Peer(null, {
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' }
      ]
    }
  });
  peer.on('open', () => {
    currentCall = peer.call('host_' + hostId, new MediaStream());
    currentCall.on('stream', (remoteStream) => {
      const remoteVideo = document.getElementById('remoteVideo');
      remoteVideo.srcObject = remoteStream;
      remoteVideo.style.display = 'block';
      remoteVideo.play();
      document.getElementById('waitingScreen').style.display = 'none';
    });
  });
  peer.on('error', (err) => {
    if (err.type === 'peer-unavailable') {
      showToast('A live já terminou.', 'error');
      setTimeout(endLive, 2000);
    }
  });
}

async function switchCamera() {
  if (!localStream) return;
  facingMode = facingMode === 'user' ? 'environment' : 'user';
  localStream.getVideoTracks().forEach(t => t.stop());
  await startCamera();
}

async function endLive() {
  if (battleTimerInterval) clearInterval(battleTimerInterval);
  
  if (currentBattle) {
    if (roleBattleParam === 'host_a' || roleBattleParam === 'host_b') {
      await supabaseClient.rpc('finish_battle', { b_id: currentBattle.id, cancelled: true });
    }
  } else if (role === 'host' && liveId) {
    await supabaseClient.from('lives').update({ status: 'ended' }).eq('id', liveId);
  }

  if (currentCall) currentCall.close();
  if (battleCallA) battleCallA.close();
  if (battleCallB) battleCallB.close();
  if (peer) peer.destroy();
  if (localStream) localStream.getTracks().forEach(t => t.stop());
  if (realtimeChannel) await supabaseClient.removeChannel(realtimeChannel);
  if (battleVotesChannel) await supabaseClient.removeChannel(battleVotesChannel);

  window.location.href = 'home.html';
}

// ═══════════════════════════════════════════════
// ARRANQUE
// ═══════════════════════════════════════════════
initLive();