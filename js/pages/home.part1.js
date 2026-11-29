let currentUser = null;
let selectedMediaFile = null; 
let selectedMediaType = null; 
let selectedCoverFile = null;
let currentRemixOfId = null;
let isRemixMode = false; 
let allPosts = []; let storyTimer;
let actionSheetPostId = null;
let actionSheetMediaUrl = null; 
let currentPostData = null;
let currentShareData = null;
const PAGE_SIZE = 10;
let lastCreatedAt = null; 
let hasMoreFeed = true;
let isLoadingFeed = false;
let myFollowingIds = [];
let startY = 0;
let isPulling = false;
const PTR_THRESHOLD = 80;
let clickTimeout = null;
let videoObserver = null;
let badgeDebounceTimer = null;
let expandedPosts = new Set();
let currentFeedTab = 'parati';
let activeReactionPostId = null;

let currentVideoQuality = localStorage.getItem('fly_video_quality') || 'auto';
let activeVideoElement = null;

// Variáveis do Remix
let remixStream = null, remixRecorder = null, remixChunks = [], remixFacingMode = 'user';
let remixRecordedBlob = null, remixPreviewUrl = null, remixDrawFrame = null, remixStopTimer = null;
let remixAudioContext = null, remixAudioDestination = null, remixOriginalAudioStream = null;
let remixQuality = 'balanced';

// ==========================================
// HEADER DINÂMICO & SCROLL
// ==========================================
window.addEventListener('scroll', () => {
  const header = document.getElementById('mainHeader');
  if (header) {
    if (window.scrollY > 50) header.classList.add('scrolled');
    else header.classList.remove('scrolled');
  }

  const scrollBtn = document.getElementById('scrollTopBtn');
  if (scrollBtn) {
    if (window.scrollY > 500) scrollBtn.classList.add('show');
    else scrollBtn.classList.remove('show');
  }

  if (isLoadingFeed || !hasMoreFeed) return;
  const scrollPosition = window.innerHeight + window.scrollY;
  if (scrollPosition >= document.body.offsetHeight - 200) loadFeed(true);
});

// Fechar seletor de reações ao clicar fora
document.addEventListener('click', (e) => {
  const picker = document.getElementById('reactionPicker');
  if (picker && picker.classList.contains('show') && !picker.contains(e.target) && !e.target.closest('.reaction-display')) {
    picker.classList.remove('show');
    activeReactionPostId = null;
  }
});

// ==========================================
// GAMIFICAÇÃO
// ==========================================
function updateGamification() {
  const xpEl = document.getElementById('xpText');
  const fillEl = document.getElementById('xpFill');
  if (xpEl && fillEl) {
    const xp = 450; const maxXp = 1000; const pct = (xp / maxXp) * 100;
    xpEl.innerText = `${xp} / ${maxXp} XP`;
    fillEl.style.width = `${pct}%`;
  }
}

// ==========================================
// SISTEMA DE REAÇÕES (FIXED PICKER)
// ==========================================
function openReactionPicker(postId, event) {
  event.stopPropagation();
  activeReactionPostId = postId;
  const picker = document.getElementById('reactionPicker');
  const rect = event.currentTarget.getBoundingClientRect();
  
  // Calcula largura aproximada do picker para não sair do ecrã
  // Em mobile, 7 emojis * ~40px + gaps = ~320px
  const pickerWidth = Math.min(window.innerWidth - 20, 340);
  
  let left = rect.left + (rect.width / 2) - (pickerWidth / 2);
  left = Math.max(10, Math.min(left, window.innerWidth - pickerWidth - 10));
  
  picker.style.bottom = (window.innerHeight - rect.top + 10) + 'px';
  picker.style.left = left + 'px';
  
  picker.classList.toggle('show');
}

async function submitReaction(emoji, element) {
  if (!activeReactionPostId) return;
  const postId = activeReactionPostId;
  document.getElementById('reactionPicker').classList.remove('show');
  
  const display = document.getElementById(`reaction-display-${postId}`);
  const countSpan = document.getElementById(`reaction-count-${postId}`);
  const currentCount = parseInt(countSpan.innerText) || 0;
  const wasLiked = display.innerText !== '🤍';

  // UI Otimista
  if (wasLiked && display.innerText === emoji) {
     display.innerText = '🤍';
     countSpan.innerText = Math.max(0, currentCount - 1);
  } else {
     if (!wasLiked) countSpan.innerText = currentCount + 1;
     display.innerText = emoji;
  }
  display.classList.remove('pop'); void display.offsetWidth; display.classList.add('pop');

  try {
    const { data: existing } = await supabaseClient.from('likes').select('id, reaction_type').eq('post_id', postId).eq('user_id', currentUser).maybeSingle();
    
    if (existing) {
      if (existing.reaction_type === emoji) {
        await supabaseClient.from('likes').delete().eq('id', existing.id);
      } else {
        await supabaseClient.from('likes').update({ reaction_type: emoji }).eq('id', existing.id);
      }
    } else {
      await supabaseClient.from('likes').insert([{ post_id: postId, user_id: currentUser, reaction_type: emoji }]);
    }
  } catch (err) {
    console.error('Erro na reação:', err);
    showToast('Erro ao reagir.', 'error');
  }
  activeReactionPostId = null;
}

// ==========================================
// FUNÇÕES UTILITÁRIAS E DE RENDERIZAÇÃO
// ==========================================
function formatPostContent(text) {
  if (!text) return '';
  let formatted = escapeHtml(text);
  formatted = formatted.replace(/#(\w+)/g, '<a href="#" class="hashtag" onclick="searchHashtag(\'#$1\'); return false;">#$1</a>');
  formatted = formatted.replace(/@(\w+)/g, '<a href="#" class="mention" onclick="searchMention(\'@$1\'); return false;">@$1</a>');
  return formatted;
}

function renderPostText(post) {
  if (!post.content) return '';
  const formattedText = formatPostContent(post.content);
  const isLong = post.content.length > 150;
  const isExpanded = expandedPosts.has(post.id);
  if (!isLong) return `<div class="post-content-text">${formattedText}</div>`;
  if (isExpanded) return `<div class="post-content-text">${formattedText} <span class="read-more-btn" onclick="toggleReadMore('${post.id}')">Ler menos</span></div>`;
  const truncated = post.content.substring(0, 150);
  return `<div class="post-content-text">${formatPostContent(truncated)}... <span class="read-more-btn" onclick="toggleReadMore('${post.id}')">Ler mais</span></div>`;
}

function toggleReadMore(postId) {
  if (expandedPosts.has(postId)) expandedPosts.delete(postId); else expandedPosts.add(postId);
  const postCard = document.getElementById(`post-${postId}`);
  if (postCard) {
    const postData = allPosts.find(p => p.id === postId);
    if (postData) { 
      const contentDiv = postCard.querySelector('.post-content-text'); 
      if (contentDiv) contentDiv.outerHTML = renderPostText(postData); 
    }
  }
}

function searchHashtag(tag) { openSearch(); const input = document.querySelector('#searchModal input'); if (input) { input.value = tag; input.focus(); } filterPosts(tag); }
function searchMention(username) { showToast(`A procurar por ${username}...`, 'success'); window.location.href = `lista_usuarios.html?type=pesquisa&q=${encodeURIComponent(username)}`; }

function handleVideoError(videoElement) {
  videoElement.style.display = 'none';
  const parent = videoElement.parentElement;
  const errorDiv = document.createElement('div');
  errorDiv.style.cssText = 'padding: 40px; text-align: center; color: #888; background: rgba(0,0,0,0.5); display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%;';
  errorDiv.innerHTML = '<i class="fa-solid fa-video-slash" style="font-size: 2rem; margin-bottom: 10px;"></i><br>Vídeo indisponível';
  const mediaContainer = parent.querySelector('.post-media-container');
  if (mediaContainer) mediaContainer.style.height = '200px';
  videoElement.parentNode.insertBefore(errorDiv, videoElement);
}

function updateVideoProgress(video) { 
  if (video.duration) { 
    const percent = (video.currentTime / video.duration) * 100; 
    const progressBar = video.parentElement.querySelector('.video-progress-bar'); 
    if (progressBar) progressBar.style.width = percent + '%'; 
  } 
}

function setupVideoObserver() {
  if (!videoObserver) {
    videoObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        const video = entry.target;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.6) { 
          const playWhenReady = () => video.play().catch(e => console.log('Autoplay bloqueado:', e)); 
          if (video.readyState >= 2) playWhenReady(); 
          else video.addEventListener('canplay', playWhenReady, { once: true }); 
        } 
        else { video.pause(); }
      });
    }, { threshold: 0.6 });
  }
  document.querySelectorAll('.autoplay-video:not([data-observed])').forEach(v => { videoObserver.observe(v); v.setAttribute('data-observed', 'true'); });
}

