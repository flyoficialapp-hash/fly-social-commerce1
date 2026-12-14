/* ═══════════════════════════════════════════════
   FLY · Home (FLY Pulse v6.2 + Tabs Para Ti/Seguindo)
   TikTok + Instagram + Facebook mix
   ═══════════════════════════════════════════════ */

let currentUser = null;
let selectedMediaFile = null; 
let selectedMediaType = null; 
let selectedCoverFile = null;
let currentRemixOfId = null;
let isRemixMode = false; 
let allPosts = []; 
let storyTimer;
let actionSheetPostId = null;
let actionSheetMediaUrl = null; 
let currentPostData = null;
let currentShareData = null;
const PAGE_SIZE = 8; 
let feedOffset = 0;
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
let currentSearchTab = 'parati';
let activeReactionPostId = null;
let currentVideoQuality = localStorage.getItem('fly_video_quality') || 'auto';
let activeVideoElement = null;
let activeVisiblePostId = null; 

// ✅ NOVO: tab do feed ('parati' ou 'seguindo')
let currentFeedTab = 'parati';

let remixStream = null, remixRecorder = null, remixChunks = [], remixFacingMode = 'user';
let remixRecordedBlob = null, remixPreviewUrl = null, remixDrawFrame = null, remixStopTimer = null;
let remixAudioContext = null, remixAudioDestination = null, remixOriginalAudioStream = null;
let remixQuality = 'balanced';
let isGlobalMuted = true;

// ==========================================
// UTILITÁRIOS
// ==========================================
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

function timeAgo(dateString) { 
  const date = new Date(dateString); 
  const now = new Date(); 
  const seconds = Math.floor((now - date) / 1000); 
  if (seconds < 60) return 'Agora mesmo'; 
  const minutes = Math.floor(seconds / 60); 
  if (minutes < 60) return `Há ${minutes} min`; 
  const hours = Math.floor(minutes / 60); 
  if (hours < 24) return `Há ${hours}h`; 
  return date.toLocaleDateString('pt-PT'); 
}

function updateGlobalChatBadge(userId) {
  if (!userId) return;
  supabaseClient.from('messages').select('*', { count: 'exact', head: true }).eq('receiver_id', userId).eq('is_read', false).then(({ count }) => {
    const badge = document.getElementById('chat-badge');
    if (badge) { if (count > 0) { badge.innerText = count; badge.style.display = 'flex'; } else { badge.style.display = 'none'; } }
  });
}

function handleImageError(imgElement) {
  imgElement.style.display = 'none';
  const parent = imgElement.parentElement;
  if (!parent.querySelector('.media-error-fallback')) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'media-error-fallback';
    errorDiv.style.cssText = 'position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; color:#8892b0; background: linear-gradient(45deg, #0a1f44, #030712); z-index: 5;';
    errorDiv.innerHTML = '<i class="fa-solid fa-image-slash" style="font-size: 3rem; margin-bottom: 10px; color: #00ccff;"></i><span style="font-weight: bold;">Mídia Indisponível</span>';
    parent.appendChild(errorDiv);
  }
}

// ==========================================
// CONTROLO GLOBAL DE SOM
// ==========================================
function toggleGlobalMute() {
  isGlobalMuted = !isGlobalMuted;
  const icon = document.getElementById('globalSoundIcon');
  if (icon) icon.className = isGlobalMuted ? 'fa-solid fa-volume-xmark' : 'fa-solid fa-volume-high';
  document.querySelectorAll('video.fly-autoplay, audio').forEach(el => {
    if (el.tagName === 'VIDEO') el.muted = isGlobalMuted;
    else el.muted = isGlobalMuted;
  });
}

// ==========================================
// ✅ NOVO: TABS DO FEED
// ==========================================
function switchFeedTab(tab) {
  if (currentFeedTab === tab) return;
  currentFeedTab = tab;

  const tabParaTi = document.getElementById('tabParaTi');
  const tabSeguindo = document.getElementById('tabSeguindo');
  if (tabParaTi) tabParaTi.classList.toggle('active', tab === 'parati');
  if (tabSeguindo) tabSeguindo.classList.toggle('active', tab === 'seguindo');

  if (feedContainer) feedContainer.scrollTop = 0;
  feedOffset = 0;
  hasMoreFeed = true;
  activeVisiblePostId = null;
  loadFeed(false);
}

// ==========================================
// SEGUIR UTILIZADOR
// ==========================================
async function toggleFollow(authorId, btnElement) {
  if (!currentUser || authorId === currentUser) return;
  if (myFollowingIds.includes(authorId)) { showToast('Já segues este utilizador.', 'error'); return; }
  
  if (btnElement) {
    btnElement.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    btnElement.style.pointerEvents = 'none';
  }

  try {
    const { error } = await supabaseClient.from('follows').insert([{ follower_id: currentUser, following_id: authorId }]);
    if (error) {
      if (error.code === '23505') showToast('Já segues este utilizador.', 'error');
      else throw error;
      return;
    }
    myFollowingIds.push(authorId);
    showToast('Seguido com sucesso!', 'success');
    
    if (btnElement) {
      btnElement.innerHTML = `<img src="${escapeHtml(btnElement.dataset.avatar)}"><div class="plus-icon" style="background:#00e676"><i class="fa-solid fa-check"></i></div>`;
      btnElement.style.pointerEvents = 'auto';
      btnElement.setAttribute('onclick', `showToast('Já segues esta pessoa.', 'success')`);
    }
  } catch (err) {
    console.error('Erro ao seguir:', err);
    showToast('Erro ao seguir.', 'error');
    if (btnElement) {
      btnElement.innerHTML = `<img src="${escapeHtml(btnElement.dataset.avatar)}"><div class="plus-icon"><i class="fa-solid fa-plus"></i></div>`;
      btnElement.style.pointerEvents = 'auto';
    }
  }
}

// ==========================================
// SCROLL
// ==========================================
const feedContainer = document.getElementById('feedContainer');
let scrollTimeout;

if (feedContainer) {
  feedContainer.addEventListener('scroll', () => {
    clearTimeout(scrollTimeout);
    scrollTimeout = setTimeout(() => {
      if (isLoadingFeed || !hasMoreFeed) return;
      const scrollPosition = feedContainer.scrollTop + feedContainer.clientHeight;
      const totalHeight = feedContainer.scrollHeight;
      if (scrollPosition >= totalHeight - 800) loadFeed(true);
    }, 250);
  }, { passive: true });
}

