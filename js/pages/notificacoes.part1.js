let currentUser = null; 
    let currentTab = 'geral';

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
      const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', currentUser).eq('is_read', false);
      const chatBadge = document.getElementById('chat-badge');
      if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }

      const { count: reqCount } = await supabaseClient.from('friendships').select('*', { count: 'exact', head: true }).eq('addressee_id', currentUser).eq('status', 'pendente');
      const badgeRequests = document.getElementById('badgeRequests');
      if (badgeRequests) { if (reqCount > 0) { badgeRequests.innerText = reqCount; badgeRequests.style.display = 'inline-block'; } else { badgeRequests.style.display = 'none'; } }
    }

    async function init() {
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) { window.location.href = 'index.html'; return; }
      currentUser = session.user.id;
      updateBadges(); setInterval(updateBadges, 10000);
      loadContent();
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
          .limit(50);

        if (error || !notifs || notifs.length === 0) { 
          area.innerHTML = `<div class="empty-state"><i class="fa-regular fa-bell-slash"></i><p>Ainda não tens notificações.</p></div>`; 
          return; 
        }
        
        area.innerHTML = '';
        
        notifs.forEach(n => {
          const senderName = n.profiles ? escapeHtml(n.profiles.username) : 'Alguém';
          const avatar = n.profiles && n.profiles.avatar_url ? escapeHtml(n.profiles.avatar_url) : 'default-avatar.png';
          const time = timeAgo(n.created_at);
          
          let text = "interagiu contigo.";
          let link = `perfil.html?id=${n.sender_id}`;

          if (n.type === 'like') text = "gostou da tua publicação. ❤️";
          if (n.type === 'comment') text = "comentou na tua publicação. 💬";
          if (n.type === 'order') { text = "atualizou o estado de um pedido teu! 💰"; link = `compras.html`; }
          if (n.type === 'follow') text = "começou a seguir-te. 👥";
          if (n.type === 'friend') text = "enviou-te um pedido de amizade. 🤝"; link = `notificacoes.html`;
          
          if (n.type === 'duel_vote') { text = "votou no teu duelo! 🏆"; link = `duelo.html?id=${n.post_id}`; }
          if (n.type === 'duel_comment') { text = "comentou no teu duelo! 💬"; link = `duelo.html?id=${n.post_id}`; }
          if (n.type === 'duel_finished') { text = "O teu duelo terminou! Vê o resultado. 🏁"; link = `duelo.html?id=${n.post_id}`; }

          // 🛠️ NOVO: Só atualiza no banco quando o utilizador clica
          area.innerHTML += `
            <div class="notif-card ${!n.is_read ? 'unread' : ''}" onclick="markAsRead('${n.id}', '${link}')">
              <img src="${avatar}" class="notif-avatar">
              <div class="notif-info"><p><strong>${senderName}</strong> ${text}</p><span class="notif-time">${time}</span></div>
              ${!n.is_read ? '<div class="notif-indicator"></div>' : ''}
            </div>`;
        });
      } else {
        const { data: requests, error } = await supabaseClient.from('friendships').select(`id, requester_id, profiles:requester_id ( username, avatar_url )`).eq('addressee_id', currentUser).eq('status', 'pendente').order('created_at', { ascending: false });
        if (error || !requests || requests.length === 0) { area.innerHTML = `<div class="empty-state"><i class="fa-solid fa-user-group"></i><p>Não tens pedidos de amizade pendentes.</p></div>`; return; }
        area.innerHTML = '';
        requests.forEach(req => {
          const name = req.profiles ? escapeHtml(req.profiles.username) : 'Utilizador';
          const avatar = req.profiles && req.profiles.avatar_url ? escapeHtml(req.profiles.avatar_url) : 'default-avatar.png';
          area.innerHTML += `
            <div class="friend-request">
              <div class="friend-request-top">
                <img src="${avatar}" class="notif-avatar">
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

    // 🛠️ NOVA FUNÇÃO: Marca apenas UMA notificação como lida
    async function markAsRead(notifId, link) {
      // Atualiza no backend de forma silenciosa
      await supabaseClient.from('notifications').update({ is_read: true }).eq('id', notifId);
      // Redireciona o utilizador
      window.location.href = link;
    }

    async function respondRequest(requestId, action, requesterId) {
      if (action === 'aceitar') {
        const { error: acceptError } = await supabaseClient.from('friendships').update({ status: 'aceite' }).eq('id', requestId);
        if (!acceptError) {
          await supabaseClient.from('notifications').insert([{ user_id: requesterId, sender_id: currentUser, type: 'friend' }]);
          showToast('Agora são amigos no FLY!', 'success');
        } else {
          showToast('Erro ao aceitar.', 'error');
        }
      } else { 
        await supabaseClient.from('friendships').delete().eq('id', requestId); 
        showToast('Pedido recusado.', 'success');
      }
      loadContent();
    }

    init();
