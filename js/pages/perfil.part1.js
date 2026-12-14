const LANGS = [{ code: 'pt', name: 'Português' }, { code: 'en', name: 'Inglês' }, { code: 'es', name: 'Espanhol' }, { code: 'fr', name: 'Francês' }, { code: 'de', name: 'Alemão' }, { code: 'it', name: 'Italiano' }, { code: 'ru', name: 'Russo' }, { code: 'ja', name: 'Japonês' }, { code: 'zh-CN', name: 'Chinês' }, { code: 'ar', name: 'Árabe' }, { code: 'sw', name: 'Suaíli' }, { code: 'ko', name: 'Coreano' }, { code: 'nl', name: 'Holandês' }, { code: 'tr', name: 'Turco' }, { code: 'hi', name: 'Hindi' }];
const PAGE_SIZE = 10;

let loggedInUser = null; let profileUser = null; let isMyProfile = false;
let isFollowing = false; let friendshipStatus = 'none';
let currentUsername = '';
let isGridView = false;
let postOffset = 0; let hasMorePosts = false;
let duelOffset = 0; let hasMoreDuels = false;
let editingPostId = null; let deletingPostId = null;

// ==========================================
// HELPERS
// ==========================================
async function createNotificationIfAllowed(receiverId, senderId, type, postId = null) {
  if (receiverId === senderId) return;
  try {
    const { data: profile } = await supabaseClient.from('profiles').select('notify_likes, notify_follows').eq('id', receiverId).single();
    if (!profile) return;
    if ((type === 'like' || type === 'comment') && profile.notify_likes === false) return;
    if ((type === 'follow' || type === 'friend') && profile.notify_follows === false) return;

    const notifData = { user_id: receiverId, sender_id: senderId, type };
    if (postId) notifData.post_id = postId;
    await supabaseClient.from('notifications').insert([notifData]);
  } catch (err) { console.error('Erro na notificação:', err); }
}