function scrollToFirstPost() {
  if (feedContainer) feedContainer.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('click', (e) => {
  const picker = document.getElementById('reactionPicker');
  if (picker && picker.classList.contains('show') && !picker.contains(e.target) && !e.target.closest('.reaction-display')) {
    picker.classList.remove('show'); activeReactionPostId = null;
  }
});

// ==========================================
// MENU GLOBAL
// ==========================================
function toggleHeaderMenu() { 
  updateDynamicMenu(); 
  document.getElementById('headerMenuOverlay').style.display = 'flex'; 
}

function updateDynamicMenu() {
  const container = document.getElementById('dynamicPostOptions');
  if (!container) return;
  container.innerHTML = ''; 
  if (!activeVisiblePostId) { container.style.display = 'none'; return; }
  const post = allPosts.find(p => p.id === activeVisiblePostId);
  if (!post) { container.style.display = 'none'; return; }
  container.style.display = 'block';
  if (post.item_type === 'post' && post.media_type === 'video') {
    container.innerHTML += `<button class="sheet-btn" onclick="openVideoQualityMenu()"><i class="fa-solid fa-gear"></i> Qualidade do Vídeo</button>`;
  }
  if (post.item_type === 'post') {
    container.innerHTML += `<button class="sheet-btn" onclick="copyPostLink()"><i class="fa-solid fa-link"></i> Copiar Link</button>`;
  }
  if (post.item_type === 'post' && post.author_id === currentUser) {
    container.innerHTML += `<button class="sheet-btn danger" onclick="triggerDelete()"><i class="fa-solid fa-trash"></i> Apagar Publicação</button>`;
  }
  container.innerHTML += `<div style="height: 1px; background: rgba(255,255,255,0.1); margin: 10px 0;"></div>`;
}

function closeHeaderMenu(event) { 
  if (event && event.target !== event.currentTarget) return; 
  document.getElementById('headerMenuOverlay').style.display = 'none'; 
}

function openSearchFromMenu() { closeHeaderMenu(); document.getElementById('searchModal').style.display = 'flex'; }
function goToNotifications() { closeHeaderMenu(); window.location.href = 'notificacoes.html'; }
function openMomentos() { closeHeaderMenu(); window.location.href = 'momentos.html'; }
function startLive() { closeHeaderMenu(); window.location.href = `live.html?role=host`; }
function goToProfile() { closeHeaderMenu(); window.location.href = 'perfil.html'; }
function goToSettings() { closeHeaderMenu(); window.location.href = 'configuracoes.html'; }

// ==========================================
// MOMENTOS (legacy — a página própria momentos.html substitui)
// ==========================================
async function loadMomentos() {
  window.location.href = 'momentos.html';
}
function openStory(url, type) { 
  if (!url) return;
  const viewer = document.getElementById('storyViewer'); const img = document.getElementById('storyImg'); const vid = document.getElementById('storyVid'); const progress = document.getElementById('storyProgress'); 
  viewer.style.display = 'flex'; progress.innerHTML = '<div class="progress-bar active"></div>'; 
  if (type === 'video') { img.style.display = 'none'; vid.style.display = 'block'; vid.src = url; vid.muted = false; vid.play(); vid.onended = closeStory; } 
  else { vid.style.display = 'none'; img.style.display = 'block'; img.src = url; storyTimer = setTimeout(closeStory, 5000); } 
}
function closeStory() { document.getElementById('storyViewer').style.display = 'none'; document.getElementById('storyVid').pause(); document.getElementById('storyVid').removeAttribute('src'); clearTimeout(storyTimer); }

// ==========================================
// REAÇÕES
// ==========================================
function openReactionPicker(postId, event) { event.stopPropagation(); activeReactionPostId = postId; const picker = document.getElementById('reactionPicker'); const rect = event.currentTarget.getBoundingClientRect(); const pickerWidth = Math.min(window.innerWidth - 20, 340); let left = rect.left + (rect.width / 2) - (pickerWidth / 2); left = Math.max(10, Math.min(left, window.innerWidth - pickerWidth - 10)); picker.style.bottom = (window.innerHeight - rect.top + 10) + 'px'; picker.style.left = left + 'px'; picker.classList.toggle('show'); }
async function submitReaction(emoji, element) { if (!activeReactionPostId) return; const postId = activeReactionPostId; document.getElementById('reactionPicker').classList.remove('show'); const display = document.getElementById(`reaction-display-${postId}`); const countSpan = document.getElementById(`reaction-count-${postId}`); const currentCount = parseInt(countSpan.innerText) || 0; const wasLiked = display.innerText !== '🤍'; if (wasLiked && display.innerText === emoji) { display.innerText = '🤍'; countSpan.innerText = Math.max(0, currentCount - 1); } else { if (!wasLiked) countSpan.innerText = currentCount + 1; display.innerText = emoji; } display.classList.remove('pop'); void display.offsetWidth; display.classList.add('pop'); try { const { data: existing } = await supabaseClient.from('likes').select('id, reaction_type').eq('post_id', postId).eq('user_id', currentUser).maybeSingle(); if (existing) { if (existing.reaction_type === emoji) await supabaseClient.from('likes').delete().eq('id', existing.id); else await supabaseClient.from('likes').update({ reaction_type: emoji }).eq('id', existing.id); } else { await supabaseClient.from('likes').insert([{ post_id: postId, user_id: currentUser, reaction_type: emoji }]); } } catch (err) { console.error('Erro na reação:', err); showToast('Erro ao reagir.', 'error'); } activeReactionPostId = null; }

// ==========================================
// OBSERVER DE VÍDEO
// ==========================================
function setupVideoObserver() {
  if (videoObserver) videoObserver.disconnect();
  videoObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      const container = entry.target;
      const postCard = container.closest('.post-card') || container.closest('.feed-duel-card');
      let video = container.querySelector('video');
      if (entry.isIntersecting && entry.intersectionRatio >= 0.6) { 
        if (postCard && postCard.dataset.postId) { activeVisiblePostId = postCard.dataset.postId; }
        if (container.classList.contains('video-lazy-container')) {
          document.querySelectorAll('video.fly-autoplay').forEach(v => { if (v !== video) { v.muted = true; v.pause(); } });
        }
        if (!video && container.dataset.src) {
          video = document.createElement('video');
          video.src = container.dataset.src;
          video.className = container.classList.contains('duel-video-lazy') ? 'duel-video' : 'post-media fly-autoplay';
          video.setAttribute('loop', '');
          video.setAttribute('playsinline', '');
          video.setAttribute('onerror', 'handleVideoError(this)');
          if (!container.classList.contains('duel-video-lazy')) { video.setAttribute('ontimeupdate', 'updateVideoProgress(this)'); }
          const fakeBg = container.querySelector('.video-fake-bg') || container.querySelector('.duel-video-placeholder');
          if (fakeBg) fakeBg.style.display = 'none';
          container.appendChild(video);
        }
        if (video) { video.muted = isGlobalMuted; if (video.paused) video.play().catch(e => console.log('Autoplay bloqueado:', e)); }
      } else {
        if (video) { if (!video.paused) video.pause(); video.muted = true; }
      }
    });
  }, { threshold: 0.6, root: feedContainer || null, rootMargin: "0px" });
  document.querySelectorAll('.video-lazy-container, .duel-video-lazy').forEach(c => { videoObserver.observe(c); });
}

// ==========================================
// SOM NOS DUELOS
// ==========================================
function handleDuelSoundTap(duelId, choice, event) {
  if (event) event.stopPropagation();
  document.querySelectorAll('video.fly-autoplay').forEach(v => { v.muted = true; v.pause(); });
  const duelCard = document.getElementById(`duel-${duelId}`);
  if (!duelCard) return;
  const videoA = duelCard.querySelector('.duel-video-a video'); const videoB = duelCard.querySelector('.duel-video-b video');
  const iconA = duelCard.querySelector('.duel-video-a .duel-sound-icon i'); const iconB = duelCard.querySelector('.duel-video-b .duel-sound-icon i');
  if (choice === 'A') { if (videoA) { videoA.muted = false; videoA.play(); } if (iconA) iconA.className = 'fa-solid fa-volume-high'; if (videoB) { videoB.muted = true; if (videoB.paused) videoB.play(); } if (iconB) iconB.className = 'fa-solid fa-volume-xmark'; } 
  else if (choice === 'B') { if (videoB) { videoB.muted = false; videoB.play(); } if (iconB) iconB.className = 'fa-solid fa-volume-high'; if (videoA) { videoA.muted = true; if (videoA.paused) videoA.play(); } if (iconA) iconA.className = 'fa-solid fa-volume-xmark'; }
}

