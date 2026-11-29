let currentUser = null;
let currentTab = 'todos';
let allDuels = [];
let realtimeChannel = null;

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

function toggleSearch() {
  const bar = document.getElementById('searchBarDuel');
  if (bar.style.display === 'block') {
    bar.style.display = 'none';
    document.getElementById('searchDuelInput').value = '';
    filterDuels();
  } else {
    bar.style.display = 'block';
    document.getElementById('searchDuelInput').focus();
  }
}

async function shareDuel(question, id) {
  const url = window.location.origin + '/duelo.html?id=' + id;
  const text = `Entra na Arena FLY e vota no meu duelo: "${question}" ${url}`;
  if (navigator.share) { try { await navigator.share({ title: 'FLY Duelo', text: text, url: url }); return; } catch (err) {} }
  try { await navigator.clipboard.writeText(text); showToast('Link do duelo copiado!', 'success'); } catch (err) { showToast('Erro ao copiar.', 'error'); }
}

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  updateBadges();
  await loadDuels();
  setupRealtime();
}

async function updateBadges() {
  if (!currentUser) return;
  const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', currentUser).eq('is_read', false);
  const chatBadge = document.getElementById('chat-badge');
  if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }
}

function switchTab(tab, el) {
  currentTab = tab;
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  renderDuels();
}

async function loadDuels() {
  const feed = document.getElementById('duelosFeed');
  
  const { data: duels, error } = await supabaseClient
    .from('duels')
    .select(`*, invited_users, profiles!creator_id (username, avatar_url, is_premium), duel_votes (choice)`)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) { feed.innerHTML = `<p style="color:red; text-align:center;">Erro: ${error.message}</p>`; return; }
  
  if (!duels || duels.length === 0) {
    feed.innerHTML = `<div class="empty-state"><i class="fa-solid fa-trophy"></i><p>A Arena está vazia. Sê o primeiro a criar uma batalha!</p></div>`;
    return;
  }

  allDuels = duels.filter(duel => {
    if (duel.audience === 'private') {
      return duel.creator_id === currentUser || (duel.invited_users && duel.invited_users.includes(currentUser));
    }
    return true;
  });

  renderDuels();
}

function filterDuels() { renderDuels(); }

function renderMediaOption(url, type, text) {
  if (type === 'video') {
    return `<video src="${url}" autoplay loop muted playsinline></video>`;
  } else if (type === 'audio') {
    return `<i class="fa-solid fa-music" style="color:#a855f7; font-size:2rem; margin-bottom:5px;"></i><audio src="${url}" controls></audio>`;
  }
  return `<img src="${url}">`;
}