function toggleVideoMute(btn) {
  const video = btn.parentElement.querySelector('video'); if (!video) return;
  if (video.muted) { 
    video.muted = false; btn.innerHTML = '<i class="fa-solid fa-volume-high"></i>'; 
    document.querySelectorAll('video').forEach(v => { 
      if (v !== video) { v.muted = true; const otherBtn = v.parentElement.querySelector('.video-mute-btn'); if (otherBtn) otherBtn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>'; } 
    }); 
  } else { video.muted = true; btn.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>'; }
}

// ==========================================
// RENDERIZAÇÃO DO FEED
// ==========================================
function renderPostCard(post, feed) {
  const userReaction = post.user_reaction || (post.is_liked ? '❤️' : '🤍');
  const likeCount = post.likes_count || 0;
  const isSaved = post.is_saved;
  
  const authorName = post.author_username || 'Utilizador FLY'; 
  const authorAvatar = post.author_avatar || '../assets/default-avatar.png';
  const verifiedIcon = post.author_is_premium ? '<i class="fa-solid fa-crown" style="color: #ffd700; font-size: 0.8rem;"></i>' : '<i class="fa-solid fa-circle-check" style="color: var(--neon); font-size: 0.8rem;"></i>';
  const optionsBtn = `<div class="post-options" onclick="openActionSheet('${post.id}', ${post.is_liked}, ${isSaved}, '${post.author_id}', '${escapeHtml(post.media_url || '')}', '${post.media_type || ''}')"><i class="fa-solid fa-ellipsis-vertical"></i></div>`;

  let mediaHtml = '';
  if (post.media_url) { 
    if (post.media_type === 'video') { 
      let remixBadge = post.remix_of ? `<div class="remix-badge"><i class="fa-solid fa-shuffle"></i> Remix</div>` : '';
      const posterAttr = post.thumbnail_url ? `poster="${escapeHtml(post.thumbnail_url)}"` : '';
      mediaHtml = `
        <div class="post-media-container" onclick="handleMediaClick(event, '${post.id}', ${post.is_liked}, '${escapeHtml(post.media_url)}', 'video')">
          ${remixBadge}
          <div class="heart-anim" id="heart-anim-${post.id}"><i class="fa-solid fa-heart" style="color: #ff3366;"></i></div>
          <video src="${escapeHtml(post.media_url)}" ${posterAttr} class="post-media autoplay-video" preload="metadata" loop muted playsinline onerror="handleVideoError(this)" ontimeupdate="updateVideoProgress(this)"></video>
          <div class="video-progress-container"><div class="video-progress-bar"></div></div>
          <div class="video-mute-btn" onclick="event.stopPropagation(); toggleVideoMute(this)"><i class="fa-solid fa-volume-xmark"></i></div>
        </div>`; 
    } else { 
      mediaHtml = `<div class="post-media-container" onclick="handleMediaClick(event, '${post.id}', ${post.is_liked}, '${escapeHtml(post.media_url)}', 'image')"><div class="heart-anim" id="heart-anim-${post.id}"><i class="fa-solid fa-heart" style="color: #ff3366;"></i></div><img src="${escapeHtml(post.media_url)}" class="post-media" onerror="this.src='https://via.placeholder.com/400x400?text=Erro+na+Foto'"></div>`; 
    } 
  }

  // BOTÃO DE REMIX ADICIONADO AQUI (Só para vídeos)
  const remixBtn = post.media_type === 'video' ? `
    <div class="action-group" onclick="event.stopPropagation(); startRemix('${post.id}', '${escapeHtml(post.author_username)}')">
      <i class="fa-solid fa-shuffle" style="color: #a855f7;"></i>
      <span>Remix</span>
    </div>
  ` : '';

  const card = document.createElement('div'); 
  card.className = post.media_url ? 'post-card' : 'post-card text-only'; 
  card.id = `post-${post.id}`;
  
  card.innerHTML = `
    <div class="post-header">
      <img src="${escapeHtml(authorAvatar)}" onclick="window.location.href='perfil.html?id=${post.author_id}'">
      <div class="post-header-info" onclick="window.location.href='perfil.html?id=${post.author_id}'"><h4>${escapeHtml(authorName)} ${verifiedIcon}</h4><span>${timeAgo(post.created_at)} • <i class="fa-solid fa-globe"></i></span></div>
      ${optionsBtn}
    </div>
    
    ${mediaHtml}
    
    <div class="post-overlay-content">
      ${renderPostText(post)}
      
      <div class="post-actions-floating">
        <div class="action-group reaction-btn">
          <span class="reaction-display" id="reaction-display-${post.id}" data-prev="${userReaction}" onclick="openReactionPicker('${post.id}', event)" oncontextmenu="openReactionPicker('${post.id}', event); return false;">${userReaction}</span>
          <span id="reaction-count-${post.id}">${likeCount}</span>
        </div>
        <div class="action-group" onclick="toggleComments('${post.id}')">
          <i class="fa-regular fa-comment"></i>
          <span>Comentar</span>
        </div>
        ${remixBtn}
        <div class="action-group" onclick="openShareSheet('${escapeHtml(post.content)}', '${escapeHtml(post.media_url || '')}')">
          <i class="fa-solid fa-share"></i>
          <span>Partilhar</span>
        </div>
        <div class="action-group" onclick="toggleSave('${post.id}', ${isSaved})">
          <i class="${isSaved ? 'fa-solid' : 'fa-regular'} fa-bookmark ${isSaved ? 'saved' : ''}" id="save-icon-${post.id}"></i>
        </div>
      </div>
    </div>

    <div class="comments-section" id="comments-${post.id}"><div id="comments-list-${post.id}"></div>
      <div class="comment-input-area"><input type="text" id="comment-input-${post.id}" placeholder="Escreve um comentário..."><button onclick="addComment('${post.id}', '${post.author_id}')"><i class="fa-solid fa-paper-plane"></i></button></div>
    </div>`;
  feed.appendChild(card);
}

function renderDuelCard(duel, feed) {
  const creatorName = duel.author_username || 'Utilizador FLY'; const creatorAvatar = duel.author_avatar || '../assets/default-avatar.png';
  const votesA = duel.votes_a || 0; const votesB = duel.votes_b || 0; const totalVotes = votesA + votesB;
  const now = new Date(); const endsAt = new Date(duel.ends_at); const diffMs = endsAt - now;
  const diffHrs = Math.floor(diffMs / 3600000); const diffMins = Math.floor((diffMs % 3600000) / 60000);
  let timeString = diffHrs > 0 ? `${diffHrs}h ${diffMins}m` : `${diffMins}m`;
  const typeA = duel.option_a_type || 'image'; const typeB = duel.option_b_type || 'image';
  const imgA = duel.option_a_image || ''; const imgB = duel.option_b_image || '';

  let mediaHtmlA = '';
  if (typeA === 'video' && imgA) mediaHtmlA = `<video src="${escapeHtml(imgA)}" autoplay loop muted playsinline style="width:100%; height:100px; object-fit:cover;"></video><div class="sound-overlay"><i class="fa-solid fa-volume-xmark"></i></div>`;
  else if (typeA === 'audio' && imgA) mediaHtmlA = `<div style="width:100%; height:100px; background:#111; display:flex; align-items:center; justify-content:center; position:relative;"><i class="fa-solid fa-music" style="color:#a855f7; font-size:2rem; margin-bottom:15px;"></i><audio src="${escapeHtml(imgA)}" loop style="position:absolute; bottom:15px; width:80%;"></audio></div><div class="sound-overlay"><i class="fa-solid fa-volume-xmark"></i></div>`;
  else mediaHtmlA = imgA ? `<img src="${escapeHtml(imgA)}" style="width:100%; height:100px; object-fit:cover; display:block;">` : `<div style="width:100%; height:100px; background:linear-gradient(45deg, #0066ff, #00ccff); display:flex; justify-content:center; align-items:center; color:white; font-weight:bold; font-size:1.5rem;">A</div>`;

  let mediaHtmlB = '';
  if (typeB === 'video' && imgB) mediaHtmlB = `<video src="${escapeHtml(imgB)}" autoplay loop muted playsinline style="width:100%; height:100px; object-fit:cover;"></video><div class="sound-overlay"><i class="fa-solid fa-volume-xmark"></i></div>`;
  else if (typeB === 'audio' && imgB) mediaHtmlB = `<div style="width:100%; height:100px; background:#111; display:flex; align-items:center; justify-content:center; position:relative;"><i class="fa-solid fa-music" style="color:#ec4899; font-size:2rem; margin-bottom:15px;"></i><audio src="${escapeHtml(imgB)}" loop style="position:absolute; bottom:15px; width:80%;"></audio></div><div class="sound-overlay"><i class="fa-solid fa-volume-xmark"></i></div>`;
  else mediaHtmlB = imgB ? `<img src="${escapeHtml(imgB)}" style="width:100%; height:100px; object-fit:cover; display:block;">` : `<div style="width:100%; height:100px; background:linear-gradient(45deg, #7e22ce, #ec4899); display:flex; justify-content:center; align-items:center; color:white; font-weight:bold; font-size:1.5rem;">B</div>`;

  const card = document.createElement('div'); card.className = 'feed-duel-card';
  card.innerHTML = `
    <div class="feed-duel-header">
      <div class="creator" onclick="window.location.href='perfil.html?id=${duel.author_id}'">
        <img src="${escapeHtml(creatorAvatar)}">
        <div class="creator-info"><h4>${escapeHtml(creatorName)} ${duel.author_is_premium ? '👑' : ''} <span style="color:#a855f7; font-size:0.7rem; font-weight:bold; margin-left:5px;"><i class="fa-solid fa-trophy"></i> DUELO</span></h4><span>Termina em ${timeString}</span></div>
      </div>
    </div>
    <div class="feed-duel-question">${escapeHtml(duel.question)}</div>
    <div class="feed-duel-options">
      <div class="feed-duel-option" onclick="handleDuelSound(this)" style="position:relative;">${mediaHtmlA}<div class="opt-text">${escapeHtml(duel.option_a_text)}</div></div>
      <div class="feed-duel-vs">VS</div>
      <div class="feed-duel-option" onclick="handleDuelSound(this)" style="position:relative;">${mediaHtmlB}<div class="opt-text">${escapeHtml(duel.option_b_text)}</div></div>
    </div>
    <div class="feed-duel-footer">
      <div class="feed-duel-stats"><div><i class="fa-solid fa-users"></i> ${totalVotes} votos</div><div><i class="fa-solid fa-clock"></i> ${timeString}</div></div>
      <button class="feed-duel-btn" onclick="window.location.href='duelo.html?id=${duel.id}'"><i class="fa-solid fa-check"></i> Votar</button>
    </div>`;
  feed.appendChild(card);
}

function handleDuelSound(element) {
  const card = element.closest('.feed-duel-card'); const options = card.querySelectorAll('.feed-duel-option');
  const clickedMedia = element.querySelector('video, audio'); const clickedIcon = element.querySelector('.sound-overlay i');
  if (!clickedMedia) return;
  const isCurrentlyMuted = clickedMedia.muted;
  options.forEach(opt => { const media = opt.querySelector('video, audio'); const icon = opt.querySelector('.sound-overlay i'); if (media) { media.muted = true; if (icon) { icon.className = 'fa-solid fa-volume-xmark'; icon.parentElement.classList.remove('active'); } } });
  if (isCurrentlyMuted) { clickedMedia.muted = false; clickedMedia.play().catch(e => console.log("Erro ao tocar:", e)); if (clickedIcon) { clickedIcon.className = 'fa-solid fa-volume-high'; clickedIcon.parentElement.classList.add('active'); } }
}

// ==========================================
// INICIALIZAÇÃO E CARREGAMENTO DE DADOS
// ==========================================
async function checkUser() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  
  const { data: profile } = await supabaseClient.from('profiles').select('avatar_url').eq('id', currentUser).single();
  const headerAvatar = (profile && profile.avatar_url) ? profile.avatar_url : '../assets/default-avatar.png';
  const myHeaderAvatarEl = document.getElementById('myHeaderAvatar');
  if (myHeaderAvatarEl) myHeaderAvatarEl.src = headerAvatar;

  const { data: follows } = await supabaseClient.from('follows').select('following_id').eq('follower_id', currentUser);
  myFollowingIds = follows ? follows.map(f => f.following_id) : [];
  myFollowingIds.push(currentUser);

  loadStories(); 
  await loadFeed(false);
  setupRealtimeBadges(); 
  subscribeToNewPosts();
  updateGamification();
}

async function loadFeed(isLoadMore = false) {
  if (isLoadingFeed) return;
  isLoadingFeed = true;
  const feed = document.getElementById('feedContainer');
  const btnLoadMore = document.getElementById('btnLoadMore');
  
  if (!isLoadMore) {
    feed.innerHTML = `<div class="skeleton-post"><div class="skeleton-header"><div class="skeleton-avatar"></div><div class="skeleton-text"></div></div><div class="skeleton-img"></div><div class="skeleton-actions"><div class="skeleton-icon"></div><div class="skeleton-icon"></div></div></div>`;
    lastCreatedAt = null;
  } else { 
    if(btnLoadMore) { btnLoadMore.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A carregar...'; btnLoadMore.disabled = true; }
  }

  try {
    const { data: feedItems, error } = await supabaseClient.rpc('get_home_feed_optimized', { p_limit: PAGE_SIZE, p_cursor: lastCreatedAt, p_user_id: currentUser, p_following_ids: myFollowingIds });
    if (error) throw error;
    
    if (!isLoadMore) { feed.innerHTML = ''; allPosts = []; }
    
    if (!feedItems || feedItems.length === 0) {
      if (!isLoadMore) { 
        feed.innerHTML = `<div class="empty-feed-state"><i class="fa-solid fa-users"></i><h3>O teu feed está vazio</h3><p>Segue pessoas ou cria a tua primeira publicação para começar!</p><button class="btn-primary" style="width: auto; padding: 12px 24px;" onclick="openModal()">Criar Publicação</button></div>`; 
        if(btnLoadMore) btnLoadMore.style.display = 'none'; 
        hasMoreFeed = false; 
      }
    } else {
      feedItems.forEach(item => { if (!allPosts.find(p => p.id === item.id)) allPosts.push(item); });
      switchFeedTab(currentFeedTab, document.querySelector(`.feed-tab.active`));
      lastCreatedAt = feedItems[feedItems.length - 1].created_at;
      hasMoreFeed = feedItems.length === PAGE_SIZE;
      if(btnLoadMore) btnLoadMore.style.display = 'none';
      setupVideoObserver();
    }
  } catch (err) { 
    if (!isLoadMore && feed) feed.innerHTML = `<p style="color:red; text-align:center;">Erro ao carregar o feed: ${err.message}</p>`; 
  } finally { 
    isLoadingFeed = false; 
  }
}

function switchFeedTab(tab, btnElement) {
  currentFeedTab = tab;
  document.querySelectorAll('.feed-tab').forEach(el => el.classList.remove('active'));
  if (btnElement) btnElement.classList.add('active');
  
  const feedContainer = document.getElementById('feedContainer'); 
  feedContainer.innerHTML = '';
  
  let filtered = [...allPosts];
  if (tab === 'seguindo') filtered = allPosts.filter(p => myFollowingIds.includes(p.user_id) && p.user_id !== currentUser);
  else if (tab === 'videos') filtered = allPosts.filter(p => p.media_type === 'video');
  else if (tab === 'explorar') filtered = allPosts.sort(() => 0.5 - Math.random()); 

  if (filtered.length === 0) { 
    feedContainer.innerHTML = `<div class="empty-feed-state"><i class="fa-solid fa-users"></i><h3>Nada por aqui</h3><p>Não há publicações nesta categoria.</p></div>`; 
  } else { 
    filtered.forEach(post => { 
      if (post.item_type === 'duel') renderDuelCard(post, feedContainer); 
      else renderPostCard(post, feedContainer); 
    }); 
    setupVideoObserver(); 
  }

  const widgets = document.getElementById('widgetsContainer');
  if (widgets) {
    if (tab === 'parati' || tab === 'explorar') widgets.style.display = 'flex'; 
    else widgets.style.display = 'none';
  }
}

// ==========================================
// REALTIME E NOTIFICAÇÕES
// ==========================================
async function setupRealtimeBadges() {
  updateGlobalChatBadge(currentUser);
  supabaseClient.channel('realtime-chat-badge')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${currentUser}` }, () => {
      clearTimeout(badgeDebounceTimer); badgeDebounceTimer = setTimeout(() => updateGlobalChatBadge(currentUser), 500);
    }).subscribe();

  const { count: notifCount } = await supabaseClient.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', currentUser).eq('is_read', false);
  updateNotifBadge(notifCount);

  supabaseClient.channel('realtime-notif-badge')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${currentUser}` }, () => {
      clearTimeout(badgeDebounceTimer);
      badgeDebounceTimer = setTimeout(async () => {
        const { count } = await supabaseClient.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', currentUser).eq('is_read', false);
        updateNotifBadge(count);
      }, 500);
    }).subscribe();
}