// ==========================================
// HELPERS DE RENDER
// ==========================================
function formatPostContent(text) { if (!text) return ''; let formatted = escapeHtml(text); formatted = formatted.replace(/#(\w+)/g, '<a href="#" class="hashtag" onclick="searchHashtag(\'#$1\'); return false;">#$1</a>'); formatted = formatted.replace(/@(\w+)/g, '<a href="#" class="mention" onclick="searchMention(\'@$1\'); return false;">@$1</a>'); return formatted; }
function renderPostText(post) { if (!post.content) return ''; const formattedText = formatPostContent(post.content); const isLong = post.content.length > 100; const isExpanded = expandedPosts.has(post.id); if (!isLong) return `<div class="post-caption-text">${formattedText}</div>`; if (isExpanded) return `<div class="post-caption-text">${formattedText} <span class="read-more-btn" onclick="toggleReadMore('${post.id}')">Ler menos</span></div>`; const truncated = post.content.substring(0, 100); return `<div class="post-caption-text">${formatPostContent(truncated)}... <span class="read-more-btn" onclick="toggleReadMore('${post.id}')">mais</span></div>`; }
function toggleReadMore(postId) { if (expandedPosts.has(postId)) expandedPosts.delete(postId); else expandedPosts.add(postId); const postCard = document.getElementById(`post-${postId}`); if (postCard) { const postData = allPosts.find(p => p.id === postId); if (postData) { const contentDiv = postCard.querySelector('.post-caption-text'); if (contentDiv) contentDiv.outerHTML = renderPostText(postData); } } }
function searchHashtag(tag) { document.getElementById('searchModal').style.display = 'flex'; const input = document.querySelector('#searchModal .search-input-modal'); if (input) { input.value = tag; input.focus(); } filterPosts(tag); }
function searchMention(username) { showToast(`A procurar por ${username}...`, 'success'); window.location.href = `lista_usuarios.html?type=pesquisa&q=${encodeURIComponent(username)}`; }
function handleVideoError(videoElement) { videoElement.style.display = 'none'; const parent = videoElement.parentElement; const errorDiv = document.createElement('div'); errorDiv.style.cssText = 'position:absolute; inset:0; display:flex; align-items:center; justify-content:center; flex-direction:column; color:#888; background:rgba(0,0,0,0.5); text-align:center; padding:40px; z-index:5;'; errorDiv.innerHTML = '<i class="fa-solid fa-video-slash" style="font-size: 2rem; margin-bottom: 10px; color:var(--neon);"></i><br>Vídeo indisponível'; parent.appendChild(errorDiv); }
function updateVideoProgress(video) { if (video.duration) { const percent = (video.currentTime / video.duration) * 100; const progressBar = video.parentElement.querySelector('.video-progress-bar'); if (progressBar) progressBar.style.width = percent + '%'; } }

// ==========================================
// RENDER POST
// ==========================================
function renderPostCard(post, feed) {
  const userReaction = post.user_reaction || (post.is_liked ? '❤️' : '🤍');
  const likeCount = post.likes_count || 0;
  const commentCount = post.comments_count || 0;
  const saveCount = post.saves_count || 0;
  const isSaved = post.is_saved;
  const authorName = post.author_username || 'Utilizador FLY'; 
  const authorAvatar = (post.author_avatar && post.author_avatar.trim() !== '') ? post.author_avatar : '../assets/default-avatar.png';
  
  const isFollowing = myFollowingIds.includes(post.author_id);
  let followAvatarHtml = '';
  if (post.author_id !== currentUser) {
    const iconHtml = isFollowing 
      ? `<div class="plus-icon" style="background:#00e676"><i class="fa-solid fa-check"></i></div>` 
      : `<div class="plus-icon"><i class="fa-solid fa-plus"></i></div>`;
    const onClickAction = isFollowing 
      ? `showToast('Já segues esta pessoa.', 'success')` 
      : `toggleFollow('${post.author_id}', this)`;
    followAvatarHtml = `
      <div class="action-group follow-avatar-btn" data-author="${post.author_id}" data-avatar="${escapeHtml(authorAvatar)}" onclick="event.stopPropagation(); ${onClickAction}">
        <img src="${escapeHtml(authorAvatar)}">
        ${iconHtml}
      </div>
    `;
  }

  let mediaHtml = '';
  if (post.media_url && post.media_url.trim() !== '') { 
    if (post.media_type === 'video') { 
      let remixBadge = post.remix_of ? `<div class="remix-badge"><i class="fa-solid fa-shuffle"></i> Remix</div>` : '';
      const posterUrl = (post.thumbnail_url && post.thumbnail_url.trim() !== '') ? post.thumbnail_url : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      mediaHtml = `<div class="post-media-container video-lazy-container" data-src="${escapeHtml(post.media_url)}" onclick="handleMediaClick(event, '${post.id}', ${post.is_liked}, '${escapeHtml(post.media_url)}', 'video')">${remixBadge}<div class="heart-anim" id="heart-anim-${post.id}"><i class="fa-solid fa-heart" style="color: #ff3366;"></i></div><div class="video-fake-bg" style="width:100%; height:100%; background: #000 url('${escapeHtml(posterUrl)}') center/cover no-repeat; display:flex; align-items:center; justify-content:center;"><i class="fa-solid fa-play" style="font-size: 4rem; color: rgba(255,255,255,0.8); text-shadow: 0 2px 10px rgba(0,0,0,0.5);"></i></div><div class="video-progress-container"><div class="video-progress-bar"></div></div></div>`; 
    } else if (post.media_type === 'audio') {
      mediaHtml = `<div class="post-media-container" onclick="handleMediaClick(event, '${post.id}', ${post.is_liked}, '${escapeHtml(post.media_url)}', 'audio')" style="background: linear-gradient(45deg, #1a1a2e, #0a0f1e);"><div class="heart-anim" id="heart-anim-${post.id}"><i class="fa-solid fa-heart" style="color: #ff3366;"></i></div><div style="width:100%; height:100%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 20px;"><i class="fa-solid fa-music" style="font-size: 5rem; color: var(--neon); margin-bottom: 25px; animation: pulse 2s infinite;"></i><audio src="${escapeHtml(post.media_url)}" controls style="width: 85%;" onclick="event.stopPropagation()"></audio></div></div>`;
    } else { 
      mediaHtml = `<div class="post-media-container" onclick="handleMediaClick(event, '${post.id}', ${post.is_liked}, '${escapeHtml(post.media_url)}', 'image')"><div class="heart-anim" id="heart-anim-${post.id}"><i class="fa-solid fa-heart" style="color: #ff3366;"></i></div><img src="${escapeHtml(post.media_url)}" class="post-media" loading="lazy" onerror="handleImageError(this)"></div>`; 
    } 
  }

  const remixBtn = post.media_type === 'video' ? `<div class="action-group" onclick="event.stopPropagation(); startRemix('${post.id}', '${escapeHtml(post.author_username)}')"><i class="fa-solid fa-shuffle"></i><span>Remix</span></div>` : '';

  const card = document.createElement('div'); 
  card.className = post.media_url ? 'post-card' : 'post-card text-only'; 
  card.id = `post-${post.id}`;
  card.dataset.postId = post.id; 
  
  card.innerHTML = `
    ${mediaHtml}
    <div class="post-overlay-content">
      <div class="post-info-left">
        <div class="post-creator-row" onclick="window.location.href='perfil.html?id=${post.author_id}'">
          <img src="${escapeHtml(authorAvatar)}">
          <span class="creator-name">@${escapeHtml(authorName.replace(/\s/g, '').toLowerCase())}</span>
        </div>
        ${renderPostText(post)}
      </div>
      <div class="post-actions-floating">
        ${followAvatarHtml}
        <div class="action-group reaction-btn">
          <span class="reaction-display" id="reaction-display-${post.id}" data-prev="${userReaction}" onclick="openReactionPicker('${post.id}', event)" oncontextmenu="openReactionPicker('${post.id}', event); return false;">${userReaction}</span>
          <span id="reaction-count-${post.id}">${likeCount}</span>
        </div>
        <div class="action-group" onclick="event.stopPropagation(); toggleComments('${post.id}')"><i class="fa-regular fa-comment"></i><span>${commentCount}</span></div>
        <div class="action-group" onclick="event.stopPropagation(); toggleSave('${post.id}', ${isSaved})"><i class="${isSaved ? 'fa-solid' : 'fa-regular'} fa-bookmark ${isSaved ? 'saved' : ''}" id="save-icon-${post.id}"></i><span>${saveCount}</span></div>
        <div class="action-group" onclick="event.stopPropagation(); openShareSheet('${escapeHtml(post.content || '')}', '${escapeHtml(post.media_url || '')}')"><i class="fa-solid fa-share"></i><span>Partilhar</span></div>
        ${remixBtn}
      </div>
    </div>
    <div class="comments-section" id="comments-${post.id}">
      <div class="comments-header"><h3>Comentários</h3><i class="fa-solid fa-xmark" onclick="toggleComments('${post.id}')"></i></div>
      <div class="comments-list-container" id="comments-list-${post.id}"><p style="color: var(--text-muted); text-align: center; margin-top: 20px;">A carregar...</p></div>
      <div class="comment-input-area"><input type="text" id="comment-input-${post.id}" placeholder="Adiciona um comentário..."><button onclick="addComment('${post.id}', '${post.author_id}')"><i class="fa-solid fa-paper-plane"></i></button></div>
    </div>`;
  feed.appendChild(card);
}

// ==========================================
// RENDER DUELO
// ==========================================
function renderDuelCard(duel, feed) {
  const creatorName = duel.author_username || 'Utilizador FLY'; 
  const creatorAvatar = (duel.author_avatar && duel.author_avatar.trim() !== '') ? duel.author_avatar : '../assets/default-avatar.png';
  const votesA = duel.votes_a || 0; const votesB = duel.votes_b || 0; const totalVotes = votesA + votesB;
  const now = new Date(); const endsAt = new Date(duel.ends_at); const diffMs = endsAt - now;
  let timeString = '';
  if (diffMs <= 0) { timeString = 'Encerrado'; } else { const diffHrs = Math.floor(diffMs / 3600000); const diffMins = Math.floor((diffMs % 3600000) / 60000); timeString = diffHrs > 0 ? `${diffHrs}h ${diffMins}m` : `${diffMins}m`; }
  const imgA = duel.option_a_image || ''; const imgB = duel.option_b_image || '';
  const isVideoA = imgA && imgA.trim() !== '' && (imgA.match(/\.(mp4|webm|ogg)$/i) || duel.option_a_type === 'video');
  const isVideoB = imgB && imgB.trim() !== '' && (imgB.match(/\.(mp4|webm|ogg)$/i) || duel.option_b_type === 'video');
  
  let mediaHtmlA = isVideoA ? `<div class="duel-video-lazy duel-video-a" data-src="${escapeHtml(imgA)}" style="width:100%; height:130px; background:#000; position:relative; overflow:hidden; cursor:pointer;" onclick="handleDuelSoundTap('${duel.id}', 'A', event)"><div class="duel-video-placeholder" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; z-index:1;"><i class="fa-solid fa-play" style="color:white; font-size:2rem; opacity:0.5;"></i></div><div class="duel-sound-icon" style="position:absolute; top:8px; right:8px; background:rgba(0,0,0,0.6); width:26px; height:26px; border-radius:50%; display:flex; align-items:center; justify-content:center; color:white; font-size:0.75rem; z-index:10;"><i class="fa-solid fa-volume-xmark"></i></div></div>` : (imgA && imgA.trim() !== '' ? `<img src="${escapeHtml(imgA)}" loading="lazy" style="width:100%; height:130px; object-fit:cover; display:block;" onerror="this.src='https://via.placeholder.com/150x100?text=A'">` : `<div style="width:100%; height:130px; background:linear-gradient(45deg, #0066ff, #00ccff); display:flex; justify-content:center; align-items:center; color:white; font-weight:bold; font-size:1.5rem;">A</div>`);
  let mediaHtmlB = isVideoB ? `<div class="duel-video-lazy duel-video-b" data-src="${escapeHtml(imgB)}" style="width:100%; height:130px; background:#000; position:relative; overflow:hidden; cursor:pointer;" onclick="handleDuelSoundTap('${duel.id}', 'B', event)"><div class="duel-video-placeholder" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; z-index:1;"><i class="fa-solid fa-play" style="color:white; font-size:2rem; opacity:0.5;"></i></div><div class="duel-sound-icon" style="position:absolute; top:8px; right:8px; background:rgba(0,0,0,0.6); width:26px; height:26px; border-radius:50%; display:flex; align-items:center; justify-content:center; color:white; font-size:0.75rem; z-index:10;"><i class="fa-solid fa-volume-xmark"></i></div></div>` : (imgB && imgB.trim() !== '' ? `<img src="${escapeHtml(imgB)}" loading="lazy" style="width:100%; height:130px; object-fit:cover; display:block;" onerror="this.src='https://via.placeholder.com/150x100?text=B'">` : `<div style="width:100%; height:130px; background:linear-gradient(45deg, #7e22ce, #ec4899); display:flex; justify-content:center; align-items:center; color:white; font-weight:bold; font-size:1.5rem;">B</div>`);

  const card = document.createElement('div'); card.className = 'feed-duel-card'; card.id = `duel-${duel.id}`; card.dataset.postId = duel.id; 
  card.innerHTML = `<div class="duel-inner"><div class="feed-duel-header"><div class="creator" onclick="window.location.href='perfil.html?id=${duel.author_id}'"><img src="${escapeHtml(creatorAvatar)}"><div class="creator-info"><h4>${escapeHtml(creatorName)} ${duel.author_is_premium ? '👑' : ''} <span style="color:#a855f7; font-size:0.7rem; font-weight:bold; margin-left:5px;"><i class="fa-solid fa-trophy"></i> DUELO</span></h4><span>Termina em ${timeString}</span></div></div></div><div class="feed-duel-question">${escapeHtml(duel.question)}</div><div class="feed-duel-options"><div class="feed-duel-option">${mediaHtmlA}<div class="opt-text">${escapeHtml(duel.option_a_text)}</div></div><div class="feed-duel-vs">VS</div><div class="feed-duel-option">${mediaHtmlB}<div class="opt-text">${escapeHtml(duel.option_b_text)}</div></div></div><div class="feed-duel-footer"><div class="feed-duel-stats"><div><i class="fa-solid fa-users"></i> ${totalVotes} votos</div><div><i class="fa-solid fa-clock"></i> ${timeString}</div></div><button class="feed-duel-btn" onclick="window.location.href='duelo.html?id=${duel.id}'"><i class="fa-solid fa-check"></i> Votar</button></div></div>`;
  feed.appendChild(card);
}

// ==========================================
// RENDER LIVE ATIVA
// ===========================================
function renderLiveCard(live, feed) {
  const authorName = live.author_username || 'Host FLY';
  const authorAvatar = (live.author_avatar && live.author_avatar.trim() !== '') ? live.author_avatar : '../assets/default-avatar.png';
  
  const card = document.createElement('div');
  card.className = 'live-feed-card';
  card.id = `live-${live.live_id}`;
  card.dataset.postId = live.live_id;
  
  card.innerHTML = `
    <div class="live-feed-inner">
      <div class="live-feed-badge">
        <span class="live-feed-dot"></span> LIVE
      </div>
      <div class="live-feed-avatar-wrap">
        <div class="live-pulse-ring"></div>
        <div class="live-pulse-ring"></div>
        <img src="${escapeHtml(authorAvatar)}" class="live-feed-avatar" onerror="this.src='../assets/default-avatar.png'">
      </div>
      <div class="live-feed-title">${escapeHtml(live.live_title || 'Live')}</div>
      <div class="live-feed-host">
        <i class="fa-solid fa-user"></i> @${escapeHtml(authorName.toLowerCase().replace(/\s/g, ''))}
      </div>
      <button class="live-feed-btn" onclick="event.stopPropagation(); window.location.href='live.html?host=${live.author_id}&role=viewer'">
        <i class="fa-solid fa-video"></i> Entrar na Live
      </button>
      <div class="live-feed-tip"><i class="fa-solid fa-fire"></i> Ao vivo agora · Toca para assistir</div>
    </div>`;
  feed.appendChild(card);
}

// ==========================================
// RENDER BATALHA ATIVA
// ===========================================
function renderBattleCard(battle, feed) {
  const nameA = battle.battle_host_a_name || 'Host A';
  const nameB = battle.battle_host_b_name || 'Host B';
  const avatarA = (battle.battle_host_a_avatar && battle.battle_host_a_avatar.trim() !== '') ? battle.battle_host_a_avatar : '../assets/default-avatar.png';
  const avatarB = (battle.battle_host_b_avatar && battle.battle_host_b_avatar.trim() !== '') ? battle.battle_host_b_avatar : '../assets/default-avatar.png';
  
  const card = document.createElement('div');
  card.className = 'battle-feed-card';
  card.id = `battle-${battle.battle_id}`;
  card.dataset.postId = battle.battle_id;
  
  card.innerHTML = `
    <div class="battle-feed-inner">
      <div class="battle-feed-badge">
        <i class="fa-solid fa-swords"></i> BATALHA AO VIVO
      </div>
      <div class="battle-feed-hosts">
        <div class="battle-host">
          <img src="${escapeHtml(avatarA)}" onerror="this.src='../assets/default-avatar.png'">
          <span>${escapeHtml(nameA)}</span>
        </div>
        <div class="battle-feed-vs">VS</div>
        <div class="battle-host">
          <img src="${escapeHtml(avatarB)}" onerror="this.src='../assets/default-avatar.png'">
          <span>${escapeHtml(nameB)}</span>
        </div>
      </div>
      <div class="battle-feed-title">${escapeHtml(battle.live_title || 'Batalha FLY')}</div>
      <button class="battle-feed-btn" onclick="event.stopPropagation(); window.location.href='live.html?battle_id=${battle.battle_id}&battle_role=viewer&host=${battle.battle_host_a_id}'">
        <i class="fa-solid fa-fire"></i> Ver Batalha e Votar
      </button>
      <div class="battle-feed-tip"><i class="fa-solid fa-bolt"></i> Dois criadores em duelo agora!</div>
    </div>`;
  feed.appendChild(card);
}

// ==========================================
// LÓGICA DO CLIQUE E COMENTÁRIOS
// ==========================================
function handleMediaClick(event, postId, isLiked, mediaUrl, mediaType) { if (event.target.closest('.action-group')) return; if (event.target.tagName === 'AUDIO' || (event.target.tagName === 'VIDEO' && event.offsetY > event.target.offsetHeight - 40)) return; if (clickTimeout !== null) { clearTimeout(clickTimeout); clickTimeout = null; handleDoubleTap(postId, isLiked); } else { clickTimeout = setTimeout(() => { clickTimeout = null; openLightbox(mediaUrl, mediaType); }, 300); } }
function handleDoubleTap(postId, isLiked) { const heart = document.getElementById(`heart-anim-${postId}`); if (heart) { heart.classList.remove('pop'); void heart.offsetWidth; heart.classList.add('pop'); } if (!isLiked) { const btn = document.querySelector(`#post-${postId} .reaction-display`); if (btn) { btn.innerText = '❤️'; btn.classList.add('pop'); setTimeout(() => btn.classList.remove('pop'), 400); } toggleLike(postId, false); } }
function openLightbox(url, type) { if (!url || url.trim() === '') return; const imgEl = document.getElementById('lightboxImg'); const vidEl = document.getElementById('lightboxVideo'); const audEl = document.getElementById('lightboxAudio'); imgEl.style.display = 'none'; imgEl.removeAttribute('src'); vidEl.style.display = 'none'; vidEl.pause(); vidEl.removeAttribute('src'); audEl.style.display = 'none'; audEl.pause(); audEl.removeAttribute('src'); if (type === 'video') { vidEl.style.display = 'block'; vidEl.src = url; vidEl.muted = false; vidEl.play().catch(e => console.log("Autoplay bloqueado:", e)); } else if (type === 'audio') { audEl.style.display = 'block'; audEl.src = url; audEl.play().catch(e => console.log("Autoplay bloqueado:", e)); } else { imgEl.style.display = 'block'; imgEl.src = url; } document.getElementById('lightbox').style.display = 'flex'; }
function closeLightbox() { const vidEl = document.getElementById('lightboxVideo'); const audEl = document.getElementById('lightboxAudio'); const imgEl = document.getElementById('lightboxImg'); vidEl.pause(); vidEl.removeAttribute('src'); audEl.pause(); audEl.removeAttribute('src'); imgEl.removeAttribute('src'); document.getElementById('lightbox').style.display = 'none'; }
async function toggleComments(postId) { const section = document.getElementById(`comments-${postId}`); if (!section) return; document.querySelectorAll('.comments-section').forEach(s => { if (s !== section) s.classList.remove('show'); }); if (section.classList.contains('show')) { section.classList.remove('show'); } else { section.classList.add('show'); loadComments(postId); } }
async function loadComments(postId) { const list = document.getElementById(`comments-list-${postId}`); if(!list) return; list.innerHTML = `<p style="color: var(--text-muted); text-align: center;">A carregar...</p>`; const { data: comments, error } = await supabaseClient.from('comments').select(`*, profiles ( username, avatar_url )`).eq('post_id', postId).order('created_at', { ascending: true }); if (error) { list.innerHTML = 'Erro.'; return; } list.innerHTML = ''; if (comments.length === 0) { list.innerHTML = '<p style="color: var(--text-muted); text-align: center; margin-top: 20px;">Sem comentários ainda. Sê o primeiro!</p>'; return; } comments.forEach(c => { const author = c.profiles ? c.profiles.username : 'User'; const avatar = (c.profiles && c.profiles.avatar_url && c.profiles.avatar_url.trim() !== '') ? c.profiles.avatar_url : '../assets/default-avatar.png'; list.innerHTML += `<div class="comment-item"><img src="${escapeHtml(avatar)}"><div><strong>${escapeHtml(author)}</strong><p>${escapeHtml(c.content)}</p></div></div>`; }); }
async function addComment(postId, postOwnerId) { const input = document.getElementById(`comment-input-${postId}`); const text = input.value.trim(); if (!text) return; input.value = ''; try { const { error } = await supabaseClient.from('comments').insert([{ post_id: postId, user_id: currentUser, content: text }]); if (error) throw error; if (postOwnerId !== currentUser) { await supabaseClient.from('notifications').insert([{ user_id: postOwnerId, sender_id: currentUser, type: 'comment', post_id: postId }]); } loadComments(postId); input.focus(); } catch (err) { showToast('Erro ao enviar comentário.', 'error'); input.value = text; } }

// Funções de ação do Menu Global dinâmico
function openVideoQualityMenu() { closeHeaderMenu(); if (!activeVisiblePostId) return; const post = allPosts.find(p => p.id === activeVisiblePostId); if (!post || post.media_type !== 'video') return; activeVideoElement = document.querySelector(`#post-${post.id} video`); document.getElementById('qualityModal').style.display = 'flex'; document.querySelectorAll('#qualityModal .sheet-btn').forEach(btn => { btn.classList.remove('active'); if (btn.innerText.toLowerCase().includes(currentVideoQuality.toLowerCase()) || (currentVideoQuality === 'auto' && btn.innerText.includes('Auto'))) btn.classList.add('active'); }); }
function copyPostLink() { closeHeaderMenu(); if (!activeVisiblePostId) return; const url = window.location.origin + '/home.html?post=' + activeVisiblePostId; navigator.clipboard.writeText(url); showToast('Link copiado!', 'success'); }
async function triggerDelete() { closeHeaderMenu(); if (!activeVisiblePostId) return; const post = allPosts.find(p => p.id === activeVisiblePostId); if (!post || post.author_id !== currentUser) return; if (confirm("Tens a certeza que queres apagar esta publicação?")) { try { if (post.media_url && post.media_url.includes('fly_bucket')) { const filePath = post.media_url.split('/fly_bucket/')[1]; if (filePath) await supabaseClient.storage.from('fly_bucket').remove([filePath]); } const { error } = await supabaseClient.from('posts').delete().eq('id', activeVisiblePostId); if (error) throw error; showToast('Apagada!', 'success'); feedOffset = 0; loadFeed(false); } catch (err) { showToast('Erro ao apagar: ' + err.message, 'error'); } } }
function closeQualityModal(event) { if (event && event.target !== event.currentTarget) return; document.getElementById('qualityModal').style.display = 'none'; activeVideoElement = null; }
function setVideoQuality(quality) { currentVideoQuality = quality; localStorage.setItem('fly_video_quality', quality); if (activeVideoElement) { if (quality === '480p') { activeVideoElement.style.filter = 'contrast(0.9) brightness(0.9)'; showToast('Economia de dados ativada.', 'success'); } else { activeVideoElement.style.filter = 'none'; showToast(`Qualidade definida para ${quality}.`, 'success'); } } closeQualityModal(); }

// ==========================================
// FEED LOGIC (FLY PULSE)
// ==========================================
async function checkUser() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (!session) { window.location.href = 'index.html'; return; }
  currentUser = session.user.id;
  const { data: follows } = await supabaseClient.from('follows').select('following_id').eq('follower_id', currentUser);
  myFollowingIds = follows ? follows.map(f => f.following_id) : []; myFollowingIds.push(currentUser);
  await loadFeed(false); setupRealtimeBadges(); subscribeToNewPosts();
}

async function loadFeed(isLoadMore = false) {
  if (isLoadingFeed) return;
  isLoadingFeed = true;
  const feed = document.getElementById('feedContainer');
  
  if (!isLoadMore) {
    feed.innerHTML = `<div class="skeleton-post"></div>`;
    feedOffset = 0;
    allPosts = [];
    activeVisiblePostId = null;
    hasMoreFeed = true;
  }

  try {
    // ✅ NOVO: p_only_following baseado na tab ativa
    const { data: feedItems, error } = await supabaseClient.rpc('get_home_feed_pulse', { 
      p_limit: PAGE_SIZE, 
      p_offset: feedOffset, 
      p_user_id: currentUser,
      p_only_following: currentFeedTab === 'seguindo'
    });
    
    if (error) throw error;
    
    if (!isLoadMore) feed.innerHTML = '';
    
    const items = feedItems || [];
    
    if (items.length === 0) {
      if (!isLoadMore) {
        // ✅ NOVO: Empty state adaptado à tab
        if (currentFeedTab === 'seguindo') {
          feed.innerHTML = `<div class="empty-feed-state"><i class="fa-solid fa-user-group"></i><h3>Ainda não segues ninguém</h3><p>Descobre pessoas em "Para Ti" e segue para ver os posts aqui!</p><button class="btn-primary" style="width: auto; padding: 12px 24px;" onclick="switchFeedTab('parati')">Explorar "Para Ti"</button></div>`;
        } else {
          feed.innerHTML = `<div class="empty-feed-state"><i class="fa-solid fa-users"></i><h3>O teu feed está vazio</h3><p>Segue pessoas ou cria a tua primeira publicação para começar!</p><button class="btn-primary" style="width: auto; padding: 12px 24px;" onclick="openModal()">Criar Publicação</button></div>`;
        }
        hasMoreFeed = false;
      }
    } else {
      items.forEach(item => { 
        if (!allPosts.find(p => p.id === item.id && p.item_type === item.item_type)) {
          allPosts.push(item);
        }
      });
      renderFeed();
      feedOffset += items.length;
      hasMoreFeed = items.length === PAGE_SIZE;
    }
  } catch (err) { 
    console.error('Feed error:', err);
    if (!isLoadMore && feed) feed.innerHTML = `<p style="color:red; text-align:center;">Erro: ${err.message}</p>`; 
  } finally { 
    isLoadingFeed = false; 
  }
}

function renderFeed() {
  const feedContainer = document.getElementById('feedContainer'); 
  feedContainer.innerHTML = '';
  allPosts.forEach(item => { 
    if (item.item_type === 'duel') renderDuelCard(item, feedContainer); 
    else if (item.item_type === 'live') renderLiveCard(item, feedContainer);
    else if (item.item_type === 'battle') renderBattleCard(item, feedContainer);
    else renderPostCard(item, feedContainer); 
  }); 
  setTimeout(() => setupVideoObserver(), 100); 
}

async function setupRealtimeBadges() { updateGlobalChatBadge(currentUser); supabaseClient.channel('realtime-chat-badge').on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `receiver_id=eq.${currentUser}` }, () => { clearTimeout(badgeDebounceTimer); badgeDebounceTimer = setTimeout(() => updateGlobalChatBadge(currentUser), 500); }).subscribe(); }

