let currentUser = null; 
let currentTab = 'geral';
let notifChannel = null;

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

function timeAgo(dateString) {
  const date = new Date(dateString); const now = new Date();
  const seconds = Math.floor((now - date) / 1000);
  if (seconds < 60) return 'Agora mesmo';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Há ${hours}h`;
  return date.toLocaleDateString('pt-PT');
}

async function updateBadges() {
  if (!currentUser) return;
  // Badge do Chat
  const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', currentUser).eq('is_read', false);
  const chatBadge = document.getElementById('chat-badge');
  if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }

  // Badge de Pedidos
  const { count: reqCount } = await supabaseClient.from('friendships').select('*', { count: 'exact', head: true }).eq('addressee_id', currentUser).eq('status', 'pendente');
  const badgeRequests = document.getElementById('badgeRequests');
  if (badgeRequests) { if (reqCount > 0) { badgeRequests.innerText = reqCount; badgeRequests.style.display = 'inline-block'; } else { badgeRequests.style.display = 'none'; } }
}

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  
  updateBadges(); 
  await loadContent();
  
  // ✅ REALTIME: Escuta novas notificações e pedidos em tempo real
  if (!notifChannel) {
    notifChannel = supabaseClient.channel('realtime-notifs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${currentUser}` }, (payload) => {
        loadContent(); 
        updateBadges(); 
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `addressee_id=eq.${currentUser}` }, (payload) => {
        loadContent();
        updateBadges();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${currentUser}` }, (payload) => {
        updateBadges();
      })
      .subscribe();
  }
}

function switchTab(tab) { 
  currentTab = tab; 
  document.getElementById('tab-geral').classList.toggle('active', tab === 'geral'); 
  document.getElementById('tab-pedidos').classList.toggle('active', tab === 'pedidos'); 
  loadContent(); 
}

async function loadContent() {
  const area = document.getElementById('contentArea');
  
  if (currentTab === 'geral') {
    const { data: notifs, error } = await supabaseClient
      .from('notifications')
      .select(`*, profiles:sender_id ( username, avatar_url )`)
      .eq('user_id', currentUser)
      .order('created_at', { ascending: false })
      .limit(60); // Aumentado para garantir que apanha os grupos todos

    if (error || !notifs || notifs.length === 0) { 
      area.innerHTML = `<div class="empty-state"><i class="fa-regular fa-bell-slash"></i><p>Ainda não tens notificações.</p></div>`; 
      return; 
    }
    
    // ✅ AGRUPAMENTO DE NOTIFICAÇÕES
    const grouped = [];
    const map = new Map();

    notifs.forEach(n => {
      // Chave do grupo: Tipo + Post_ID (se existir). 
      // Ex: 'like_123' agrupa todos os likes do post 123.
      const key = `${n.type}_${n.post_id || 'geral'}`;
      
      if (!map.has(key)) {
        map.set(key, {
          type: n.type,
          post_id: n.post_id,
          senders: n.profiles ? [n.profiles] : [],
          ids: [n.id],
          latest: n,
          unreadCount: n.is_read ? 0 : 1
        });
        grouped.push(map.get(key));
      } else {
        const group = map.get(key);
        // Adiciona o sender se ainda não estiver na lista
        if (n.profiles && !group.senders.some(s => s.username === n.profiles.username)) {
          group.senders.push(n.profiles);
        }
        group.ids.push(n.id);
        if (!n.is_read) group.unreadCount++;
        
        // Mantém a notificação mais recente para a data
        if (new Date(n.created_at) > new Date(group.latest.created_at)) {
          group.latest = n;
        }
      }
    });

    area.innerHTML = '';
    
    grouped.forEach(g => {
      const senderCount = g.senders.length;
      const firstSender = g.senders[0];
      const senderName = firstSender ? escapeHtml(firstSender.username) : 'Alguém';
      const avatar = firstSender && firstSender.avatar_url ? escapeHtml(firstSender.avatar_url) : '../assets/default-avatar.png';
      const time = timeAgo(g.latest.created_at);
      const hasUnread = g.unreadCount > 0;
      
      let text = "interagiu contigo.";
      let link = `perfil.html?id=${g.latest.sender_id}`; 
      let iconHtml = '<i class="fa-solid fa-bell"></i>';
      let iconClass = 'icon-follow';

      if (g.type === 'like') { 
        text = senderCount > 1 ? `e mais ${senderCount - 1} pessoa(s) gostaram da tua publicação.` : "gostou da tua publicação.";
        iconHtml = '<i class="fa-solid fa-heart"></i>'; iconClass = 'icon-like';
        if(g.post_id) link = `home.html?post=${g.post_id}`;
      }
      if (g.type === 'comment') { 
        text = senderCount > 1 ? `e mais ${senderCount - 1} pessoa(s) comentaram na tua publicação.` : "comentou na tua publicação.";
        iconHtml = '<i class="fa-solid fa-comment"></i>'; iconClass = 'icon-comment';
        if(g.post_id) link = `home.html?post=${g.post_id}`;
      }
      if (g.type === 'follow') { 
        text = senderCount > 1 ? `e mais ${senderCount - 1} pessoa(s) começaram a seguir-te.` : "começou a seguir-te.";
        iconHtml = '<i class="fa-solid fa-user-plus"></i>'; iconClass = 'icon-follow';
      }
      if (g.type === 'order') { 
        text = "atualizou o estado do teu pedido!"; 
        link = `compras.html`; iconHtml = '<i class="fa-solid fa-bag-shopping"></i>'; iconClass = 'icon-order'; 
      }
      if (g.type === 'friend') { 
        text = "enviou-te um pedido de amizade."; 
        link = `notificacoes.html`; iconHtml = '<i class="fa-solid fa-user-group"></i>'; iconClass = 'icon-friend'; 
      }
      if (g.type === 'duel_vote') { 
        text = senderCount > 1 ? `e mais ${senderCount - 1} pessoa(s) votaram no teu duelo!` : "votou no teu duelo!"; 
        link = `duelo.html?id=${g.post_id}`; iconHtml = '<i class="fa-solid fa-trophy"></i>'; iconClass = 'icon-duel'; 
      }
      if (g.type === 'duel_comment') { 
        text = senderCount > 1 ? `e mais ${senderCount - 1} pessoa(s) comentaram no teu duelo!` : "comentou no teu duelo!"; 
        link = `duelo.html?id=${g.post_id}`; iconHtml = '<i class="fa-solid fa-comment"></i>'; iconClass = 'icon-comment'; 
      }
      if (g.type === 'duel_finished') { 
        text = "O teu duelo terminou! Vê o resultado."; 
        link = `duelo.html?id=${g.post_id}`; iconHtml = '<i class="fa-solid fa-flag-checkered"></i>'; iconClass = 'icon-duel'; 
      }

      // Agrupamento visual dos avatares (até 2)
      let avatarHtml = `<img src="${avatar}" class="notif-avatar" onerror="this.src='../assets/default-avatar.png'">`;
      if (senderCount > 1) {
        avatarHtml = `<div style="display:flex; margin-right: -10px; z-index: 2;">`;
        const maxAvatars = Math.min(2, senderCount);
        for(let i=0; i<maxAvatars; i++) {
          const sAvatar = g.senders[i].avatar_url ? escapeHtml(g.senders[i].avatar_url) : '../assets/default-avatar.png';
          avatarHtml += `<img src="${sAvatar}" class="notif-avatar" style="width: 36px; height: 36px; margin-right: -12px; border-color: var(--bg-color);" onerror="this.src='../assets/default-avatar.png'">`;
        }
        avatarHtml += `</div>`;
      }

      // Passa os IDs do grupo para o markAsRead
      const idsString = JSON.stringify(g.ids).replace(/"/g, "'");
      
      area.innerHTML += `
        <div class="notif-card ${hasUnread ? 'unread' : ''}" onclick="markGroupAsRead(${idsString}, '${link}')">
          <div class="notif-avatar-wrapper">
            ${avatarHtml}
            <div class="notif-icon-badge ${iconClass}" style="right: ${senderCount > 1 ? '-15px' : '-2px'};">${iconHtml}</div>
          </div>
          <div class="notif-info">
            <p><strong>${senderName}</strong> ${text}</p>
            <span class="notif-time">${time}</span>
          </div>
          ${hasUnread ? '<div class="notif-indicator"></div>' : ''}
        </div>`;
    });

  } else {
    // PEDIDOS DE AMIZADE
    const { data: requests, error } = await supabaseClient.from('friendships').select(`id, requester_id, profiles:requester_id ( username, avatar_url )`).eq('addressee_id', currentUser).eq('status', 'pendente').order('created_at', { ascending: false });
    
    if (error || !requests || requests.length === 0) { 
      area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-user-group"></i><p>Não tens pedidos de amizade pendentes.</p></div>`; 
      return; 
    }
    
    area.innerHTML = '';
    
    requests.forEach(req => {
      const name = req.profiles ? escapeHtml(req.profiles.username) : 'Utilizador';
      const avatar = req.profiles && req.profiles.avatar_url ? escapeHtml(req.profiles.avatar_url) : '../assets/default-avatar.png';
      
      area.innerHTML += `
        <div class="friend-request">
          <div class="friend-request-top">
            <div class="notif-avatar-wrapper">
              <img src="${avatar}" class="notif-avatar" onerror="this.src='../assets/default-avatar.png'">
              <div class="notif-icon-badge icon-friend"><i class="fa-solid fa-user-plus"></i></div>
            </div>
            <div class="notif-info"><p><strong>${name}</strong> quer ser teu amigo.</p><span class="notif-time">Pedido de Amizade</span></div>
          </div>
          <div class="friend-actions">
            <button class="btn-decline" onclick="respondRequest('${req.id}', 'recusar')">Recusar</button>
            <button class="btn-accept" onclick="respondRequest('${req.id}', 'aceitar', '${req.requester_id}')">Aceitar</button>
          </div>
        </div>`;
    });
  }
}