function updateNotifBadge(count) {
  const bellIcon = document.getElementById('notifBell');
  if (!bellIcon) return;
  if (count > 0) { bellIcon.classList.remove('fa-regular'); bellIcon.classList.add('fa-solid'); bellIcon.style.color = '#ffd700'; } 
  else { bellIcon.classList.remove('fa-solid'); bellIcon.classList.add('fa-regular'); bellIcon.style.color = 'white'; }
}

function subscribeToNewPosts() {
  supabaseClient.channel('public:posts')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, (payload) => {
      if (payload.new.user_id === currentUser) return;
      if (myFollowingIds.length === 0 || myFollowingIds.includes(payload.new.user_id)) {
        const flashBtn = document.getElementById('newPostsFlash');
        if(flashBtn) {
          flashBtn.style.opacity = '1'; flashBtn.style.color = '#ffd700'; flashBtn.style.borderColor = '#ffd700'; flashBtn.classList.add('pulse-anim');
        }
      }
    }).subscribe();
}

function loadNewPosts() {
  const flashBtn = document.getElementById('newPostsFlash');
  if(flashBtn) { flashBtn.style.opacity = '0.5'; flashBtn.style.color = 'white'; flashBtn.style.borderColor = 'rgba(255,255,255,0.1)'; flashBtn.classList.remove('pulse-anim'); }
  lastCreatedAt = null; loadFeed(false);
}