function subscribeToNewPosts() { 
  supabaseClient.channel('public:posts').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'posts' }, (payload) => { 
    if (payload.new.user_id === currentUser) return; 
    // Se estou em "Para Ti", recarrego sempre. Se estou em "Seguindo", só se for de alguém que sigo
    if (currentFeedTab === 'parati' || myFollowingIds.includes(payload.new.user_id)) { 
      setTimeout(() => { feedOffset = 0; loadFeed(false); }, 1000); 
    } 
  }).subscribe(); 
}

async function toggleLike(postId, isLiked) { const icon = document.getElementById(`like-icon-${postId}`); const countSpan = document.getElementById(`like-count-${postId}`); if(icon) { if (isLiked) { icon.classList.remove('fa-solid', 'active'); icon.classList.add('fa-regular'); if(countSpan) countSpan.innerText = Math.max(0, parseInt(countSpan.innerText) - 1); } else { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'active'); if(countSpan) countSpan.innerText = parseInt(countSpan.innerText) + 1; } icon.setAttribute('onclick', `toggleLike('${postId}', ${!isLiked})`); } try { if (isLiked) { await supabaseClient.from('likes').delete().eq('post_id', postId).eq('user_id', currentUser); } else { await supabaseClient.from('likes').insert([{ post_id: postId, user_id: currentUser, reaction_type: '❤️' }]); } } catch (err) { if(icon) { if (isLiked) { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'active'); if(countSpan) countSpan.innerText = parseInt(countSpan.innerText) + 1; } else { icon.classList.remove('fa-solid', 'active'); icon.classList.add('fa-regular'); if(countSpan) countSpan.innerText = Math.max(0, parseInt(countSpan.innerText) - 1); } } } }

