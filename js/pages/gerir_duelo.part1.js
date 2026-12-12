let currentUser = null;
let duelData = null;
let votesList = [];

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

  const { data: duel, error } = await supabaseClient
    .from('duels')
    .select(`
      *,
      duel_votes ( user_id, choice, justification, created_at, profiles:user_id (username, avatar_url) )
    `)
    .eq('id', duelId)
    .single();

  if (error || !duel) { alert('Duelo não encontrado.'); window.location.href = 'duelos.html'; return; }
  
  if (duel.creator_id !== currentUser) {
    showToast('Não tens permissão para gerir este duelo.', 'error');
    setTimeout(() => window.location.href = 'duelos.html', 1500);
    return;
  }

  duelData = duel;
  votesList = duel.duel_votes || [];
  renderManagement();
}

function renderManagement() {
  const container = document.getElementById('mainContainer');
  
  const votesA = votesList.filter(v => v.choice === 'A').length;
  const votesB = votesList.filter(v => v.choice === 'B').length;
  const total = votesA + votesB;
  const pctA = total > 0 ? Math.round((votesA/total)*100) : 0;
  const pctB = total > 0 ? Math.round((votesB/total)*100) : 0;
  
  const isExpired = new Date() > new Date(duelData.ends_at) || duelData.status === 'finished';

  const termA = duelData.is_team_mode ? 'Equipa A' : duelData.option_a_text;
  const termB = duelData.is_team_mode ? 'Equipa B' : duelData.option_b_text;

  let badgesHtml = '';
  if (duelData.is_team_mode) badgesHtml += `<div class="mode-badge badge-team"><i class="fa-solid fa-users-rectangle"></i> Modo Equipa</div>`;
  if (duelData.best_of_three) badgesHtml += `<div class="mode-badge badge-bo3"><i class="fa-solid fa-ranking-star"></i> Melhor de 3</div>`;
  if (duelData.mode === 'blind') badgesHtml += `<div class="mode-badge badge-blind"><i class="fa-solid fa-eye-slash"></i> Modo Cego</div>`;
  if (duelData.allow_justification) badgesHtml += `<div class="mode-badge badge-justify"><i class="fa-solid fa-pen-nib"></i> Justificativa</div>`;

  let votersHtml = '';
  if (votesList.length === 0) {
    votersHtml = `<div class="empty-voters"><i class="fa-solid fa-user-slash"></i><br>Ainda ninguém votou.</div>`;
  } else {
    votesList.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    
    votesList.forEach(v => {
      const name = v.profiles?.username || 'Utilizador FLY';
      const avatar = v.profiles?.avatar_url || 'default-avatar.png';
      const isA = v.choice === 'A';
      
      let justificationHtml = '';
      if (v.justification) {
        justificationHtml = `<div class="voter-justification"><i class="fa-solid fa-quote-left"></i> ${v.justification}</div>`;
      }

      votersHtml += `
        <div class="voter-item">
          <div class="voter-main">
            <div class="voter-info">
              <img src="${avatar}">
              <span>${name}</span>
            </div>
            <div class="vote-badge ${isA ? 'badge-a' : 'badge-b'}">${isA ? termA : termB}</div>
          </div>
          ${justificationHtml}
        </div>
      `;
    });
  }

  const imgA = duelData.option_a_image || '';
  const isVideoA = imgA.match(/\.(mp4|webm|ogg)$/i) || duelData.option_a_type === 'video';
  let mediaHtmlA = isVideoA ? `<div style="width:100%; height:100px; background:#1a1a2e; display:flex; flex-direction:column; justify-content:center; align-items:center; color:#a855f7;"><i class="fa-solid fa-video" style="font-size:1.5rem; margin-bottom:5px;"></i><span style="font-size:0.7rem;">Vídeo</span></div>` : `<img src="${imgA}" style="width:100%; height:100px; object-fit:cover;">`;

  const imgB = duelData.option_b_image || '';
  const isVideoB = imgB.match(/\.(mp4|webm|ogg)$/i) || duelData.option_b_type === 'video';
  let mediaHtmlB = isVideoB ? `<div style="width:100%; height:100px; background:#1a1a2e; display:flex; flex-direction:column; justify-content:center; align-items:center; color:#ec4899;"><i class="fa-solid fa-video" style="font-size:1.5rem; margin-bottom:5px;"></i><span style="font-size:0.7rem;">Vídeo</span></div>` : `<img src="${imgB}" style="width:100%; height:100px; object-fit:cover;">`;

  container.innerHTML = `
    <div class="duel-preview">
      ${badgesHtml ? `<div class="mode-badges">${badgesHtml}</div>` : ''}
      <div class="duel-question">${duelData.question}</div>
      <div class="duel-options">
        <div class="duel-option">
          ${mediaHtmlA}
          <div class="opt-text">${duelData.option_a_text}</div>
        </div>
        <div class="vs-badge">VS</div>
        <div class="duel-option">
          ${mediaHtmlB}
          <div class="opt-text">${duelData.option_b_text}</div>
        </div>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-value val-a">${pctA}%</div>
        <div class="stat-label">${votesA} votos</div>
      </div>
      <div class="stat-card">
        <div class="stat-value val-b">${pctB}%</div>
        <div class="stat-label">${votesB} votos</div>
      </div>
    </div>

    <div class="progress-container">
      <div class="progress-row"><span>${duelData.option_a_text}</span> <span>${pctA}%</span></div>
      <div class="progress-bar-bg"><div class="progress-bar-fill fill-a" style="width: ${pctA}%"></div></div>
      <div class="progress-row"><span>${duelData.option_b_text}</span> <span>${pctB}%</span></div>
      <div class="progress-bar-bg"><div class="progress-bar-fill fill-b" style="width: ${pctB}%"></div></div>
    </div>

    <div class="section-title"><i class="fa-solid fa-users"></i> Quem Votou (${total})</div>
    <div class="voters-list">
      ${votersHtml}
    </div>

    <div class="actions-container">
      <button class="btn-action btn-share" onclick="shareDuel()">
        <i class="fa-solid fa-share-nodes"></i> Partilhar Duelo
      </button>
      
      ${!isExpired ? `
        <button class="btn-action btn-end" onclick="endDuelNow()">
          <i class="fa-solid fa-flag-checkered"></i> Terminar Votação Agora
        </button>
      ` : ''}
      
      <button class="btn-action btn-delete" onclick="deleteDuel()">
        <i class="fa-solid fa-trash"></i> Apagar Duelo
      </button>
    </div>
  `;
}