// ==========================================
// STORIES
// ==========================================
async function loadStories() { 
  const container = document.getElementById('storiesContainer'); 
  if(!container) return;
  let html = `<div class="story" onclick="document.getElementById('storyMedia').click()"><div class="story-ring create"><i class="fa-solid fa-plus" style="color: var(--neon); font-size: 1.5rem;"></i></div><span>Criar Story</span></div><input type="file" id="storyMedia" accept="image/*,video/*" style="display:none;" onchange="uploadStory(event)">`; 
  
  const { data: stories } = await supabaseClient.from('stories').select('*, profiles(username, avatar_url)').gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(20); 
  if (stories) { 
    stories.forEach(story => { 
      const author = story.profiles ? story.profiles.username : 'User'; 
      const img = (story.profiles && story.profiles.avatar_url) ? story.profiles.avatar_url : '../assets/default-avatar.png'; 
      html += `<div class="story" onclick="openStory('${escapeHtml(story.media_url)}', '${story.media_type}')"><div class="story-ring"><img src="${escapeHtml(img)}"></div><span>${escapeHtml(author.split(' ')[0])}</span></div>`; 
    }); 
  } 
  container.innerHTML = html; 
}

async function uploadStory(event) { 
  const file = event.target.files[0]; if (!file) return; 
  const isVideo = file.type.startsWith('video/'); const ext = file.name.split('.').pop(); const fileName = `stories/${Date.now()}.${ext}`; 
  showToast("A carregar story...", "success"); 
  const { error: upErr } = await supabaseClient.storage.from('fly_bucket').upload(fileName, file); 
  if (upErr) { showToast("Erro: " + upErr.message, "error"); return; } 
  const { data } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); 
  await supabaseClient.from('stories').insert([{ user_id: currentUser, media_url: data.publicUrl, media_type: isVideo ? 'video' : 'image' }]); loadStories(); 
}

function openStory(url, type) { 
  const viewer = document.getElementById('storyViewer'); const img = document.getElementById('storyImg'); const vid = document.getElementById('storyVid'); const progress = document.getElementById('storyProgress'); 
  viewer.style.display = 'flex'; progress.innerHTML = '<div class="progress-bar active"></div>'; 
  if (type === 'video') { img.style.display = 'none'; vid.style.display = 'block'; vid.src = url; vid.muted = false; vid.play(); vid.onended = closeStory; } 
  else { vid.style.display = 'none'; img.style.display = 'block'; img.src = url; storyTimer = setTimeout(closeStory, 5000); } 
}