function formatKz(value) { return new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(value).replace('AOA', 'Kz'); }
function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `fly-toast ${type}`;
  toast.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i> ${message}`;
  document.body.appendChild(toast); void toast.offsetWidth; toast.classList.add('show');
  setTimeout(() => { toast.classList.remove('show'); setTimeout(() => toast.remove(), 300); }, 3000);
}
function closeModal(id) { document.getElementById(id).style.display = 'none'; }

window.addEventListener('scroll', () => {
  const wrapper = document.getElementById('profileTabsWrapper');
  const rect = wrapper.getBoundingClientRect();
  if (rect.top <= 0) wrapper.style.boxShadow = '0 5px 15px rgba(0,0,0,0.5)';
  else wrapper.style.boxShadow = 'none';
});

function copyUsername() { if (!currentUsername) return; navigator.clipboard.writeText('@' + currentUsername.toLowerCase().replace(/\s/g, '')); showToast('Username copiado!', 'success'); }

function toggleViewMode() {
  isGridView = !isGridView;
  const grid = document.getElementById('myPosts'); const btn = document.getElementById('btnToggleView');
  if (isGridView) { grid.classList.add('grid-mode'); btn.innerHTML = '<i class="fa-solid fa-list"></i>'; } 
  else { grid.classList.remove('grid-mode'); btn.innerHTML = '<i class="fa-solid fa-border-all"></i>'; }
  loadPosts(); 
}

function switchProfileTab(tab) {
  ['anuncios', 'publicacoes', 'duelos', 'gostos', 'saves'].forEach(t => {
    document.getElementById(`tab-${t}`).classList.remove('active');
    document.getElementById(`${t}Section`).style.display = 'none';
  });
  document.getElementById(`tab-${tab}`).classList.add('active');
  document.getElementById(`${tab}Section`).style.display = 'block';
  if (tab === 'publicacoes') document.getElementById('btnToggleView').style.display = 'block'; else document.getElementById('btnToggleView').style.display = 'none';
  if (tab === 'gostos') loadLikesOrSaves('likes');
  if (tab === 'saves') loadLikesOrSaves('saves');
}

async function updateBadges() {
  if (!loggedInUser) return;
  const { count: chatCount } = await supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', loggedInUser).eq('is_read', false);
  const chatBadge = document.getElementById('chat-badge');
  if (chatBadge) { if (chatCount > 0) { chatBadge.innerText = chatCount; chatBadge.style.display = 'flex'; } else { chatBadge.style.display = 'none'; } }
}

function updateProfileProgress(profile) {
  let points = 0; let maxPoints = 5; let nextTip = '';
  if (profile.avatar_url && !profile.avatar_url.includes('default-avatar')) points++; else if (!nextTip) nextTip = 'Adiciona uma foto de perfil.';
  if (profile.bio && profile.bio.length > 5) points++; else if (!nextTip) nextTip = 'Escreve uma biografia.';
  if (profile.cover_url) points++; else if (!nextTip) nextTip = 'Adiciona uma foto de capa.';
  if (profile.social_links && Object.keys(profile.social_links).length > 0) points++; else if (!nextTip) nextTip = 'Adiciona as tuas redes sociais.';
  
  const percent = Math.round((points / maxPoints) * 100);
  document.getElementById('profileProgressBox').style.display = 'block';
  document.getElementById('progressPercent').innerText = `${percent}%`;
  document.getElementById('progressBarFill').style.width = `${percent}%`;
  
  if (percent === 100) { document.getElementById('progressTip').innerHTML = 'Perfil completo! Excelente! ✨'; document.getElementById('progressBarFill').style.background = 'var(--success)'; } 
  else { document.getElementById('progressTip').innerHTML = `<strong>${nextTip}</strong>`; }
}

async function generateAchievements(profile, followers, friends, products, duelsCount, salesCount) {
  const container = document.getElementById('achievementsRow'); container.innerHTML = ''; let count = 0;
  if (profile.is_admin) { container.innerHTML += `<div class="achievement-badge ach-gold"><i class="fa-solid fa-shield-halved"></i> Admin</div>`; count++; }
  if (profile.is_premium) { container.innerHTML += `<div class="achievement-badge ach-gold"><i class="fa-solid fa-crown"></i> Premium</div>`; count++; }
  if (salesCount > 0) { container.innerHTML += `<div class="achievement-badge ach-green"><i class="fa-solid fa-store"></i> Vendedor</div>`; count++; }
  if (followers >= 10) { container.innerHTML += `<div class="achievement-badge ach-cyan"><i class="fa-solid fa-users"></i> Influenciador</div>`; count++; }
  if (friends >= 10) { container.innerHTML += `<div class="achievement-badge ach-purple"><i class="fa-solid fa-user-group"></i> Social</div>`; count++; }
  if (products >= 3) { container.innerHTML += `<div class="achievement-badge ach-cyan"><i class="fa-solid fa-tags"></i> Empreendedor</div>`; count++; }
  if (duelsCount >= 3) { container.innerHTML += `<div class="achievement-badge ach-purple"><i class="fa-solid fa-trophy"></i> Duelista</div>`; count++; }
  if (count > 0) container.style.display = 'flex';
}

async function loadProfile() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  loggedInUser = session.user.id;
  const urlParams = new URLSearchParams(window.location.search);
  const urlId = urlParams.get('id');
  profileUser = urlId ? urlId : loggedInUser;
  isMyProfile = (profileUser === loggedInUser);

  if (!isMyProfile) await supabaseClient.rpc('increment_profile_view', { profile_id: profileUser });

  updateBadges(); setInterval(updateBadges, 10000);

  let canViewContent = true; let isPrivate = false;

  try {
    const { data: profile } = await supabaseClient.from('profiles').select('username, avatar_url, bio, social_links, is_premium, is_admin, language, is_private, cover_url, profile_views, created_at').eq('id', profileUser).single();
    
    if (profile) {
      isPrivate = profile.is_private;
      currentUsername = profile.username;
      if (profile.cover_url) document.getElementById('coverImage').src = profile.cover_url;

      let badgesHtml = '';
      if (profile.is_premium) { badgesHtml += `<span style="color: #ffd700; margin-left: 5px;" title="Premium"><i class="fa-solid fa-crown"></i></span>`; document.getElementById('profileHeader').classList.add('premium-aura'); }
      if (profile.is_admin) badgesHtml += `<span style="color: var(--danger); margin-left: 5px;" title="Admin"><i class="fa-solid fa-shield-halved"></i></span>`;
      badgesHtml += `<i class="fa-solid fa-circle-check" style="color: var(--neon); font-size: 0.8rem; margin-left: 5px;"></i>`;
      
      document.getElementById('userName').innerHTML = `${profile.username || "Utilizador FLY"} ${badgesHtml}`;
      document.getElementById('userBio').innerText = profile.bio || "Sem biografia.";
      
      document.getElementById('userAvatar').src = profile.avatar_url || '../assets/default-avatar.png';
      
      if (profile.created_at) {
        const date = new Date(profile.created_at);
        const monthYear = date.toLocaleDateString('pt-PT', { month: 'long', year: 'numeric' });
        document.getElementById('memberDate').innerText = monthYear;
        document.getElementById('memberSince').style.display = 'flex';
      }

      const langName = LANGS.find(l => l.code === (profile.language || 'pt'))?.name || 'Português';
      document.getElementById('userLangDisplay').innerHTML = `<i class="fa-solid fa-globe"></i> Idioma: ${langName}`;
      if (profile.is_premium) document.getElementById('avatarRing').classList.add('premium-ring');

      const linksContainer = document.getElementById('socialLinks'); linksContainer.innerHTML = '';
      const currentSocialLinks = profile.social_links || {};
      if (currentSocialLinks.instagram) linksContainer.innerHTML += `<a href="${currentSocialLinks.instagram}" target="_blank" class="social-icon instagram"><i class="fa-brands fa-instagram"></i></a>`;
      if (currentSocialLinks.whatsapp) linksContainer.innerHTML += `<a href="${currentSocialLinks.whatsapp}" target="_blank" class="social-icon whatsapp"><i class="fa-brands fa-whatsapp"></i></a>`;
      if (currentSocialLinks.facebook) linksContainer.innerHTML += `<a href="${currentSocialLinks.facebook}" target="_blank" class="social-icon facebook"><i class="fa-brands fa-facebook-f"></i></a>`;

      if (isMyProfile) {
        document.getElementById('viewsStatBox').style.display = 'block';
        document.getElementById('countViews').innerText = profile.profile_views || 0;
      }

      const { data: stats } = await supabaseClient.rpc('get_profile_stats', { p_user_id: profileUser });
      
      if (stats) {
        document.getElementById('countFollowers').innerText = stats.followers || 0;
        document.getElementById('countFriends').innerText = stats.friends || 0;
        document.getElementById('countProducts').innerText = stats.products || 0;
        document.getElementById('avgRating').innerText = (stats.avg_rating || 0).toFixed(1);
        await generateAchievements(profile, stats.followers, stats.friends, stats.products, stats.duels, stats.sales);
      }
    }
  } catch (err) { console.error(err); }

  if (isMyProfile) {
    document.getElementById('userEmail').innerText = session.user.email;
    document.getElementById('ownerActions').style.display = 'flex';
    document.getElementById('editAvatarBtn').style.display = 'flex';
    document.getElementById('btnLogout').style.display = 'flex';
    document.getElementById('tab-gostos').style.display = 'block';
    document.getElementById('tab-saves').style.display = 'block';
    document.getElementById('headerSettings').innerHTML = `
      <i class="fa-solid fa-qrcode" onclick="showQRCode()" title="QR Code"></i>
      <i class="fa-solid fa-share-nodes" onclick="shareProfile()" title="Partilhar"></i>
      <a href="configuracoes.html"><i class="fa-solid fa-gear"></i></a>
    `;
  } else {
    document.getElementById('userEmail').style.display = 'none';
    document.getElementById('socialActions').style.display = 'flex';
    document.getElementById('headerSettings').innerHTML = `
      <i class="fa-solid fa-share-nodes" onclick="shareProfile()"></i>
      <i class="fa-solid fa-ellipsis-vertical" onclick="document.getElementById('profileOptionsModal').style.display='flex'"></i>
    `;
    await checkSocialStatus();
    if (isPrivate && !isFollowing) { canViewContent = false; }
  }

  document.getElementById('profileSkeleton').style.display = 'none';
  document.getElementById('profileContent').style.display = 'block';

  if (canViewContent) {
    document.getElementById('profileTabs').style.display = 'flex';
    document.getElementById('anunciosSection').style.display = 'block';
    document.getElementById('lockedState').style.display = 'none';
    await loadProducts(); await loadPosts(); await loadProfileDuels();
    if (isMyProfile) {
       const { data: profileFull } = await supabaseClient.from('profiles').select('avatar_url, bio, cover_url, social_links').eq('id', profileUser).single();
       updateProfileProgress(profileFull);
    }
  } else {
    document.getElementById('profileTabsWrapper').style.display = 'none';
    document.getElementById('anunciosSection').style.display = 'none';
    document.getElementById('publicacoesSection').style.display = 'none';
    document.getElementById('duelosSection').style.display = 'none';
    document.getElementById('gostosSection').style.display = 'none';
    document.getElementById('savesSection').style.display = 'none';
    document.getElementById('lockedState').style.display = 'block';
  }
}

function showQRCode() {
  const url = window.location.origin + '/perfil.html?id=' + profileUser;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(url)}&color=00ccff&bgcolor=030712`;
  document.getElementById('qrCodeImage').src = qrUrl;
  document.getElementById('qrCodeModal').style.display = 'flex';
}