async function endDuelNow() {
  if (!confirm("Tens a certeza que queres terminar a votação agora? Ninguém mais poderá votar.")) return;

  const { error } = await supabaseClient.from('duels').update({ 
    status: 'finished', 
    ends_at: new Date().toISOString() 
  }).eq('id', duelData.id);

  if (error) { showToast('Erro ao terminar duelo.', 'error'); return; }
  showToast('Duelo terminado com sucesso!', 'success');
  duelData.status = 'finished';
  duelData.ends_at = new Date().toISOString();
  renderManagement();
}

async function deleteDuel() {
  if (!confirm("CUIDADO: Tens a certeza que queres apagar este duelo? Todos os votos serão perdidos para sempre.")) return;

  const { error } = await supabaseClient.from('duels').delete().eq('id', duelData.id);

  if (error) { showToast('Erro ao apagar duelo.', 'error'); return; }
  showToast('Duelo apagado.', 'success');
  setTimeout(() => window.location.href = 'duelos.html', 1500);
}

async function shareDuel() {
  const url = window.location.origin + '/duelo.html?id=' + duelData.id;
  if (navigator.share) {
    try { await navigator.share({ title: 'FLY Duelo', text: 'Vota no meu duelo: ' + duelData.question, url: url }); return; } catch (err) {}
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copiado!', 'success');
  } catch (err) { showToast('Erro ao copiar link.', 'error'); }
}

init();