function closeStory() { 
  document.getElementById('storyViewer').style.display = 'none'; 
  document.getElementById('storyVid').pause(); clearTimeout(storyTimer); 
}

// ==========================================
// AÇÕES DE POSTS (LIKE, SAVE, COMMENT)
// ==========================================
async function toggleLike(postId, isLiked) { 
  const icon = document.getElementById(`like-icon-${postId}`); 
  const countSpan = document.getElementById(`like-count-${postId}`); 
  
  if(icon) {
    if (isLiked) { icon.classList.remove('fa-solid', 'active'); icon.classList.add('fa-regular'); if(countSpan) countSpan.innerText = Math.max(0, parseInt(countSpan.innerText) - 1); } 
    else { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'active'); if(countSpan) countSpan.innerText = parseInt(countSpan.innerText) + 1; }
    icon.setAttribute('onclick', `toggleLike('${postId}', ${!isLiked})`);
  }

  try { 
    if (isLiked) { await supabaseClient.from('likes').delete().eq('post_id', postId).eq('user_id', currentUser); } 
    else { await supabaseClient.from('likes').insert([{ post_id: postId, user_id: currentUser, reaction_type: '❤️' }]); } 
  } catch (err) { 
    if(icon) {
      if (isLiked) { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'active'); if(countSpan) countSpan.innerText = parseInt(countSpan.innerText) + 1; } 
      else { icon.classList.remove('fa-solid', 'active'); icon.classList.add('fa-regular'); if(countSpan) countSpan.innerText = Math.max(0, parseInt(countSpan.innerText) - 1); }
    }
  }
}

async function toggleSave(postId, isSaved) { 
  const icon = document.getElementById(`save-icon-${postId}`); 
  if (isSaved) { icon.classList.remove('fa-solid', 'saved'); icon.classList.add('fa-regular'); icon.setAttribute('onclick', `toggleSave('${postId}', false)`); } 
  else { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'saved'); icon.setAttribute('onclick', `toggleSave('${postId}', true)`); }

  try { 
    if (isSaved) { await supabaseClient.from('saved_posts').delete().eq('post_id', postId).eq('user_id', currentUser); } 
    else { await supabaseClient.from('saved_posts').insert([{ post_id: postId, user_id: currentUser }]); } 
  } catch (err) { 
    if (isSaved) { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'saved'); icon.setAttribute('onclick', `toggleSave('${postId}', true)`); } 
    else { icon.classList.remove('fa-solid', 'saved'); icon.classList.add('fa-regular'); icon.setAttribute('onclick', `toggleSave('${postId}', false)`); } showToast('Erro ao guardar.', 'error'); 
  }
}

async function toggleComments(postId) { 
  const section = document.getElementById(`comments-${postId}`); 
  if (section.style.display === 'block') { section.style.display = 'none'; return; } 
  section.style.display = 'block'; 
  loadComments(postId); 
}

async function loadComments(postId) { 
  const list = document.getElementById(`comments-list-${postId}`); 
  if(!list) return;
  list.innerHTML = `<div class="skeleton-comment"></div><div class="skeleton-comment"></div>`; 
  const { data: comments, error } = await supabaseClient.from('comments').select(`*, profiles ( username, avatar_url )`).eq('post_id', postId).order('created_at', { ascending: true }); 
  if (error) { list.innerHTML = 'Erro.'; return; } 
  list.innerHTML = ''; 
  if (comments.length === 0) { list.innerHTML = '<p style="color: var(--text-muted); font-size: 0.8rem;">Sem comentários.</p>'; return; } 
  comments.forEach(c => { 
    const author = c.profiles ? c.profiles.username : 'User'; 
    const avatar = c.profiles && c.profiles.avatar_url ? c.profiles.avatar_url : '../assets/default-avatar.png'; 
    list.innerHTML += `<div class="comment-item"><img src="${escapeHtml(avatar)}" style="width: 25px; height: 25px; border-radius: 50%; object-fit: cover;"><div><strong>${escapeHtml(author)}</strong> ${escapeHtml(c.content)}</div></div>`; 
  }); 
}

async function addComment(postId, postOwnerId) { 
  const input = document.getElementById(`comment-input-${postId}`); 
  const text = input.value.trim(); if (!text) return; 
  input.value = ''; 
  try { 
    const { error } = await supabaseClient.from('comments').insert([{ post_id: postId, user_id: currentUser, content: text }]); 
    if (error) throw error; 
    if (postOwnerId !== currentUser) { await supabaseClient.from('notifications').insert([{ user_id: postOwnerId, sender_id: currentUser, type: 'comment', post_id: postId }]); } 
    loadComments(postId); 
  } catch (err) { showToast('Erro ao enviar comentário.', 'error'); input.value = text; }
}

// ==========================================
// MEDIA CLICKS, LIGHTBOX E ACTION SHEET
// ==========================================
function handleMediaClick(event, postId, isLiked, mediaUrl, mediaType) {
  if (event.target.closest('.video-mute-btn')) return;
  if (clickTimeout !== null) { clearTimeout(clickTimeout); clickTimeout = null; handleDoubleTap(postId, isLiked); } 
  else { clickTimeout = setTimeout(() => { clickTimeout = null; openLightbox(mediaUrl, mediaType); }, 300); }
}

function handleDoubleTap(postId, isLiked) { 
  const heart = document.getElementById(`heart-anim-${postId}`); 
  if (!heart) return; 
  heart.classList.remove('pop'); void heart.offsetWidth; heart.classList.add('pop'); 
  if (!isLiked) toggleLike(postId, false); 
}

function openLightbox(url, type) { 
  if (!url) return; const imgEl = document.getElementById('lightboxImg'); const vidEl = document.getElementById('lightboxVideo');
  if (type === 'video') { imgEl.style.display = 'none'; vidEl.style.display = 'block'; vidEl.src = url; vidEl.play().catch(e => console.log("Autoplay bloqueado:", e)); } 
  else { vidEl.style.display = 'none'; vidEl.pause(); vidEl.src = ''; imgEl.style.display = 'block'; imgEl.src = url; }
  document.getElementById('lightbox').style.display = 'flex'; 
}

function closeLightbox() { 
  const vidEl = document.getElementById('lightboxVideo'); 
  vidEl.pause(); vidEl.src = ''; document.getElementById('lightbox').style.display = 'none'; 
}

function openActionSheet(postId, isLiked, isSaved, postOwnerId, mediaUrl, mediaType) { 
  actionSheetPostId = postId; actionSheetMediaUrl = mediaUrl; currentPostData = { postId, isLiked, isSaved };
  document.getElementById('actionSheetOverlay').style.display = 'flex'; 
  if (postOwnerId === currentUser) document.getElementById('btnActionDelete').style.display = 'flex'; else document.getElementById('btnActionDelete').style.display = 'none';
  if (mediaType === 'video') document.getElementById('btnActionQuality').style.display = 'flex'; else document.getElementById('btnActionQuality').style.display = 'none';
}

function closeActionSheet(event) { if (event && event.target !== event.currentTarget) return; document.getElementById('actionSheetOverlay').style.display = 'none'; }

function copyPostLink() { 
  const url = window.location.origin + '/home.html?post=' + actionSheetPostId; 
  navigator.clipboard.writeText(url); showToast('Link copiado!', 'success'); closeActionSheet(); 
}

async function toggleSaveFromMenu() { 
  if (!actionSheetPostId) return; 
  document.getElementById(`save-icon-${actionSheetPostId}`).click(); closeActionSheet(); 
}