// ✅ Marca TODAS as notificações do grupo como lidas
async function markGroupAsRead(idsArray, link) {
  if (idsArray && idsArray.length > 0) {
    // O Supabase permite atualizar vários IDs de uma vez com o operador 'in'
    await supabaseClient.from('notifications').update({ is_read: true }).in('id', idsArray);
  }
  window.location.href = link;
}

async function respondRequest(requestId, action, requesterId) {
  if (action === 'aceitar') {
    const { error: acceptError } = await supabaseClient.from('friendships').update({ status: 'aceite' }).eq('id', requestId);
    if (!acceptError) {
      // Envia notificação de volta ao remetente (verificando a preferência dele)
      try {
        const { data: reqProfile } = await supabaseClient.from('profiles').select('notify_follows').eq('id', requesterId).single();
        if (!reqProfile || reqProfile.notify_follows !== false) {
          await supabaseClient.from('notifications').insert([{ user_id: requesterId, sender_id: currentUser, type: 'friend' }]);
        }
      } catch(e) {}
      
      showToast('Agora são amigos no FLY!', 'success');
    } else {
      showToast('Erro ao aceitar.', 'error');
    }
  } else { 
    await supabaseClient.from('friendships').delete().eq('id', requestId); 
    showToast('Pedido recusado.', 'success');
  }
  loadContent();
  updateBadges();
}

init();