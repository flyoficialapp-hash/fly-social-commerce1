let currentUser = null;
let duelData = null;
let hasVoted = false;
let userVoteChoice = null;
let isExpired = false;
let timerInterval = null;
let selectedChoiceForJustification = null;
let isTiebreakerActive = false;

// ==========================================
// HELPERS
// ==========================================
async function createNotificationIfAllowed(receiverId, senderId, type, postId = null) {
  if (receiverId === senderId) return;
  try {
    const { data: profile } = await supabaseClient.from('profiles').select('notify_likes, notify_follows').eq('id', receiverId).single();
    if (!profile) return;
    if (type === 'like' || type === 'comment') { if (profile.notify_likes === false) return; }
    if (type === 'follow' || type === 'friend') { if (profile.notify_follows === false) return; }

    const notifData = { user_id: receiverId, sender_id: senderId, type };
    if (postId) notifData.post_id = postId;
    await supabaseClient.from('notifications').insert([notifData]);
  } catch (err) { console.error('Erro na notificação:', err); }
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

async function init() {
  const urlParams = new URLSearchParams(window.location.search);
  const duelId = urlParams.get('id');
  if (!duelId) { window.location.href = 'duelos.html'; return; }

  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  await fetchDuelData(duelId);
  
  if (!duelData) return;

  if (!isExpired) startLiveTimer();
  if (duelData.allow_comments) loadComments();
}

async function fetchDuelData(duelId) {
  const { data: duel, error } = await supabaseClient
    .from('duels')
    .select(`*, invited_users, profiles:creator_id (username, avatar_url), duel_votes (user_id, choice)`)
    .eq('id', duelId)
    .single();

  if (error || !duel) { 
    showToast('Duelo não encontrado ou foi apagado.', 'error');
    setTimeout(() => { window.location.href = 'duelos.html'; }, 2000);
    return; 
  }

  if (duel.audience === 'private' && duel.creator_id !== currentUser) {
    if (!duel.invited_users || !duel.invited_users.includes(currentUser)) {
      showToast('Este duelo é privado. Não tens permissão para o ver.', 'error');
      setTimeout(() => { window.location.href = 'duelos.html'; }, 2000);
      return;
    }
  }
  
  duelData = duel;
  const now = new Date();
  isExpired = now > new Date(duel.ends_at) || duel.status === 'finished';

  const myVote = duel.duel_votes.find(v => v.user_id === currentUser);
  if (myVote) { hasVoted = true; userVoteChoice = myVote.choice; }

  renderDuel();
}

function startLiveTimer() {
  const timerEl = document.getElementById('liveTimer');
  if (!timerEl) return;

  clearInterval(timerInterval);
  timerInterval = setInterval(async () => {
    const now = new Date();
    const endsAt = new Date(duelData.ends_at);
    const diff = endsAt - now;

    if (diff <= 0) {
      clearInterval(timerInterval);
      await handleTimeExpired();
      return;
    }

    const h = Math.floor(diff / 3600000); const m = Math.floor((diff % 3600000) / 60000); const s = Math.floor((diff % 60000) / 1000);
    timerEl.innerText = `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}`;
  }, 1000);
}

async function handleTimeExpired() {
  if (isTiebreakerActive) return; 
  
  const votesA = duelData.duel_votes.filter(v => v.choice === 'A').length;
  const votesB = duelData.duel_votes.filter(v => v.choice === 'B').length;

  if (votesA === votesB && votesA > 0 && duelData.allow_tiebreaker && !duelData.best_of_three) {
    isTiebreakerActive = true;
    const newEndsAt = new Date(); newEndsAt.setMinutes(newEndsAt.getMinutes() + 5); 
    await supabaseClient.from('duels').update({ ends_at: newEndsAt.toISOString() }).eq('id', duelData.id);
    duelData.ends_at = newEndsAt.toISOString();
    showToast('Empate! Iniciando rodada de desempate de 5 minutos.', 'success');
    startLiveTimer();
    return;
  }

  await supabaseClient.from('duels').update({ status: 'finished' }).eq('id', duelData.id);
  duelData.status = 'finished'; isExpired = true;
  renderDuel();
}

function renderMediaOption(url, type, text) {
  if (type === 'video') {
    return `<video src="${url}" autoplay loop muted playsinline style="width:100%; height:200px; object-fit:cover;"></video>`;
  } else if (type === 'audio') {
    return `<div style="height:200px; background:#111; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:20px;">
      <i class="fa-solid fa-music" style="color:#a855f7; font-size:3rem; margin-bottom:15px;"></i>
      <audio src="${url}" controls style="width:100%;"></audio>
    </div>`;
  }
  return `<img src="${url}" style="width:100%; height:200px; object-fit:cover;">`;
}

function renderDuel() {
  const container = document.getElementById('mainContainer');
  const creatorName = duelData.profiles?.username || 'Utilizador FLY';
  const creatorAvatar = duelData.profiles?.avatar_url || 'default-avatar.png';
  
  const votesA = duelData.duel_votes.filter(v => v.choice === 'A').length;
  const votesB = duelData.duel_votes.filter(v => v.choice === 'B').length;
  const total = votesA + votesB;
  const pctA = total > 0 ? Math.round((votesA/total)*100) : 0;
  const pctB = total > 0 ? Math.round((votesB/total)*100) : 0;

  const showResults = isExpired || (hasVoted && duelData.mode !== 'blind');
  const aWins = votesA > votesB; const bWins = votesB > votesA;
  const isTie = votesA === votesB && isExpired;

  let badgesHtml = '';
  if (duelData.is_team_mode) badgesHtml += `<div class="mode-badge badge-team"><i class="fa-solid fa-users-rectangle"></i> Modo Equipa</div>`;
  if (duelData.best_of_three) badgesHtml += `<div class="mode-badge badge-bo3"><i class="fa-solid fa-ranking-star"></i> Melhor de 3</div>`;
  if (duelData.mode === 'blind') badgesHtml += `<div class="mode-badge badge-blind"><i class="fa-solid fa-eye-slash"></i> Modo Cego</div>`;
  if (duelData.allow_justification) badgesHtml += `<div class="mode-badge badge-justify"><i class="fa-solid fa-pen-nib"></i> Justificativa</div>`;
  if (isTiebreakerActive) badgesHtml += `<div class="mode-badge" style="background:var(--danger); color:white;"><i class="fa-solid fa-scale-balanced"></i> DESEMPATE</div>`;

  const typeA = duelData.option_a_type || 'image';
  const typeB = duelData.option_b_type || 'image';

  let html = `
    <div class="creator-row">
      <div class="creator-info">
        <img src="${escapeHtml(creatorAvatar)}">
        <div><div class="name">${escapeHtml(creatorName)}</div><div class="time">${isExpired ? 'Duelo Encerrado' : 'A decorrer'}</div></div>
      </div>
      ${!isExpired ? `<div class="live-timer" id="liveTimer">--:--:--</div>` : `<div class="live-timer" style="color:#ff3366; border-color:#ff3366;">ENCERRADO</div>`}
    </div>
    
    ${badgesHtml ? `<div class="mode-badges">${badgesHtml}</div>` : ''}
    <div class="question-title">${escapeHtml(duelData.question)}</div>
  `;

  if (showResults) {
    const crownA = aWins ? `<i class="fa-solid fa-crown crown-icon"></i>` : '';
    const crownB = bWins ? `<i class="fa-solid fa-crown crown-icon"></i>` : '';

    html += `
      <div class="results-area" style="display: flex;">
        <div class="result-row ${aWins ? 'winner' : ''}">
          <div class="result-header"><span style="display:flex; align-items:center;">${crownA}${escapeHtml(duelData.option_a_text)}</span> <span>${pctA}%</span></div>
          <div class="result-bar-bg"><div class="result-bar-fill fill-a" style="width: ${pctA}%"></div></div>
          <div style="text-align:right; font-size:0.85rem; color:#ccc; font-weight:bold; margin-top:5px;">${votesA} votos</div>
        </div>
        
        <div class="vs-circle" style="margin: 0;"><span style="font-size: 0.9rem; width: 40px; height: 40px;">VS</span></div>

        <div class="result-row ${bWins ? 'winner' : ''}">
          <div class="result-header"><span style="display:flex; align-items:center;">${crownB}${escapeHtml(duelData.option_b_text)}</span> <span>${pctB}%</span></div>
          <div class="result-bar-bg"><div class="result-bar-fill fill-b" style="width: ${pctB}%"></div></div>
          <div style="text-align:right; font-size:0.85rem; color:#ccc; font-weight:bold; margin-top:5px;">${votesB} votos</div>
        </div>
      </div>
      <div class="stats-row">
        <div><i class="fa-solid fa-users"></i> ${total} participantes</div>
        <div><i class="fa-solid fa-trophy"></i> ${isTie ? 'Empate Técnico' : (votesA > votesB ? (duelData.is_team_mode ? 'Equipa A Venceu' : 'Opção A Venceu') : (duelData.is_team_mode ? 'Equipa B Venceu' : 'Opção B Venceu'))}</div>
      </div>
    `;
    
    if (hasVoted && duelData.mode === 'blind' && !isExpired) {
      html += `<p style="text-align:center; color:var(--text-muted); font-size:0.85rem; margin-bottom:15px;"><i class="fa-solid fa-eye-slash"></i> Voto registado. Os resultados serão revelados no fim do duelo.</p>`;
    }
  } else {
    html += `
      <div class="voting-area">
        <div class="vote-card" onclick="prepareVote('A')">
          ${renderMediaOption(escapeHtml(duelData.option_a_image), typeA, duelData.option_a_text)}
          <div class="opt-name">${escapeHtml(duelData.option_a_text)}</div>
        </div>
        <div class="vs-circle"><span>VS</span></div>
        <div class="vote-card" onclick="prepareVote('B')">
          ${renderMediaOption(escapeHtml(duelData.option_b_image), typeB, duelData.option_b_text)}
          <div class="opt-name">${escapeHtml(duelData.option_b_text)}</div>
        </div>
      </div>
      <div class="stats-row">
        <div><i class="fa-solid fa-users"></i> ${total} votos até agora</div>
        <div><i class="fa-solid fa-clock"></i> ${duelData.best_of_three ? 'Ronda 1 de 3' : 'Ronda Única'}</div>
      </div>
    `;
  }

  if (duelData.allow_comments) {
    html += `
      <div class="comments-section">
        <h3><i class="fa-regular fa-comment-dots"></i> Comentários</h3>
        <div class="comment-input-area">
          <input type="text" id="commentInput" placeholder="Escreve um comentário...">
          <button onclick="addComment()"><i class="fa-solid fa-paper-plane"></i></button>
        </div>
        <div id="commentsList"><p style="color:var(--text-muted); font-size:0.85rem;">A carregar comentários...</p></div>
      </div>
    `;
  }

  container.innerHTML = html;

  if (!isExpired && !document.getElementById('liveTimer').innerText.includes(':')) startLiveTimer();
}

function prepareVote(choice) {
  if (hasVoted || isExpired) return;
  if (duelData.allow_justification) {
    selectedChoiceForJustification = choice;
    document.getElementById('justificationModal').style.display = 'flex';
  } else { submitVote(choice, null); }
}

async function confirmVoteWithJustification() {
  const text = document.getElementById('justificationText').value.trim();
  if (!text) { showToast('Por favor, escreve uma justificativa.', 'error'); return; }
  document.getElementById('justificationModal').style.display = 'none';
  await submitVote(selectedChoiceForJustification, text);
}

async function submitVote(choice, justification) {
  if (hasVoted || isExpired) return;
  document.querySelectorAll('.vote-card').forEach(c => c.style.pointerEvents = 'none');
  
  const voteData = { duel_id: duelData.id, user_id: currentUser, choice: choice };
  if (justification) voteData.justification = justification;

  const { error } = await supabaseClient.from('duel_votes').insert([voteData]);

  if (error) {
    if (error.code === '23505') showToast('Já votaste neste duelo!', 'error');
    else if (error.message.includes('já terminou')) showToast('O duelo já terminou.', 'error');
    else showToast('Erro ao votar: ' + error.message, 'error');
    renderDuel(); return;
  }

  // NOTIFICAÇÃO DE VOTO
  await createNotificationIfAllowed(duelData.creator_id, currentUser, 'duel_vote', duelData.id);

  hasVoted = true; userVoteChoice = choice;
  showToast('Voto registado! 🏆', 'success');
  await fetchDuelData(duelData.id);
  if (duelData.allow_comments) loadComments();
}

async function loadComments() {
  const list = document.getElementById('commentsList');
  if (!list) return;
  const { data: comments } = await supabaseClient.from('duel_comments').select(`*, profiles:user_id (username, avatar_url)`).eq('duel_id', duelData.id).order('created_at', { ascending: true });
  if (!comments || comments.length === 0) { list.innerHTML = '<p style="color:var(--text-muted); font-size:0.85rem;">Sem comentários ainda.</p>'; return; }
  list.innerHTML = '';
  comments.forEach(c => {
    const author = c.profiles?.username || 'User'; const avatar = c.profiles?.avatar_url || 'default-avatar.png';
    list.innerHTML += `<div class="comment-item"><img src="${escapeHtml(avatar)}"><div class="text"><strong>${escapeHtml(author)}</strong>${escapeHtml(c.content)}</div></div>`;
  });
}

async function addComment() {
  const input = document.getElementById('commentInput'); const text = input.value.trim();
  if (!text) return; input.value = '';
  const { error } = await supabaseClient.from('duel_comments').insert([{ duel_id: duelData.id, user_id: currentUser, content: text }]);
  if (error) { showToast('Erro ao comentar.', 'error'); return; }
  
  // NOTIFICAÇÃO DE COMENTÁRIO
  await createNotificationIfAllowed(duelData.creator_id, currentUser, 'duel_comment', duelData.id);
  loadComments();
}

function openReportModal() { if (!duelData) { showToast('O duelo ainda está a carregar.', 'error'); return; } document.getElementById('reportModal').style.display = 'flex'; }

async function submitReport() {
  const reason = document.getElementById('reportReason').value.trim();
  if (!reason) { showToast('Escreve o motivo da denúncia.', 'error'); return; }
  const { error } = await supabaseClient.from('reports').insert([{ reporter_id: currentUser, target_id: duelData.id, target_type: 'duel', reason: reason }]);
  if (error) { showToast('Erro ao enviar denúncia.', 'error'); return; }
  document.getElementById('reportModal').style.display = 'none'; document.getElementById('reportReason').value = '';
  showToast('Denúncia enviada para a administração.', 'success');
}

init();