async function triggerDelete() { 
  closeActionSheet(); 
  if (confirm("Tens a certeza que queres apagar esta publicação?")) { 
    try {
      if (actionSheetMediaUrl && actionSheetMediaUrl.includes('fly_bucket')) { const filePath = actionSheetMediaUrl.split('/fly_bucket/')[1]; if (filePath) await supabaseClient.storage.from('fly_bucket').remove([filePath]); }
      const { error } = await supabaseClient.from('posts').delete().eq('id', actionSheetPostId); if (error) throw error;
      showToast('Apagada!', 'success'); lastCreatedAt = null; loadFeed(false); 
    } catch (err) { showToast('Erro ao apagar: ' + err.message, 'error'); }
  } 
}

// ==========================================
// PARTILHAS (SHARE SHEET)
// ==========================================
async function openShareSheet(content, mediaUrl) {
  currentShareData = { content, mediaUrl }; 
  document.getElementById('shareSheet').style.display = 'flex';
  const list = document.getElementById('shareFriendsList'); list.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">A carregar...</p>';
  
  const { data: friends } = await supabaseClient.from('friendships').select('requester_id, addressee_id').eq('status', 'aceite').or(`requester_id.eq.${currentUser},addressee_id.eq.${currentUser}`).limit(10);
  if (!friends || friends.length === 0) { list.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">Adiciona amigos para partilhares.</p>'; return; }
  
  const friendIds = friends.map(f => f.requester_id === currentUser ? f.addressee_id : f.requester_id);
  const { data: profiles } = await supabaseClient.from('profiles').select('id, username, avatar_url').in('id', friendIds);
  list.innerHTML = '';
  if (profiles) profiles.forEach(p => { list.innerHTML += `<div class="share-friend-item" onclick="sendPostToChat('${p.id}')"><img src="${escapeHtml(p.avatar_url || '../assets/default-avatar.png')}"><span>${escapeHtml(p.username.split(' ')[0])}</span></div>`; });
}

function closeShareSheet(event) { if (event && event.target !== event.currentTarget) return; document.getElementById('shareSheet').style.display = 'none'; }

async function shareAction(type) {
  if (!currentShareData) return; 
  const urlToShare = currentShareData.mediaUrl ? currentShareData.mediaUrl : window.location.origin + '/home.html'; 
  const textToShare = currentShareData.content ? `${currentShareData.content}\n\nVê no FLY: ${urlToShare}` : `Vê esta publicação no FLY: ${urlToShare}`;
  if (type === 'copy') { await navigator.clipboard.writeText(textToShare); showToast('Link copiado!', 'success'); closeShareSheet(); } 
  else if (type === 'whatsapp') { window.open(`https://wa.me/?text=${encodeURIComponent(textToShare)}`, '_blank'); closeShareSheet(); }
}

async function sendPostToChat(friendId) {
  if (!currentShareData) return; 
  const urlToShare = currentShareData.mediaUrl ? currentShareData.mediaUrl : window.location.origin + '/home.html'; 
  const textToSend = `Vê esta publicação no FLY: ${urlToShare}`;
  const { error } = await supabaseClient.from('messages').insert([{ sender_id: currentUser, receiver_id: friendId, content: textToSend, is_read: false }]);
  if (error) { showToast('Erro ao enviar.', 'error'); } else { showToast('Enviado no chat!', 'success'); closeShareSheet(); window.location.href = `conversa.html?seller_id=${friendId}`; }
}

// ==========================================
// CRIAR PUBLICAÇÃO
// ==========================================
function openModal() { document.getElementById('postContent').value = ''; resetPreview(); document.getElementById('createModal').style.display = 'flex'; document.getElementById('coverUploadArea').style.display = 'none'; }
function closeModal() { document.getElementById('createModal').style.display = 'none'; resetPreview(); currentRemixOfId = null; isRemixMode = false; }
function resetPreview() { selectedMediaFile = null; selectedMediaType = null; selectedCoverFile = null; document.getElementById('postMedia').value = ''; document.getElementById('coverInput').value = ''; document.getElementById('mediaPreviewImg').style.display = 'none'; document.getElementById('mediaPreviewVideo').style.display = 'none'; document.getElementById('mediaPreviewImg').src = ''; document.getElementById('mediaPreviewVideo').src = ''; document.getElementById('coverPreview').style.display = 'none'; document.getElementById('coverPreview').src = ''; }

function previewMedia(event) { 
  const file = event.target.files[0]; if (!file) return; selectedMediaFile = file; selectedMediaType = file.type.startsWith('video/') ? 'video' : 'image'; 
  const url = URL.createObjectURL(file); const img = document.getElementById('mediaPreviewImg'); const vid = document.getElementById('mediaPreviewVideo'); const coverArea = document.getElementById('coverUploadArea');
  if (selectedMediaType === 'video') { img.style.display = 'none'; vid.src = url; vid.style.display = 'block'; coverArea.style.display = 'block'; } 
  else { vid.style.display = 'none'; img.src = url; img.style.display = 'block'; coverArea.style.display = 'none'; } 
}

function previewCover(event) { 
  const file = event.target.files[0]; if (!file) return; selectedCoverFile = file; const preview = document.getElementById('coverPreview'); preview.src = URL.createObjectURL(file); preview.style.display = 'inline-block'; 
}

async function publishPost() { 
  const content = document.getElementById('postContent').value.trim(); const btn = document.getElementById('btnPublishPost'); 
  if (isRemixMode && !selectedMediaFile) { showToast('Para fazer um Remix tens de escolher um vídeo!', 'error'); return; }
  if (!content && !selectedMediaFile) { showToast('Escreve algo ou escolhe uma mídia!', 'error'); return; } 
  
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; btn.disabled = true; 
  let mediaUrl = null; let finalMediaType = null; let coverUrl = null; 
  
  if (selectedMediaFile) { 
    const fileExt = selectedMediaFile.name.split('.').pop(); const fileName = `posts/${Date.now()}.${fileExt}`; 
    const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedMediaFile); 
    if (uploadError) { showToast('Erro: ' + uploadError.message, 'error'); btn.innerHTML = 'Publicar'; btn.disabled = false; return; } 
    const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); mediaUrl = publicUrl.publicUrl; finalMediaType = selectedMediaType; 
  } 
  
  if (selectedCoverFile) { 
    const fileExt = selectedCoverFile.name.split('.').pop(); const fileName = `posts/cover_${Date.now()}.${fileExt}`; 
    const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedCoverFile); 
    if (!uploadError) { const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); coverUrl = publicUrl.publicUrl; } 
  }
  
  const postData = { user_id: currentUser, content, media_url: mediaUrl, media_type: finalMediaType, thumbnail_url: coverUrl, remix_of: currentRemixOfId };
  const { error: dbError } = await supabaseClient.from('posts').insert([postData]); 
  
  if (dbError) { showToast('Erro: ' + dbError.message, 'error'); btn.innerHTML = 'Publicar'; btn.disabled = false; return; } 
  
  closeModal(); btn.innerHTML = 'Publicar'; btn.disabled = false; lastCreatedAt = null; loadFeed(false); 
}

