let currentUser = null;
    let listType = 'amigos';

    // 🛡️ Função para evitar injeção de HTML (XSS)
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
      listType = urlParams.get('type') || 'amigos';
      const querySearch = urlParams.get('q');

      const titleMap = {
        'seguidores': 'Seguidores',
        'a_seguir': 'A Seguir',
        'amigos': 'Amigos',
        'clientes': 'Clientes',
        'vendedores': 'Vendedores',
        'bloqueados': 'Bloqueados',
        'pesquisa': 'Resultados da Pesquisa'
      };
      
      document.getElementById('pageTitle').innerText = titleMap[listType] || 'Utilizadores';

      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) { window.location.href = 'index.html'; return; }
      currentUser = session.user.id;

      const list = document.getElementById('userList');
      let userIds = [];

      // 📌 LÓGICA DE PESQUISA GLOBAL (NOVA)
      if (listType === 'pesquisa') {
        if (!querySearch) {
          list.innerHTML = `<div class="empty-state"><i class="fa-solid fa-magnifying-glass"></i><p>Nenhum termo de pesquisa fornecido.</p></div>`;
          return;
        }
        // Remove o '@' se existir e pesquisa por username
        const searchClean = querySearch.replace('@', '').trim();
        const { data } = await supabaseClient.from('profiles').select('id').ilike('username', `%${searchClean}%`).limit(50);
        if (data) userIds = data.map(p => p.id);
      }
      // 📌 LÓGICA DE BLOQUEADOS (NOVA)
      else if (listType === 'bloqueados') {
        const { data } = await supabaseClient.from('blocked_users').select('blocked_id').eq('blocker_id', currentUser);
        if (data) userIds = data.map(b => b.blocked_id);
      }
      // Outras listas
      else if (listType === 'seguidores') {
        const { data } = await supabaseClient.from('follows').select('follower_id').eq('following_id', currentUser);
        if (data) userIds = data.map(f => f.follower_id);
      } 
      else if (listType === 'a_seguir') {
        const { data } = await supabaseClient.from('follows').select('following_id').eq('follower_id', currentUser);
        if (data) userIds = data.map(f => f.following_id);
      } 
      else if (listType === 'amigos') {
        const { data } = await supabaseClient.from('friendships').select('requester_id, addressee_id').eq('status', 'aceite').or(`requester_id.eq.${currentUser},addressee_id.eq.${currentUser}`);
        if (data) userIds = data.map(f => f.requester_id === currentUser ? f.addressee_id : f.requester_id);
      } 
      else if (listType === 'clientes') {
        const { data } = await supabaseClient.from('orders').select('buyer_id').eq('seller_id', currentUser);
        if (data) userIds = [...new Set(data.map(o => o.buyer_id))];
      } 
      else if (listType === 'vendedores') {
        const { data } = await supabaseClient.from('orders').select('seller_id').eq('buyer_id', currentUser);
        if (data) userIds = [...new Set(data.map(o => o.seller_id))];
      }

      if (userIds.length === 0) {
        let icon = 'fa-users-slash';
        let msg = 'Nenhum utilizador encontrado nesta lista.';
        if (listType === 'bloqueados') { icon = 'fa-ban'; msg = 'Ainda não bloqueaste ninguém.'; }
        if (listType === 'pesquisa') { icon = 'fa-magnifying-glass'; msg = 'Nenhum utilizador encontrado com esse nome.'; }
        
        list.innerHTML = `<div class="empty-state"><i class="fa-solid ${icon}"></i><p>${msg}</p></div>`;
        return;
      }

      // Puxar os perfis (Limite aumentado para 1000)
      const { data: profiles, error } = await supabaseClient.from('profiles').select('id, username, avatar_url, is_premium').in('id', userIds).limit(1000);
      
      list.innerHTML = '';

      if (error || !profiles) {
        list.innerHTML = `<p style="color:red; text-align:center;">Erro ao carregar utilizadores.</p>`;
        return;
      }

      profiles.forEach(p => {
        const isPremium = p.is_premium;
        const verifiedIcon = isPremium ? '<i class="fa-solid fa-crown" style="color: #ffd700; font-size: 0.8rem;"></i>' : '';
        const avatar = p.avatar_url || 'default-avatar.png';
        
        // Define qual botão de ação mostrar
        let actionBtnHtml = '';
        if (listType === 'bloqueados') {
          actionBtnHtml = `<button class="user-action-btn danger" onclick="event.stopPropagation(); unblockUser('${p.id}')"><i class="fa-solid fa-check"></i> Desbloquear</button>`;
        } else if (p.id !== currentUser) {
          actionBtnHtml = `<button class="user-action-btn" onclick="event.stopPropagation(); window.location.href='conversa.html?seller_id=${p.id}'"><i class="fa-solid fa-comment"></i> Mensagem</button>`;
        }
        
        list.innerHTML += `
          <div class="user-item" onclick="window.location.href='perfil.html?id=${p.id}'">
            <img src="${escapeHtml(avatar)}" class="user-avatar">
            <div class="user-info">
              <div class="user-name">${escapeHtml(p.username)} ${verifiedIcon}</div>
              <div class="user-username">@${escapeHtml(p.username.toLowerCase().replace(/\s/g, ''))}</div>
            </div>
            ${actionBtnHtml}
          </div>
        `;
      });
    }

    // 🛠️ Função para Desbloquear
    async function unblockUser(userId) {
      if (!confirm('Tens a certeza que queres desbloquear este utilizador?')) return;
      
      const { error } = await supabaseClient.from('blocked_users').delete().eq('blocker_id', currentUser).eq('blocked_id', userId);
      
      if (error) {
        showToast('Erro ao desbloquear.', 'error');
      } else {
        showToast('Utilizador desbloqueado com sucesso!', 'success');
        init(); // Recarrega a lista
      }
    }

    init();