function renderDuels() {
  const feed = document.getElementById('duelosFeed');
  feed.innerHTML = '';

  const searchTerm = document.getElementById('searchDuelInput') ? document.getElementById('searchDuelInput').value.toLowerCase() : '';
  let filtered = [...allDuels];
  
  // Filtro por Aba
  if (currentTab === 'meus') {
    filtered = filtered.filter(d => d.creator_id === currentUser);
  } else if (currentTab === 'ativos') {
    filtered = filtered.filter(d => new Date() < new Date(d.ends_at) && d.status !== 'finished');
  } else if (currentTab === 'terminados') {
    filtered = filtered.filter(d => new Date() >= new Date(d.ends_at) || d.status === 'finished');
  }

  // Filtro por Pesquisa
  if (searchTerm) {
    filtered = filtered.filter(d => d.question.toLowerCase().includes(searchTerm));
  }

  // Organização: Duelos Ativos primeiro, depois os mais recentes
  filtered.sort((a, b) => {
    const aExpired = new Date() > new Date(a.ends_at) || a.status === 'finished';
    const bExpired = new Date() > new Date(b.ends_at) || b.status === 'finished';
    if (aExpired === bExpired) return new Date(b.created_at) - new Date(a.created_at);
    return aExpired ? 1 : -1;
  });

  if (filtered.length === 0) {
    feed.innerHTML = `<p style="text-align:center; color:var(--text-muted); margin-top:40px;">Nenhum duelo encontrado nesta categoria.</p>`;
    return;
  }

  filtered.forEach(duel => {
    const creatorName = duel.profiles ? escapeHtml(duel.profiles.username) : 'Utilizador FLY';
    const creatorAvatar = duel.profiles && duel.profiles.avatar_url ? escapeHtml(duel.profiles.avatar_url) : 'default-avatar.png';
    
    const votesA = duel.duel_votes.filter(v => v.choice === 'A').length;
    const votesB = duel.duel_votes.filter(v => v.choice === 'B').length;
    const totalVotes = votesA + votesB;
    const pctA = totalVotes > 0 ? Math.round((votesA/totalVotes)*100) : 0;
    const pctB = totalVotes > 0 ? Math.round((votesB/totalVotes)*100) : 0;
    
    const now = new Date(); const endsAt = new Date(duel.ends_at);
    const isExpired = now > endsAt || duel.status === 'finished';
    
    let timeString = "ENCERRADO";
    if (!isExpired) {
      const diffMs = endsAt - now; const diffHrs = Math.floor(diffMs / 3600000); const diffMins = Math.floor((diffMs % 3600000) / 60000); const diffSecs = Math.floor((diffMs % 60000) / 1000);
      if (diffHrs > 0) timeString = `${diffHrs}h ${diffMins}m restantes`;
      else if (diffMins > 0) timeString = `${diffMins}m ${diffSecs}s restantes`;
      else timeString = `${diffSecs}s restantes`;
    }

    const imgA = duel.option_a_image || 'https://via.placeholder.com/150?text=A';
    const imgB = duel.option_b_image || 'https://via.placeholder.com/150?text=B';
    const typeA = duel.option_a_type || 'image';
    const typeB = duel.option_b_type || 'image';

    const isMyDuel = duel.creator_id === currentUser;
    const manageBtnHtml = (isMyDuel && currentTab === 'meus') ? `<div class="manage-btn" onclick="event.stopPropagation(); window.location.href='gerir_duelo.html?id=${duel.id}'"><i class="fa-solid fa-gears"></i></div>` : '';
    const privateBadge = duel.audience === 'private' ? `<div class="private-badge"><i class="fa-solid fa-lock"></i></div>` : '';

    // ✅ Desenhar a barra de progresso se já terminou ou se o user já votou (opcional, mas aqui mostramos sempre para dar o "gostinho" de competição)
    let progressHtml = '';
    if (totalVotes > 0 && (isExpired || currentTab === 'terminados')) {
      progressHtml = `
        <div class="progress-result">
          <div class="p-bar-row">
            <span style="font-size:0.75rem; color:#ccc; font-weight:bold; width: 40px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(duel.option_a_text)}</span>
            <div class="p-bar-bg"><div class="p-bar-fill fill-a" style="width: ${pctA}%"></div></div>
            <span class="p-bar-text">${pctA}%</span>
          </div>
          <div class="p-bar-row">
            <span style="font-size:0.75rem; color:#ccc; font-weight:bold; width: 40px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(duel.option_b_text)}</span>
            <div class="p-bar-bg"><div class="p-bar-fill fill-b" style="width: ${pctB}%"></div></div>
            <span class="p-bar-text">${pctB}%</span>
          </div>
        </div>
      `;
    }

    const card = document.createElement('div');
    card.className = `duel-card ${isExpired ? 'finished' : ''}`;
    card.innerHTML = `
      ${manageBtnHtml}
      ${privateBadge}
      <div class="duel-header">
        <div class="creator-info" onclick="window.location.href='perfil.html?id=${duel.creator_id}'">
          <img src="${creatorAvatar}">
          <div>
            <div class="name">${creatorName} ${duel.profiles?.is_premium ? '<i class="fa-solid fa-crown" style="color:#ffd700; font-size:0.8rem;"></i>' : ''}</div>
            <div class="time">
              ${isExpired ? '<i class="fa-solid fa-flag-checkered" style="color:#888;"></i> Terminado' : `<i class="fa-solid fa-bolt" style="color:#ffd700;"></i> ${timeString}`}
            </div>
          </div>
        </div>
        <div style="color: #ffd700; font-size: 1.5rem; text-shadow: 0 0 10px rgba(255,215,0,0.5);"><i class="fa-solid fa-trophy"></i></div>
      </div>
      
      <div class="duel-question">${escapeHtml(duel.question)}</div>

      <div class="duel-options" ${isExpired ? 'style="pointer-events:none; opacity:0.8;"' : ''}>
        <div class="duel-option">
          <div class="media-container">${renderMediaOption(escapeHtml(imgA), typeA)}</div>
          <div class="opt-text">${escapeHtml(duel.option_a_text)}</div>
        </div>
        <div class="vs-badge">VS</div>
        <div class="duel-option">
          <div class="media-container">${renderMediaOption(escapeHtml(imgB), typeB)}</div>
          <div class="opt-text">${escapeHtml(duel.option_b_text)}</div>
        </div>
      </div>

      ${progressHtml}

      <div class="duel-footer">
        <div class="duel-stats">
          <div><i class="fa-solid fa-users"></i> ${totalVotes} votos</div>
        </div>
        <div style="display:flex; gap:10px;">
          <button class="btn-share-duel" onclick="shareDuel('${escapeHtml(duel.question)}', '${duel.id}')"><i class="fa-solid fa-share-nodes"></i></button>
          <button class="btn-vote ${isExpired ? 'disabled' : ''}" onclick="window.location.href='duelo.html?id=${duel.id}'">
            ${isExpired ? '<i class="fa-solid fa-eye"></i> Resultado' : '<i class="fa-solid fa-crosshairs"></i> Votar Agora'}
          </button>
        </div>
      </div>
    `;
    feed.appendChild(card);
  });
}

// ✅ REALTIME: Atualiza a Arena em tempo real se alguém criar um duelo
function setupRealtime() {
  realtimeChannel = supabaseClient.channel('public:duels-arena')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'duels' }, () => {
      loadDuels();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'duel_votes' }, () => {
      loadDuels();
    })
    .subscribe();
}

init();