// ==========================================
// SISTEMA DE REMIX (COMPLETO)
// ==========================================
async function startRemix(postId, authorName) {
  currentRemixOfId = postId;
  isRemixMode = true;
  remixRecordedBlob = null;
  const original = document.getElementById('remixOriginalVideo');
  const camera = document.getElementById('remixCameraVideo');
  const preview = document.getElementById('remixPreviewVideo');
  const publishButton = document.getElementById('publishRemixButton');
  
  remixQuality = document.getElementById('remixQualitySelect').value;

  try {
    const { data, error } = await supabaseClient.from('posts').select('id, media_url, media_type').eq('id', postId).single();
    if (error || !data || data.media_type !== 'video' || !data.media_url) throw error || new Error('Vídeo original indisponível');
    
    original.pause(); original.removeAttribute('src');
    original.crossOrigin = 'anonymous'; original.preload = 'metadata'; original.loop = true;
    original.src = data.media_url; original.load();
    
    document.getElementById('remixCaption').value = `Remix de @${authorName}: `;
    preview.pause(); preview.removeAttribute('src'); preview.style.display = 'none';
    camera.style.display = 'block';
    document.querySelector('.remix-studio-grid').style.display = 'grid';
    publishButton.disabled = true;
    document.getElementById('remixRecordButton').textContent = 'Gravar (máx. 60 s)';
    document.getElementById('remixStudio').style.display = 'flex';
    
    await startRemixCamera();
    await waitForRemixVideo(original, 20000);
  } catch (err) {
    console.error('Erro ao iniciar Remix:', err);
    if (remixStream) remixStream.getTracks().forEach(track => track.stop());
    remixStream = null; cleanupRemixCapture();
    showToast(err.message || 'Não foi possível abrir o vídeo original para o Remix.', 'error');
    currentRemixOfId = null; isRemixMode = false;
  }
}

async function startRemixCamera() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { showToast('Este navegador não suporta gravação de vídeo.', 'error'); return; }
  try {
    if (remixStream) remixStream.getTracks().forEach(track => track.stop());
    const idealWidth = remixQuality === 'light' ? 360 : 480;
    const idealHeight = remixQuality === 'light' ? 640 : 854;
    const idealFps = remixQuality === 'light' ? 20 : 24;

    remixStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: remixFacingMode, width: { ideal: idealWidth }, height: { ideal: idealHeight }, frameRate: { ideal: idealFps, max: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 }
    });
    const camera = document.getElementById('remixCameraVideo');
    camera.srcObject = remixStream;
    await camera.play();
  } catch (err) {
    console.error(err); showToast('Permite o acesso à câmara e ao microfone num endereço HTTPS.', 'error');
  }
}

async function switchRemixCamera() { remixFacingMode = remixFacingMode === 'user' ? 'environment' : 'user'; await startRemixCamera(); }

function waitForRemixVideo(video, timeoutMs = 15000) {
  if (video.readyState >= 2 && video.videoWidth > 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return; settled = true; clearTimeout(timer);
      video.removeEventListener('loadeddata', onReady); video.removeEventListener('canplay', onReady); video.removeEventListener('error', onError);
      error ? reject(error) : resolve();
    };
    const onReady = () => { if (video.readyState >= 2 && video.videoWidth > 0) finish(); };
    const onError = () => finish(new Error('O vídeo original não pôde ser descodificado.'));
    const timer = setTimeout(() => finish(new Error('O vídeo original demorou muito a carregar.')), timeoutMs);
    video.addEventListener('loadeddata', onReady); video.addEventListener('canplay', onReady); video.addEventListener('error', onError); onReady();
  });
}

function drawRemixVideoCover(ctx, video, x, y, width, height) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const sw = width / scale, sh = height / scale;
  const sx = (video.videoWidth - sw) / 2, sy = (video.videoHeight - sh) / 2;
  ctx.drawImage(video, sx, sy, sw, sh, x, y, width, height);
}

function drawRemixComposite() {
  const canvas = document.getElementById('remixCompositeCanvas');
  const original = document.getElementById('remixOriginalVideo');
  const camera = document.getElementById('remixCameraVideo');
  if (!canvas || !original || !camera) return;
  
  canvas.width = remixQuality === 'light' ? 360 : 480;
  canvas.height = remixQuality === 'light' ? 640 : 854;

  const ctx = canvas.getContext('2d', { alpha: false });
  const halfHeight = canvas.height / 2;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  drawRemixVideoCover(ctx, original, 0, 0, canvas.width, halfHeight);
  drawRemixVideoCover(ctx, camera, 0, halfHeight, canvas.width, halfHeight);
  
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(0, halfHeight - 1, canvas.width, 2);
  
  const fps = remixQuality === 'light' ? 20 : 24;
  remixDrawFrame = setTimeout(drawRemixComposite, 1000 / fps);
}

async function createRemixRecordingStream() {
  const canvas = document.getElementById('remixCompositeCanvas');
  const original = document.getElementById('remixOriginalVideo');
  if (!canvas.captureStream) throw new Error('A composição de vídeo não é suportada neste navegador.');
  await waitForRemixVideo(original, 20000);
  const camera = document.getElementById('remixCameraVideo');
  if (!camera || camera.readyState < 2 || !camera.videoWidth) throw new Error('A imagem da câmara ainda não está pronta.');
  if (original.ended) original.currentTime = 0;
  if (original.paused) await original.play();
  
  if (remixDrawFrame) clearTimeout(remixDrawFrame);
  drawRemixComposite();
  await new Promise(resolve => setTimeout(resolve, 90));
  
  let output;
  const fps = remixQuality === 'light' ? 20 : 24;
  try { output = canvas.captureStream(fps); } catch (captureError) { throw new Error('O navegador bloqueou a composição do vídeo original.'); }
  const tracks = [...output.getVideoTracks()];
  
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (AudioContextClass && remixStream?.getAudioTracks().length) {
    remixAudioContext = new AudioContextClass(); await remixAudioContext.resume();
    remixAudioDestination = remixAudioContext.createMediaStreamDestination();
    const micSource = remixAudioContext.createMediaStreamSource(new MediaStream(remixStream.getAudioTracks()));
    const micGain = remixAudioContext.createGain(); micGain.gain.value = 1;
    micSource.connect(micGain).connect(remixAudioDestination);
    
    const captureOriginal = original.captureStream || original.mozCaptureStream;
    if (captureOriginal) {
      try {
        remixOriginalAudioStream = captureOriginal.call(original);
        if (remixOriginalAudioStream.getAudioTracks().length) {
          const originalSource = remixAudioContext.createMediaStreamSource(new MediaStream(remixOriginalAudioStream.getAudioTracks()));
          const originalGain = remixAudioContext.createGain(); originalGain.gain.value = 0.75;
          originalSource.connect(originalGain).connect(remixAudioDestination);
        }
      } catch (audioError) { console.warn('Áudio original indisponível.', audioError); }
    }
    tracks.push(...remixAudioDestination.stream.getAudioTracks());
  }
  return new MediaStream(tracks);
}

function cleanupRemixCapture() { 
  if (remixDrawFrame) clearTimeout(remixDrawFrame); remixDrawFrame = null; 
  if (remixStopTimer) clearTimeout(remixStopTimer); remixStopTimer = null; 
  if (remixAudioContext) { remixAudioContext.close().catch(() => {}); } 
  remixAudioContext = null; remixAudioDestination = null; remixOriginalAudioStream = null; 
}