async function toggleSave(postId, isSaved) { const icon = document.getElementById(`save-icon-${postId}`); if (isSaved) { icon.classList.remove('fa-solid', 'saved'); icon.classList.add('fa-regular'); icon.setAttribute('onclick', `toggleSave('${postId}', false)`); } else { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'saved'); icon.setAttribute('onclick', `toggleSave('${postId}', true)`); } try { if (isSaved) { await supabaseClient.from('saved_posts').delete().eq('post_id', postId).eq('user_id', currentUser); } else { await supabaseClient.from('saved_posts').insert([{ post_id: postId, user_id: currentUser }]); } } catch (err) { if (isSaved) { icon.classList.remove('fa-regular'); icon.classList.add('fa-solid', 'saved'); icon.setAttribute('onclick', `toggleSave('${postId}', true)`); } else { icon.classList.remove('fa-solid', 'saved'); icon.classList.add('fa-regular'); icon.setAttribute('onclick', `toggleSave('${postId}', false)`); } showToast('Erro ao guardar.', 'error'); } }

async function openShareSheet(content, mediaUrl) { currentShareData = { content, mediaUrl }; document.getElementById('shareSheet').style.display = 'flex'; const list = document.getElementById('shareFriendsList'); list.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">A carregar...</p>'; const { data: friends } = await supabaseClient.from('friendships').select('requester_id, addressee_id').eq('status', 'aceite').or(`requester_id.eq.${currentUser},addressee_id.eq.${currentUser}`).limit(10); if (!friends || friends.length === 0) { list.innerHTML = '<p style="color: var(--text-muted); font-size: 0.85rem;">Adiciona amigos para partilhares.</p>'; return; } const friendIds = friends.map(f => f.requester_id === currentUser ? f.addressee_id : f.requester_id); const { data: profiles } = await supabaseClient.from('profiles').select('id, username, avatar_url').in('id', friendIds); list.innerHTML = ''; if (profiles) profiles.forEach(p => { const av = (p.avatar_url && p.avatar_url.trim() !== '') ? p.avatar_url : '../assets/default-avatar.png'; list.innerHTML += `<div class="share-friend-item" onclick="sendPostToChat('${p.id}')"><img src="${escapeHtml(av)}"><span>${escapeHtml(p.username.split(' ')[0])}</span></div>`; }); }
function closeShareSheet(event) { if (event && event.target !== event.currentTarget) return; document.getElementById('shareSheet').style.display = 'none'; }
async function shareAction(type) { if (!currentShareData) return; const urlToShare = currentShareData.mediaUrl ? currentShareData.mediaUrl : window.location.origin + '/home.html'; const textToShare = currentShareData.content ? `${currentShareData.content}\n\nVê no FLY: ${urlToShare}` : `Vê esta publicação no FLY: ${urlToShare}`; if (type === 'copy') { await navigator.clipboard.writeText(textToShare); showToast('Link copiado!', 'success'); closeShareSheet(); } else if (type === 'whatsapp') { window.open(`https://wa.me/?text=${encodeURIComponent(textToShare)}`, '_blank'); closeShareSheet(); } }
async function sendPostToChat(friendId) { if (!currentShareData) return; const urlToShare = currentShareData.mediaUrl ? currentShareData.mediaUrl : window.location.origin + '/home.html'; const textToSend = `Vê esta publicação no FLY: ${urlToShare}`; const { error } = await supabaseClient.from('messages').insert([{ sender_id: currentUser, receiver_id: friendId, content: textToSend, is_read: false }]); if (error) { showToast('Erro ao enviar.', 'error'); } else { showToast('Enviado no chat!', 'success'); closeShareSheet(); window.location.href = `conversa.html?seller_id=${friendId}`; } }

// ==========================================
// CRIAR PUBLICAÇÃO
// ==========================================
function openModal() { document.getElementById('postContent').value = ''; resetPreview(); document.getElementById('createModal').style.display = 'flex'; document.getElementById('coverUploadArea').style.display = 'none'; }
function closeModal() { document.getElementById('createModal').style.display = 'none'; resetPreview(); currentRemixOfId = null; isRemixMode = false; }
function resetPreview() { selectedMediaFile = null; selectedMediaType = null; selectedCoverFile = null; document.getElementById('postMedia').value = ''; document.getElementById('coverInput').value = ''; const img = document.getElementById('mediaPreviewImg'); img.style.display = 'none'; img.removeAttribute('src'); const vid = document.getElementById('mediaPreviewVideo'); vid.style.display = 'none'; vid.removeAttribute('src'); vid.pause(); const aud = document.getElementById('mediaPreviewAudio'); aud.style.display = 'none'; aud.removeAttribute('src'); aud.pause(); const cov = document.getElementById('coverPreview'); cov.style.display = 'none'; cov.removeAttribute('src'); }
function previewMedia(event) { const file = event.target.files[0]; if (!file) return; selectedMediaFile = file; selectedMediaType = file.type.startsWith('video/') ? 'video' : (file.type.startsWith('audio/') ? 'audio' : 'image'); const url = URL.createObjectURL(file); const img = document.getElementById('mediaPreviewImg'); const vid = document.getElementById('mediaPreviewVideo'); const aud = document.getElementById('mediaPreviewAudio'); const coverArea = document.getElementById('coverUploadArea'); img.style.display = 'none'; vid.style.display = 'none'; aud.style.display = 'none'; coverArea.style.display = 'none'; if (selectedMediaType === 'video') { vid.src = url; vid.style.display = 'block'; coverArea.style.display = 'block'; } else if (selectedMediaType === 'audio') { aud.src = url; aud.style.display = 'block'; } else { img.src = url; img.style.display = 'block'; } }
function previewCover(event) { const file = event.target.files[0]; if (!file) return; selectedCoverFile = file; const preview = document.getElementById('coverPreview'); preview.src = URL.createObjectURL(file); preview.style.display = 'inline-block'; }
async function publishPost() { const content = document.getElementById('postContent').value.trim(); const btn = document.getElementById('btnPublishPost'); if (isRemixMode && !selectedMediaFile) { showToast('Para fazer um Remix tens de escolher um vídeo!', 'error'); return; } if (!content && !selectedMediaFile) { showToast('Escreve algo ou escolhe uma mídia!', 'error'); return; } btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>'; btn.disabled = true; let mediaUrl = null; let finalMediaType = null; let coverUrl = null; if (selectedMediaFile) { const fileExt = selectedMediaFile.name.split('.').pop(); const fileName = `posts/${Date.now()}.${fileExt}`; const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedMediaFile); if (uploadError) { showToast('Erro: ' + uploadError.message, 'error'); btn.innerHTML = 'Publicar'; btn.disabled = false; return; } const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); mediaUrl = publicUrl.publicUrl; finalMediaType = selectedMediaType; } if (selectedCoverFile) { const fileExt = selectedCoverFile.name.split('.').pop(); const fileName = `posts/cover_${Date.now()}.${fileExt}`; const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(fileName, selectedCoverFile); if (!uploadError) { const { data: publicUrl } = supabaseClient.storage.from('fly_bucket').getPublicUrl(fileName); coverUrl = publicUrl.publicUrl; } } const postData = { user_id: currentUser, content, media_url: mediaUrl, media_type: finalMediaType, thumbnail_url: coverUrl, remix_of: currentRemixOfId }; const { error: dbError } = await supabaseClient.from('posts').insert([postData]); if (dbError) { showToast('Erro: ' + dbError.message, 'error'); btn.innerHTML = 'Publicar'; btn.disabled = false; return; } closeModal(); btn.innerHTML = 'Publicar'; btn.disabled = false; feedOffset = 0; loadFeed(false); }

// ==========================================
// REMIX
// ==========================================
async function startRemix(postId, authorName) { currentRemixOfId = postId; isRemixMode = true; remixRecordedBlob = null; const original = document.getElementById('remixOriginalVideo'); const camera = document.getElementById('remixCameraVideo'); const preview = document.getElementById('remixPreviewVideo'); const publishButton = document.getElementById('publishRemixButton'); remixQuality = document.getElementById('remixQualitySelect').value; try { const { data, error } = await supabaseClient.from('posts').select('id, media_url, media_type').eq('id', postId).single(); if (error || !data || data.media_type !== 'video' || !data.media_url) throw error || new Error('Vídeo original indisponível'); original.pause(); original.removeAttribute('src'); original.crossOrigin = 'anonymous'; original.preload = 'metadata'; original.loop = true; original.src = data.media_url; original.load(); document.getElementById('remixCaption').value = `Remix de @${authorName}: `; preview.pause(); preview.removeAttribute('src'); preview.style.display = 'none'; camera.style.display = 'block'; document.querySelector('.remix-studio-grid').style.display = 'grid'; publishButton.disabled = true; document.getElementById('remixRecordButton').textContent = 'Gravar (máx. 60 s)'; document.getElementById('remixStudio').style.display = 'flex'; await startRemixCamera(); await waitForRemixVideo(original, 20000); } catch (err) { console.error('Erro ao iniciar Remix:', err); if (remixStream) remixStream.getTracks().forEach(track => track.stop()); remixStream = null; cleanupRemixCapture(); showToast(err.message || 'Não foi possível abrir o vídeo original para o Remix.', 'error'); currentRemixOfId = null; isRemixMode = false; } }
async function startRemixCamera() { if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { showToast('Este navegador não suporta gravação de vídeo.', 'error'); return; } try { if (remixStream) remixStream.getTracks().forEach(track => track.stop()); const idealWidth = remixQuality === 'light' ? 360 : 480; const idealHeight = remixQuality === 'light' ? 640 : 854; const idealFps = remixQuality === 'light' ? 20 : 24; remixStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: remixFacingMode, width: { ideal: idealWidth }, height: { ideal: idealHeight }, frameRate: { ideal: idealFps, max: 30 } }, audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }); const camera = document.getElementById('remixCameraVideo'); camera.srcObject = remixStream; await camera.play(); } catch (err) { console.error(err); showToast('Permite o acesso à câmara e ao microfone num endereço HTTPS.', 'error'); } }
async function switchRemixCamera() { remixFacingMode = remixFacingMode === 'user' ? 'environment' : 'user'; await startRemixCamera(); }
function waitForRemixVideo(video, timeoutMs = 15000) { if (video.readyState >= 2 && video.videoWidth > 0) return Promise.resolve(); return new Promise((resolve, reject) => { let settled = false; const finish = (error) => { if (settled) return; settled = true; clearTimeout(timer); video.removeEventListener('loadeddata', onReady); video.removeEventListener('canplay', onReady); video.removeEventListener('error', onError); error ? reject(error) : resolve(); }; const onReady = () => { if (video.readyState >= 2 && video.videoWidth > 0) finish(); }; const onError = () => finish(new Error('O vídeo original não pôde ser descodificado.')); const timer = setTimeout(() => finish(new Error('O vídeo original demorou muito a carregar.')), timeoutMs); video.addEventListener('loadeddata', onReady); video.addEventListener('canplay', onReady); video.addEventListener('error', onError); onReady(); }); }
function drawRemixVideoCover(ctx, video, x, y, width, height) { if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return; const scale = Math.max(width / video.videoWidth, height / video.videoHeight); const sw = width / scale, sh = height / scale; const sx = (video.videoWidth - sw) / 2, sy = (video.videoHeight - sh) / 2; ctx.drawImage(video, sx, sy, sw, sh, x, y, width, height); }
function drawRemixComposite() { const canvas = document.getElementById('remixCompositeCanvas'); const original = document.getElementById('remixOriginalVideo'); const camera = document.getElementById('remixCameraVideo'); if (!canvas || !original || !camera) return; canvas.width = remixQuality === 'light' ? 360 : 480; canvas.height = remixQuality === 'light' ? 640 : 854; const ctx = canvas.getContext('2d', { alpha: false }); const halfHeight = canvas.height / 2; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height); drawRemixVideoCover(ctx, original, 0, 0, canvas.width, halfHeight); drawRemixVideoCover(ctx, camera, 0, halfHeight, canvas.width, halfHeight); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(0, halfHeight - 1, canvas.width, 2); const fps = remixQuality === 'light' ? 20 : 24; remixDrawFrame = setTimeout(drawRemixComposite, 1000 / fps); }
async function createRemixRecordingStream() { const canvas = document.getElementById('remixCompositeCanvas'); const original = document.getElementById('remixOriginalVideo'); if (!canvas.captureStream) throw new Error('A composição de vídeo não é suportada neste navegador.'); await waitForRemixVideo(original, 20000); const camera = document.getElementById('remixCameraVideo'); if (!camera || camera.readyState < 2 || !camera.videoWidth) throw new Error('A imagem da câmara ainda não está pronta.'); if (original.ended) original.currentTime = 0; if (original.paused) await original.play(); if (remixDrawFrame) clearTimeout(remixDrawFrame); drawRemixComposite(); await new Promise(resolve => setTimeout(resolve, 90)); let output; const fps = remixQuality === 'light' ? 20 : 24; try { output = canvas.captureStream(fps); } catch (captureError) { throw new Error('O navegador bloqueou a composição do vídeo original.'); } const tracks = [...output.getVideoTracks()]; const AudioContextClass = window.AudioContext || window.webkitAudioContext; if (AudioContextClass && remixStream?.getAudioTracks().length) { remixAudioContext = new AudioContextClass(); await remixAudioContext.resume(); remixAudioDestination = remixAudioContext.createMediaStreamDestination(); const micSource = remixAudioContext.createMediaStreamSource(new MediaStream(remixStream.getAudioTracks())); const micGain = remixAudioContext.createGain(); micGain.gain.value = 1; micSource.connect(micGain).connect(remixAudioDestination); const captureOriginal = original.captureStream || original.mozCaptureStream; if (captureOriginal) { try { remixOriginalAudioStream = captureOriginal.call(original); if (remixOriginalAudioStream.getAudioTracks().length) { const originalSource = remixAudioContext.createMediaStreamSource(new MediaStream(remixOriginalAudioStream.getAudioTracks())); const originalGain = remixAudioContext.createGain(); originalGain.gain.value = 0.75; originalSource.connect(originalGain).connect(remixAudioDestination); } } catch (audioError) { console.warn('Áudio original indisponível.', audioError); } } tracks.push(...remixAudioDestination.stream.getAudioTracks()); } return new MediaStream(tracks); }
function cleanupRemixCapture() { if (remixDrawFrame) clearTimeout(remixDrawFrame); remixDrawFrame = null; if (remixStopTimer) clearTimeout(remixStopTimer); remixStopTimer = null; if (remixAudioContext) { remixAudioContext.close().catch(() => {}); } remixAudioContext = null; remixAudioDestination = null; remixOriginalAudioStream = null; }
async function toggleRemixRecording() { if (remixRecorder && remixRecorder.state === 'recording') { remixRecorder.stop(); return; } if (!remixStream) { showToast('A câmara ainda não está disponível.', 'error'); return; } try { const combinedStream = await createRemixRecordingStream(); const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find(type => MediaRecorder.isTypeSupported(type)); if (!mime) throw new Error('Formato de gravação não suportado.'); remixChunks = []; const videoBitrate = remixQuality === 'light' ? 650000 : 1100000; const audioBitrate = remixQuality === 'light' ? 64000 : 96000; const recorderOptions = { mimeType: mime, videoBitsPerSecond: videoBitrate, audioBitsPerSecond: audioBitrate }; try { remixRecorder = new MediaRecorder(combinedStream, recorderOptions); } catch (optionError) { remixRecorder = new MediaRecorder(combinedStream, { mimeType: mime }); } remixRecorder.ondataavailable = event => { if (event.data?.size) remixChunks.push(event.data); }; remixRecorder.onerror = event => { console.error('Erro no MediaRecorder:', event.error); showToast('Ocorreu um erro durante a gravação.', 'error'); }; remixRecorder.onstop = () => { remixRecordedBlob = new Blob(remixChunks, { type: mime }); if (!remixRecordedBlob.size) { showToast('A gravação ficou vazia.', 'error'); document.getElementById('remixRecordButton').textContent = 'Gravar novamente'; combinedStream.getTracks().forEach(track => track.stop()); cleanupRemixCapture(); return; } const preview = document.getElementById('remixPreviewVideo'); if (remixPreviewUrl) URL.revokeObjectURL(remixPreviewUrl); remixPreviewUrl = URL.createObjectURL(remixRecordedBlob); preview.src = remixPreviewUrl; preview.style.display = 'block'; preview.load(); document.querySelector('.remix-studio-grid').style.display = 'none'; document.getElementById('publishRemixButton').disabled = false; document.getElementById('remixRecordButton').textContent = 'Gravar novamente'; combinedStream.getTracks().forEach(track => track.stop()); cleanupRemixCapture(); }; remixRecorder.start(1000); document.getElementById('remixRecordButton').textContent = 'Parar gravação'; remixStopTimer = setTimeout(() => { if (remixRecorder?.state === 'recording') remixRecorder.stop(); }, 60000); } catch (err) { console.error('Erro ao gravar Remix:', err); cleanupRemixCapture(); showToast(err.message || 'Não foi possível iniciar a gravação.', 'error'); } }
function retakeRemix() { if (remixRecorder?.state === 'recording') remixRecorder.stop(); remixRecordedBlob = null; const preview = document.getElementById('remixPreviewVideo'); preview.pause(); preview.removeAttribute('src'); preview.style.display = 'none'; if (remixPreviewUrl) URL.revokeObjectURL(remixPreviewUrl); remixPreviewUrl = null; document.querySelector('.remix-studio-grid').style.display = 'grid'; document.getElementById('remixCameraVideo').style.display = 'block'; document.getElementById('publishRemixButton').disabled = true; document.getElementById('remixRecordButton').textContent = 'Gravar (máx. 60 s)'; }
function closeRemixStudio(preserveRemixState = false) { if (remixRecorder?.state === 'recording') remixRecorder.stop(); if (remixStream) remixStream.getTracks().forEach(track => track.stop()); remixStream = null; cleanupRemixCapture(); const original = document.getElementById('remixOriginalVideo'); if (original) { original.pause(); original.removeAttribute('src'); original.load(); } const camera = document.getElementById('remixCameraVideo'); if (camera) camera.srcObject = null; document.getElementById('remixStudio').style.display = 'none'; if (!preserveRemixState) { currentRemixOfId = null; isRemixMode = false; } }
async function publishRemix() { if (!remixRecordedBlob || !currentRemixOfId) return; const ext = remixRecordedBlob.type.includes('mp4') ? 'mp4' : 'webm'; selectedMediaFile = new File([remixRecordedBlob], `fly-remix-${Date.now()}.${ext}`, { type: remixRecordedBlob.type }); selectedMediaType = 'video'; document.getElementById('postContent').value = document.getElementById('remixCaption').value.trim(); closeRemixStudio(true); await publishPost(); }

