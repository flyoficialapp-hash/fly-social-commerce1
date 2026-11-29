let currentUser = null;
let currentTab = 'todos';
let myFollowingIds = []; let myFollowerIds = []; let myFriendIds = []; let myClientIds = []; let mySellerIds = [];
let allChatItems = [];

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast);
  void toast.offsetWidth;
  toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}

function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const overlay = document.getElementById('sidebarOverlay');
  sidebar.classList.toggle('open');
  if (sidebar.classList.contains('open')) { overlay.style.display = 'block'; }
  else { overlay.style.display = 'none'; }
}

async function updateBadges() {
  if (!currentUser) return;
  const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', currentUser).eq('is_read', false);
  const chatBadge = document.getElementById('chat-badge');
  if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }

  const { count: reqCount } = await supabaseClient.from('friendships').select('*', { count: 'exact', head: true }).eq('addressee_id', currentUser).eq('status', 'pendente');
  const sidebarBadge = document.getElementById('sidebarFriendRequests');
  if (sidebarBadge) {
    if (reqCount > 0) { sidebarBadge.innerText = reqCount; sidebarBadge.style.display = 'inline-block'; }
    else { sidebarBadge.style.display = 'none'; }
  }
}

function setupBadgesRealtime() {
  supabaseClient.channel('chat-badges-listen')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${currentUser}` }, () => {
      updateBadges();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships', filter: `addressee_id=eq.${currentUser}` }, () => {
      updateBadges();
    })
    .subscribe();
}

async function init() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;

  const { data: me } = await supabaseClient.from('profiles').select('avatar_url').eq('id', currentUser).single();
  if (me && me.avatar_url) document.getElementById('myHeaderAvatar').src = me.avatar_url;

  updateBadges(); 
  setupBadgesRealtime();

  const { data: follows } = await supabaseClient.from('follows').select('following_id').eq('follower_id', currentUser);
  if (follows) myFollowingIds = follows.map(f => f.following_id);
  const { data: followers } = await supabaseClient.from('follows').select('follower_id').eq('following_id', currentUser);
  if (followers) myFollowerIds = followers.map(f => f.follower_id);
  const { data: friends } = await supabaseClient.from('friendships').select('requester_id, addressee_id').eq('status', 'aceite').or(`requester_id.eq.${currentUser},addressee_id.eq.${currentUser}`);
  if (friends) { myFriendIds = friends.map(f => f.requester_id === currentUser ? f.addressee_id : f.requester_id); }

  const { data: orders } = await supabaseClient.from('orders').select('buyer_id, seller_id').or(`buyer_id.eq.${currentUser},seller_id.eq.${currentUser}`);
  if (orders) {
    orders.forEach(o => {
      if (o.seller_id === currentUser) myClientIds.push(o.buyer_id);
      if (o.buyer_id === currentUser) mySellerIds.push(o.seller_id);
    });
  }

  await loadActiveFriends();
  await loadChats();
}

async function loadActiveFriends() {
  const container = document.getElementById('activeFriendsList');
  if (myFriendIds.length === 0) {
    container.innerHTML = '<p style="color:var(--text-muted); font-size:0.85rem;">Adiciona amigos para os veres aqui.</p>';
    return;
  }

  const { data: profiles } = await supabaseClient.from('profiles').select('id, username, avatar_url').in('id', myFriendIds).limit(10);
  
  container.innerHTML = '';
  if (profiles) {
    profiles.forEach((p, index) => {
      const hasRing = index === 0 ? 'has-ring' : '';
      container.innerHTML += `
        <div class="active-friend-item" onclick="window.location.href='conversa.html?seller_id=${p.id}'">
          <div class="active-friend-avatar-container">
            <img src="${p.avatar_url || '../assets/default-avatar.png'}" class="active-friend-avatar ${hasRing}">
            <div class="active-friend-dot"></div>
          </div>
          <span class="active-friend-name">${p.username.split(' ')[0]}</span>
        </div>
      `;
    });
  }
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.chat-tab').forEach(el => el.classList.remove('active'));
  document.getElementById(`tab-${tab}`).classList.add('active');
  renderChats();
}

async function loadChats() {
  const chatList = document.getElementById('chatList');
  
  const { data: messages, error } = await supabaseClient.from('messages').select('*').or(`sender_id.eq.${currentUser},receiver_id.eq.${currentUser}`).order('created_at', { ascending: false });
  
  if (error) { chatList.innerHTML = `<p style="color:red; text-align:center;">Erro ao carregar.</p>`; showToast('Erro ao carregar conversas.', 'error'); return; }
  
  if (!messages || messages.length === 0) { 
    chatList.innerHTML = `<div class="empty-state"><i class="fa-regular fa-comment-dots"></i><p>Ainda não tens conversas.</p></div>`; 
    return; 
  }

  const contacts = {};
  messages.forEach(msg => {
    const contactId = msg.sender_id === currentUser ? msg.receiver_id : msg.sender_id;
    if (!contacts[contactId]) contacts[contactId] = { lastMsg: msg, unread: 0 };
    if (msg.receiver_id === currentUser && msg.is_read === false) contacts[contactId].unread++;
  });

  const contactIds = Object.keys(contacts);
  // ✅ Adicionado hide_online_status à query
  const { data: profiles } = await supabaseClient.from('profiles').select('id, username, avatar_url, is_premium, hide_online_status').in('id', contactIds);
  
  const profileMap = {};
  if (profiles) profiles.forEach(p => profileMap[p.id] = p);

  allChatItems = Object.entries(contacts).map(([contactId, data]) => {
    return {
      contactId,
      profile: profileMap[contactId] || { username: 'Utilizador FLY', avatar_url: '../assets/default-avatar.png', hide_online_status: false },
      lastMsg: data.lastMsg,
      unread: data.unread
    };
  });

  renderChats();
}

function renderChats(searchQuery = '') {
  const chatList = document.getElementById('chatList');
  let filtered = allChatItems;

  if (currentTab === 'amigos') { filtered = filtered.filter(c => myFriendIds.includes(c.contactId)); } 
  else if (currentTab === 'seguidores') { filtered = filtered.filter(c => myFollowingIds.includes(c.contactId) || myFollowerIds.includes(c.contactId)); } 
  else if (currentTab === 'clientes') { filtered = filtered.filter(c => myClientIds.includes(c.contactId)); } 
  else if (currentTab === 'vendedores') { filtered = filtered.filter(c => mySellerIds.includes(c.contactId)); }

  if (searchQuery) {
    filtered = filtered.filter(c => c.profile.username.toLowerCase().includes(searchQuery.toLowerCase()));
  }

  if (filtered.length === 0) {
    chatList.innerHTML = `<div class="empty-state"><i class="fa-regular fa-comments"></i><p>Nenhuma conversa encontrada.</p></div>`;
    return;
  }

  chatList.innerHTML = '';
  filtered.forEach(item => {
    const name = item.profile.username;
    const avatar = item.profile.avatar_url || '../assets/default-avatar.png';
    const time = new Date(item.lastMsg.created_at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    const isPremium = item.profile.is_premium;
    const verifiedIcon = isPremium ? '<i class="fa-solid fa-crown" style="color: #ffd700; font-size: 0.8rem;"></i>' : '<i class="fa-solid fa-circle-check" style="color: var(--neon); font-size: 0.8rem;"></i>';

    // ✅ NOVO: Respeita o hide_online_status
    const isHidden = item.profile.hide_online_status;
    const dotHtml = isHidden ? `<div class="online-dot" style="background: var(--text-muted); box-shadow: none;"></div>` : `<div class="online-dot"></div>`;

    const chatItem = document.createElement('div');
    chatItem.className = 'chat-item';
    chatItem.onclick = () => window.location.href = `conversa.html?seller_id=${item.contactId}`;
    chatItem.innerHTML = `
      <div class="chat-avatar-container">
        <img src="${avatar}" class="chat-avatar">
        ${dotHtml}
      </div>
      <div class="chat-info">
        <div class="chat-name-row">
          <div class="chat-name">${name} ${verifiedIcon}</div>
          <div class="chat-time">${time}</div>
        </div>
        <div class="chat-last-msg">${item.lastMsg.content || 'Enviou um ficheiro'}</div>
      </div>
      <div class="chat-actions-right">
        <div class="action-icons">
          <i class="fa-solid fa-phone phone" onclick="event.stopPropagation(); startCall('${item.contactId}', 'audio')"></i>
          <i class="fa-solid fa-video video" onclick="event.stopPropagation(); startCall('${item.contactId}', 'video')"></i>
        </div>
        ${item.unread > 0 ? `<div class="unread-badge">${item.unread}</div>` : ''}
      </div>
    `;
    chatList.appendChild(chatItem);
  });
}

function searchChats(query) { renderChats(query); }

async function startCall(receiverId, type) {
  const { data: call, error } = await supabaseClient.from('calls').insert([{
    caller_id: currentUser, receiver_id: receiverId, type: type, status: 'ringing'
  }]).select().single();
  if (error) { showToast('Erro ao ligar: ' + error.message, 'error'); return; }
  window.location.href = `chamada.html?user_id=${receiverId}&type=${type}&call_id=${call.id}&role=caller`;
}

init();