async function togglePin(postId, isPinned) {
  if (!isPinned) await supabaseClient.from('posts').update({ is_pinned: false }).eq('user_id', loggedInUser).eq('is_pinned', true);
  const { error } = await supabaseClient.from('posts').update({ is_pinned: !isPinned }).eq('id', postId);
  if (error) { showToast('Erro ao fixar post.', 'error'); } else { showToast(isPinned ? 'Post removido do topo.' : 'Post fixado no topo!', 'success'); loadPosts(); }
}

async function loadLikesOrSaves(type) {
  const gridId = type === 'likes' ? 'myLikes' : 'mySaves';
  const grid = document.getElementById(gridId);
  grid.innerHTML = `<div class="skeleton-card"><div class="skeleton-text-profile"></div></div>`;

  let postIds = [];
  if (type === 'likes') {
    const { data } = await supabaseClient.from('likes').select('post_id').eq('user_id', profileUser);
    if (data) postIds = data.map(l => l.post_id);
  } else {
    const { data } = await supabaseClient.from('saved_posts').select('post_id').eq('user_id', profileUser);
    if (data) postIds = data.map(s => s.post_id);
  }

  if (postIds.length === 0) { 
    grid.innerHTML = `<div class="empty-state-premium"><i class="fa-regular fa-heart"></i><h4>Nada aqui ainda</h4><p>${type === 'likes' ? 'Quando gostares de um post, ele aparecerá aqui.' : 'Quando guardares um post, ele aparecerá aqui.'}</p></div>`; 
    return; 
  }

  const { data: posts } = await supabaseClient.from('posts').select('*').in('id', postIds).order('created_at', { ascending: false });
  grid.innerHTML = '';
  
  if (posts && posts.length > 0) {
    posts.forEach(post => {
      let mediaHtml = '';
      if (post.media_url) { 
        if (post.media_type === 'video') mediaHtml = `<video src="${post.media_url}" controls class="post-media"></video>`; 
        else mediaHtml = `<img src="${post.media_url}" class="post-media" onerror="this.src='https://via.placeholder.com/150?text=Erro+na+Foto'">`; 
      }
      const card = document.createElement('div'); card.className = 'post-card-profile';
      card.innerHTML = `${post.content ? `<div class="post-content-text">${post.content}</div>` : ''}${mediaHtml}`;
      grid.appendChild(card);
    });
  } else { grid.innerHTML = '<p style="color: var(--text-muted); text-align: center;">Não foi possível carregar.</p>'; }
}