// ==========================================
// PESQUISA
// ==========================================
function closeSearchModal() { document.getElementById('searchModal').style.display = 'none'; }
function switchSearchTab(tab, btnElement) { currentSearchTab = tab; document.querySelectorAll('.search-tab').forEach(el => el.classList.remove('active')); if (btnElement) btnElement.classList.add('active'); const input = document.querySelector('#searchModal .search-input-modal'); if (input && input.value) filterPosts(input.value); }
function filterPosts(query) { const resultsDiv = document.getElementById('searchResults'); if (!query) { resultsDiv.innerHTML = "Escreve algo."; return; } let filtered = allPosts.filter(p => p.content && p.content.toLowerCase().includes(query.toLowerCase())); if (currentSearchTab === 'seguindo') { filtered = filtered.filter(p => myFollowingIds.includes(p.author_id) && p.author_id !== currentUser); } else if (currentSearchTab === 'videos') { filtered = filtered.filter(p => p.media_type === 'video'); } else if (currentSearchTab === 'explorar') { filtered = filtered.sort(() => 0.5 - Math.random()); } if (filtered.length === 0) { resultsDiv.innerHTML = "Nenhum post encontrado."; return; } resultsDiv.innerHTML = ''; filtered.forEach(p => { const author = p.author_username ? p.author_username : 'User'; resultsDiv.innerHTML += `<div style="background:rgba(255,255,255,0.1); padding:10px; border-radius:10px; margin-bottom:10px; text-align:left;"><strong style="color:var(--neon)">${escapeHtml(author)}:</strong> ${escapeHtml(p.content || '')}</div>`; }); }