async function toggleRemixRecording() {
  if (remixRecorder && remixRecorder.state === 'recording') { remixRecorder.stop(); return; }
  if (!remixStream) { showToast('A câmara ainda não está disponível.', 'error'); return; }
  try {
    const combinedStream = await createRemixRecordingStream();
    const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type));
    if (!mime) throw new Error('Formato de gravação não suportado.');
    remixChunks = [];
    
    const videoBitrate = remixQuality === 'light' ? 650000 : 1100000;
    const audioBitrate = remixQuality === 'light' ? 64000 : 96000;
    const recorderOptions = { mimeType: mime, videoBitsPerSecond: videoBitrate, audioBitsPerSecond: audioBitrate };
    
    try { remixRecorder = new MediaRecorder(combinedStream, recorderOptions); }
    catch (optionError) { remixRecorder = new MediaRecorder(combinedStream, { mimeType: mime }); }
    
    remixRecorder.ondataavailable = event => { if (event.data?.size) remixChunks.push(event.data); };
    remixRecorder.onerror = event => { console.error('Erro no MediaRecorder:', event.error); showToast('Ocorreu um erro durante a gravação.', 'error'); };
    remixRecorder.onstop = () => {
      remixRecordedBlob = new Blob(remixChunks, { type: mime });
      if (!remixRecordedBlob.size) {
        showToast('A gravação ficou vazia.', 'error'); document.getElementById('remixRecordButton').textContent = 'Gravar novamente';
        combinedStream.getTracks().forEach(track => track.stop()); cleanupRemixCapture(); return;
      }
      const preview = document.getElementById('remixPreviewVideo');
      if (remixPreviewUrl) URL.revokeObjectURL(remixPreviewUrl);
      remixPreviewUrl = URL.createObjectURL(remixRecordedBlob);
      preview.src = remixPreviewUrl; preview.style.display = 'block'; preview.load();
      document.querySelector('.remix-studio-grid').style.display = 'none';
      document.getElementById('publishRemixButton').disabled = false;
      document.getElementById('remixRecordButton').textContent = 'Gravar novamente';
      combinedStream.getTracks().forEach(track => track.stop());
      cleanupRemixCapture();
    };
    remixRecorder.start(1000);
    document.getElementById('remixRecordButton').textContent = 'Parar gravação';
    remixStopTimer = setTimeout(() => { if (remixRecorder?.state === 'recording') remixRecorder.stop(); }, 60000);
  } catch (err) {
    console.error('Erro ao gravar Remix:', err); cleanupRemixCapture(); showToast(err.message || 'Não foi possível iniciar a gravação.', 'error');
  }
}

function retakeRemix() {
  if (remixRecorder?.state === 'recording') remixRecorder.stop();
  remixRecordedBlob = null;
  const preview = document.getElementById('remixPreviewVideo');
  preview.pause(); preview.removeAttribute('src'); preview.style.display = 'none';
  if (remixPreviewUrl) URL.revokeObjectURL(remixPreviewUrl);
  remixPreviewUrl = null;
  document.querySelector('.remix-studio-grid').style.display = 'grid';
  document.getElementById('remixCameraVideo').style.display = 'block';
  document.getElementById('publishRemixButton').disabled = true;
  document.getElementById('remixRecordButton').textContent = 'Gravar (máx. 60 s)';
}

function closeRemixStudio(preserveRemixState = false) {
  if (remixRecorder?.state === 'recording') remixRecorder.stop();
  if (remixStream) remixStream.getTracks().forEach(track => track.stop());
  remixStream = null; cleanupRemixCapture();
  const original = document.getElementById('remixOriginalVideo'); if (original) { original.pause(); original.removeAttribute('src'); original.load(); }
  const camera = document.getElementById('remixCameraVideo'); if (camera) camera.srcObject = null;
  document.getElementById('remixStudio').style.display = 'none';
  if (!preserveRemixState) { currentRemixOfId = null; isRemixMode = false; }
}

async function publishRemix() {
  if (!remixRecordedBlob || !currentRemixOfId) return;
  const ext = remixRecordedBlob.type.includes('mp4') ? 'mp4' : 'webm';
  selectedMediaFile = new File([remixRecordedBlob], `fly-remix-${Date.now()}.${ext}`, { type: remixRecordedBlob.type });
  selectedMediaType = 'video';
  document.getElementById('postContent').value = document.getElementById('remixCaption').value.trim();
  closeRemixStudio(true);
  await publishPost();
}

// ==========================================
// PESQUISA E VÍDEO QUALITY
// ==========================================
function openSearch() { document.getElementById('searchModal').style.display = 'flex'; }
function filterPosts(query) { const resultsDiv = document.getElementById('searchResults'); if (!query) { resultsDiv.innerHTML = "Escreve algo."; return; } const filtered = allPosts.filter(p => p.content && p.content.toLowerCase().includes(query.toLowerCase())); if (filtered.length === 0) { resultsDiv.innerHTML = "Nenhum post encontrado."; return; } resultsDiv.innerHTML = ''; filtered.forEach(p => { const author = p.author_username ? p.author_username : 'User'; resultsDiv.innerHTML += `<div style="background:rgba(255,255,255,0.1); padding:10px; border-radius:10px; margin-bottom:10px; text-align:left;"><strong style="color:var(--neon)">${escapeHtml(author)}:</strong> ${escapeHtml(p.content)}</div>`; }); }

function openVideoQualityMenu() { if (!actionSheetPostId) return; activeVideoElement = document.querySelector(`#post-${actionSheetPostId} video`); closeActionSheet(); document.getElementById('qualityModal').style.display = 'flex'; document.querySelectorAll('#qualityModal .sheet-btn').forEach(btn => { btn.classList.remove('active'); if (btn.innerText.toLowerCase().includes(currentVideoQuality.toLowerCase()) || (currentVideoQuality === 'auto' && btn.innerText.includes('Auto'))) btn.classList.add('active'); }); }
function closeQualityModal(event) { if (event && event.target !== event.currentTarget) return; document.getElementById('qualityModal').style.display = 'none'; activeVideoElement = null; }
function setVideoQuality(quality) { currentVideoQuality = quality; localStorage.setItem('fly_video_quality', quality); if (activeVideoElement) { if (quality === '480p') { activeVideoElement.style.filter = 'contrast(0.9) brightness(0.9)'; showToast('Economia de dados ativada.', 'success'); } else { activeVideoElement.style.filter = 'none'; showToast(`Qualidade definida para ${quality}.`, 'success'); } } closeQualityModal(); }

// ==========================================
// LIVE E INICIALIZAÇÃO
// ==========================================
function startLive() {
  window.location.href = `live.html?host=${currentUser}&role=host`;
}

// ==========================================
// UTILS EXTRAS (OFFLINE, PTR)
// ==========================================
function setupOffline() {
  const banner = document.getElementById('offlineBanner');
  if (!banner) return;
  const update = () => banner.classList.toggle('show', !navigator.onLine);
  window.addEventListener('online', update);
  window.addEventListener('offline', update);
  update();
}

function setupPTR() {
  const ptr = document.getElementById('ptrIndicator');
  if (!ptr) return;

  window.addEventListener('touchstart', (e) => {
    if (window.scrollY === 0) {
      startY = e.touches[0].clientY;
      isPulling = true;
    }
  }, { passive: true });

  window.addEventListener('touchmove', (e) => {
    if (!isPulling || window.scrollY > 0) return;
    const currentY = e.touches[0].clientY;
    const pullDist = currentY - startY;
    
    if (pullDist > 0) {
      ptr.classList.add('show');
      if (pullDist > PTR_THRESHOLD) {
        ptr.classList.add('active');
      } else {
        ptr.classList.remove('active');
      }
    }
  }, { passive: true });

  window.addEventListener('touchend', () => {
    if (!isPulling) return;
    isPulling = false;
    
    if (ptr.classList.contains('active')) {
      loadNewPosts(); 
      if(typeof showToast === 'function') showToast("A atualizar feed...", "success");
    }
    ptr.classList.remove('show', 'active');
  });
}

// Arranque
setupOffline();
setupPTR();
checkUser();