async function denunciarPerfil() {
  const motivo = prompt('Qual o motivo da denúncia? (Ex: Spam, Assédio, Perfil Falso)');
  if (!motivo) return;
  const { error } = await supabaseClient.from('reports').insert([{ reporter_id: loggedInUser, target_id: profileUser, target_type: 'user', reason: motivo }]);
  if (error) { showToast('Erro ao enviar denúncia.', 'error'); } else { showToast('Denúncia enviada à administração.', 'success'); closeModal('profileOptionsModal'); }
}

async function bloquearPerfil() {
  if (!confirm('Tens a certeza que queres bloquear este utilizador?')) return;
  const { error } = await supabaseClient.from('blocks').insert([{ blocker_id: loggedInUser, blocked_id: profileUser }]);
  if (error) { showToast('Erro ao bloquear.', 'error'); } else { showToast('Utilizador bloqueado.', 'success'); closeModal('profileOptionsModal'); setTimeout(() => window.location.href = 'home.html', 1500); }
}

async function loadProfileDuels(loadMore = false) {
  const grid = document.getElementById('myDuels'); const btn = document.getElementById('btnLoadMoreDuels');
  if (!loadMore) { grid.innerHTML = `<div class="skeleton-card"><div class="skeleton-img-profile"></div><div class="skeleton-text-profile"></div></div>`; duelOffset = 0; } 
  else { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; btn.disabled = true; }

  const { data: duels } = await supabaseClient.from('duels').select(`*, duel_votes(choice)`).eq('creator_id', profileUser).order('created_at', { ascending: false }).range(duelOffset, duelOffset + PAGE_SIZE - 1);
  if (!loadMore) grid.innerHTML = '';

  if (duels && duels.length > 0) {
    duels.forEach(duel => {
      const totalVotes = duel.duel_votes.length; const isExpired = new Date() > new Date(duel.ends_at) || duel.status === 'finished';
      const typeA = duel.option_a_type || 'image';
      const typeB = duel.option_b_type || 'image';

      let mediaA = '';
      if (typeA === 'video') mediaA = `<video src="${duel.option_a_image}" autoplay loop muted playsinline style="width:100%; height:100px; object-fit:cover;"></video>`;
      else if (typeA === 'audio') mediaA = `<div style="height:100px; display:flex; align-items:center; justify-content:center; background:#111;"><i class="fa-solid fa-music" style="font-size:2rem; color:#a855f7;"></i></div>`;
      else mediaA = `<img src="${duel.option_a_image}" style="width:100%; height:100px; object-fit:cover;" onerror="this.src='https://via.placeholder.com/150?text=Erro'">`;

      let mediaB = '';
      if (typeB === 'video') mediaB = `<video src="${duel.option_b_image}" autoplay loop muted playsinline style="width:100%; height:100px; object-fit:cover;"></video>`;
      else if (typeB === 'audio') mediaB = `<div style="height:100px; display:flex; align-items:center; justify-content:center; background:#111;"><i class="fa-solid fa-music" style="font-size:2rem; color:#ec4899;"></i></div>`;
      else mediaB = `<img src="${duel.option_b_image}" style="width:100%; height:100px; object-fit:cover;" onerror="this.src='https://via.placeholder.com/150?text=Erro'">`;

      const card = document.createElement('div'); card.className = 'duel-card-profile';
      card.innerHTML = `
        <div class="question">${duel.question}</div>
        <div class="options">
          <div class="opt">${mediaA}<div class="name">${duel.option_a_text}</div></div>
          <div class="vs">VS</div>
          <div class="opt">${mediaB}<div class="name">${duel.option_b_text}</div></div>
        </div>
        <div class="footer">
          <div class="stats"><div><i class="fa-solid fa-users"></i> ${totalVotes} votos</div><div><i class="fa-solid fa-clock"></i> ${isExpired ? 'Encerrado' : 'Ativo'}</div></div>
          <button class="btn-open" onclick="window.location.href='duelo.html?id=${duel.id}'">${isExpired ? 'Ver Resultados' : 'Votar'}</button>
        </div>`;
      grid.appendChild(card);
    });
    duelOffset += duels.length; hasMoreDuels = duels.length === PAGE_SIZE; btn.style.display = hasMoreDuels ? 'block' : 'none';
  } else {
    if (!loadMore) grid.innerHTML = '<p style="color: var(--text-muted); text-align: center;">Nenhum duelo criado ainda.</p>';
    btn.style.display = 'none';
  }
  if (loadMore) { btn.innerHTML = 'Carregar mais duelos'; btn.disabled = false; }
}