// ==========================================
// BANNER DE BATALHAS ATIVAS
// ==========================================
async function loadActiveBattles() {
  const container = document.getElementById('battleBannerContainer');
  if (!container) return;
  try {
    const { data: battles, error } = await supabaseClient
      .from('live_battles')
      .select('id, host_a_id, host_b_id, battle_code, started_at, ends_at, status')
      .eq('status', 'active')
      .order('started_at', { ascending: false })
      .limit(1);
    if (error || !battles || battles.length === 0) { container.style.display = 'none'; return; }
    const battle = battles[0];
    const { data: profiles } = await supabaseClient
      .from('profiles').select('id, username, avatar_url')
      .in('id', [battle.host_a_id, battle.host_b_id]);
    const hostA = profiles?.find(p => p.id === battle.host_a_id);
    const hostB = profiles?.find(p => p.id === battle.host_b_id);
    const avatarA = (hostA?.avatar_url && hostA.avatar_url.trim() !== '') ? escapeHtml(hostA.avatar_url) : '../assets/default-avatar.png';
    const avatarB = (hostB?.avatar_url && hostB.avatar_url.trim() !== '') ? escapeHtml(hostB.avatar_url) : '../assets/default-avatar.png';
    const nameA = hostA?.username || 'Host A';
    const nameB = hostB?.username || 'Host B';
    const banner = document.getElementById('battleBanner');
    banner.innerHTML = `
      <div class="battle-banner-icon"><i class="fa-solid fa-swords"></i></div>
      <div class="battle-banner-avatars">
        <img src="${avatarA}" onerror="this.src='../assets/default-avatar.png'">
        <img src="${avatarB}" onerror="this.src='../assets/default-avatar.png'">
      </div>
      <div class="battle-banner-info">
        <strong>${escapeHtml(nameA)} vs ${escapeHtml(nameB)}</strong>
        <span><span class="live-dot"></span> Batalha ao vivo · Entra e vota!</span>
      </div>
      <i class="fa-solid fa-chevron-right battle-banner-arrow"></i>`;
    banner.onclick = () => {
      window.location.href = `live.html?battle_id=${battle.id}&battle_role=viewer&host=${battle.host_a_id}`;
    };
    container.style.display = 'block';
  } catch (err) { console.error('Erro ao carregar batalhas:', err); container.style.display = 'none'; }
}

function setupBattleRealtime() {
  supabaseClient.channel('home-battles-realtime')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'live_battles' }, () => { loadActiveBattles(); })
    .subscribe();
}

// ==========================================
// OFFLINE
// ==========================================
function setupOffline() { const banner = document.getElementById('offlineBanner'); if (!banner) return; const update = () => banner.classList.toggle('show', !navigator.onLine); window.addEventListener('online', update); window.addEventListener('offline', update); update(); }

// ARRANQUE
setupOffline();
checkUser();

setTimeout(() => {
  loadActiveBattles();
  setupBattleRealtime();
  setInterval(loadActiveBattles, 30000);
}, 1500);