async function loadProducts() {
  const grid = document.getElementById('myProducts');
  grid.innerHTML = `<div class="skeleton-card"><div class="skeleton-img-profile"></div><div class="skeleton-text-profile"></div><div class="skeleton-text-profile short"></div></div>`;
  try {
    const { data: products } = await supabaseClient.from('products').select('id, name, price, image_url').eq('seller_id', profileUser).eq('status', 'ativo').order('created_at', { ascending: false });
    if (products && products.length > 0) {
      document.getElementById('countProducts').innerText = products.length; grid.innerHTML = '';
      products.forEach(product => {
        const card = document.createElement('div'); card.className = 'product-card';
        card.onclick = () => window.location.href = `produto.html?id=${product.id}`;
        
        card.innerHTML = `<img src="${product.image_url || 'https://via.placeholder.com/150?text=Sem+Foto'}" onerror="this.src='https://via.placeholder.com/150?text=Erro+na+Foto'" class="product-image"><div class="product-info"><div class="product-title">${product.name}</div><div class="product-price">${formatKz(product.price)}</div></div>`;
        
        grid.appendChild(card);
      });
    } else { grid.innerHTML = '<p style="color: var(--text-muted); grid-column: span 2; text-align: center;">Nenhum anúncio ativo.</p>'; }
  } catch (err) { grid.innerHTML = 'Erro ao carregar.'; }
}

async function loadPosts(loadMore = false) {
  const grid = document.getElementById('myPosts'); const btn = document.getElementById('btnLoadMorePosts');
  if (!loadMore) { grid.innerHTML = `<div class="skeleton-card"><div class="skeleton-text-profile"></div></div>`; postOffset = 0; if (isGridView) grid.classList.add('grid-mode'); else grid.classList.remove('grid-mode'); } 
  else { btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; btn.disabled = true; }

  const { data: posts } = await supabaseClient.from('posts').select('*').eq('user_id', profileUser).order('is_pinned', { ascending: false }).order('created_at', { ascending: false }).range(postOffset, postOffset + PAGE_SIZE - 1);
  if (!loadMore) grid.innerHTML = '';

  if (posts && posts.length > 0) {
    posts.forEach(post => {
      let mediaHtml = '';
      if (post.media_url) { 
        if (post.media_type === 'video') mediaHtml = `<video src="${post.media_url}" controls class="post-media"></video>`; 
        else mediaHtml = `<img src="${post.media_url}" class="post-media" onerror="this.src='https://via.placeholder.com/150?text=Erro+na+Foto'">`; 
      }
      const isPinned = post.is_pinned; const pinnedIcon = isPinned ? `<i class="fa-solid fa-thumbtack pinned-icon"></i>` : '';
      const actionsHtml = isMyProfile ? `<div class="post-manage-actions"><button class="btn-manage btn-pin" onclick="togglePin('${post.id}', ${isPinned})"><i class="fa-solid fa-thumbtack"></i> ${isPinned ? 'Desafixar' : 'Fixar'}</button><button class="btn-manage btn-edit" onclick="openEditPostModal('${post.id}', '${(post.content || '').replace(/'/g, "\\'")}')"><i class="fa-solid fa-pen"></i> Editar</button><button class="btn-manage btn-delete" onclick="openDeletePostModal('${post.id}')"><i class="fa-solid fa-trash"></i> Apagar</button></div>` : '';
      const gridOverlay = isGridView ? `<div class="grid-overlay"><i class="fa-solid fa-expand"></i></div>` : '';
      const card = document.createElement('div'); card.className = `post-card-profile ${isPinned ? 'pinned' : ''}`;
      card.onclick = () => { if(isGridView) showToast('Clica na Home para ver o post completo.', 'success'); };
      card.innerHTML = `${gridOverlay}${pinnedIcon}${post.content ? `<div class="post-content-text">${post.content}</div>` : ''}${mediaHtml}${actionsHtml}`;
      grid.appendChild(card);
    });
    postOffset += posts.length; hasMorePosts = posts.length === PAGE_SIZE; btn.style.display = hasMorePosts ? 'block' : 'none';
  } else {
    if (!loadMore) grid.innerHTML = '<p style="color: var(--text-muted); text-align: center;">Nenhuma publicação ainda.</p>';
    btn.style.display = 'none';
  }
  if (loadMore) { btn.innerHTML = 'Carregar mais publicações'; btn.disabled = false; }
}

async function checkSocialStatus() {
  const { data: follow } = await supabaseClient.from('follows').select('*').eq('follower_id', loggedInUser).eq('following_id', profileUser).maybeSingle();
  isFollowing = !!follow; updateFollowButton();
  const { data: friendship } = await supabaseClient.from('friendships').select('*').or(`and(requester_id.eq.${loggedInUser},addressee_id.eq.${profileUser}),and(requester_id.eq.${profileUser},addressee_id.eq.${loggedInUser})`).maybeSingle();
  if (friendship) { if (friendship.status === 'aceite') friendshipStatus = 'aceite'; else if (friendship.status === 'pendente') friendshipStatus = 'pendente'; } else { friendshipStatus = 'none'; }
  updateFriendButton();
}

function updateFollowButton() {
  const btn = document.getElementById('btnFollow');
  if (isFollowing) { btn.classList.add('following'); btn.innerHTML = '<i class="fa-solid fa-check"></i> A Seguir'; } 
  else { btn.classList.remove('following'); btn.innerHTML = '<i class="fa-solid fa-user-plus"></i> Seguir'; }
}

function updateFriendButton() {
  const btn = document.getElementById('btnFriend'); btn.className = 'btn-social btn-friend';
  if (friendshipStatus === 'aceite') { btn.classList.add('friends'); btn.innerHTML = '<i class="fa-solid fa-user-check"></i> Amigos'; btn.disabled = true; } 
  else if (friendshipStatus === 'pendente') { btn.classList.add('pending'); btn.innerHTML = '<i class="fa-solid fa-clock"></i> Pendente'; btn.disabled = true; } 
  else { btn.innerHTML = '<i class="fa-solid fa-user-group"></i> Adicionar'; btn.disabled = false; }
}

async function toggleFollow() {
  if (isFollowing) { 
    await supabaseClient.from('follows').delete().eq('follower_id', loggedInUser).eq('following_id', profileUser); 
    isFollowing = false; 
  } else { 
    await supabaseClient.from('follows').insert([{ follower_id: loggedInUser, following_id: profileUser }]); 
    isFollowing = true; 
    await createNotificationIfAllowed(profileUser, loggedInUser, 'follow');
  }
  updateFollowButton(); loadProfile();
}

async function sendFriendRequest() {
  if (friendshipStatus !== 'none') return;
  const btn = document.getElementById('btnFriend'); btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  const { error } = await supabaseClient.from('friendships').insert([{ requester_id: loggedInUser, addressee_id: profileUser, status: 'pendente' }]);
  if (error) { showToast('Erro ao enviar pedido: ' + error.message, 'error'); updateFriendButton(); } 
  else { 
    friendshipStatus = 'pendente'; 
    updateFriendButton(); 
    await createNotificationIfAllowed(profileUser, loggedInUser, 'friend');
  }
}

function goToChat() { window.location.href = `conversa.html?seller_id=${profileUser}`; }
function openDeletePostModal(postId) { deletingPostId = postId; document.getElementById('deletePostConfirmModal').style.display = 'flex'; }

async function executeDeletePost() {
  if (!deletingPostId) return;
  const { error } = await supabaseClient.from('posts').delete().eq('id', deletingPostId);
  if (error) { showToast('Erro ao apagar publicação.', 'error'); } else { showToast('Publicação apagada.', 'success'); closeModal('deletePostConfirmModal'); loadPosts(); }
}

function openEditPostModal(postId, currentContent) { editingPostId = postId; document.getElementById('editPostText').value = currentContent; document.getElementById('editPostModal').style.display = 'flex'; }

async function savePostEdit() {
  if (!editingPostId) return;
  const newContent = document.getElementById('editPostText').value.trim(); const btn = document.getElementById('btnSavePostEdit');
  btn.innerHTML = 'A guardar...'; btn.disabled = true;
  const { error } = await supabaseClient.from('posts').update({ content: newContent }).eq('id', editingPostId);
  btn.innerHTML = 'Guardar'; btn.disabled = false;
  if (error) { showToast('Erro ao editar.', 'error'); } else { showToast('Publicação atualizada!', 'success'); closeModal('editPostModal'); loadPosts(); }
}

async function shareProfile() {
  const url = window.location.href;
  if (navigator.share) { try { await navigator.share({ title: 'FLY', text: 'Vê o meu perfil no FLY!', url: url }); return; } catch (err) {} }
  try { await navigator.clipboard.writeText(url); showToast('Link do perfil copiado!', 'success'); } catch (err) { showToast('Erro ao copiar link.', 'error'); }
}

async function logout() { if(confirm('Terminar sessão?')) { await supabaseClient.auth.signOut(); window.location.href = 'index.html'; } }

loadProfile();