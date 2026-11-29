/* =========================================
   FLY · HOME GRUPOS INTEGRATION
   Injeta widget e aba "Explorar" sem quebrar home.part1.js
   ========================================= */

(function() {
  let currentUserId = null;

  async function initGroupsHome() {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (!session) return;
    currentUserId = session.user.id;

    // 1. Injetar o Widget na Home
    injectGroupsWidget();

    // 2. Intercetar a troca de aba do feed para a aba "Explorar"
    interceptSwitchFeedTab();
  }

  // ─── INJETAR WIDGET NA HOME ───
  async function injectGroupsWidget() {
    const widgetsContainer = document.getElementById('widgetsContainer');
    if (!widgetsContainer || document.getElementById('flyGroupsWidget')) return;

    const widget = document.createElement('div');
    widget.className = 'fly-groups-card';
    widget.id = 'flyGroupsWidget';
    widget.innerHTML = `
      <div class="groups-widget-header">
        <div class="groups-widget-title">
          <i class="fa-solid fa-users-rectangle" style="color:#a855f7;"></i> Reunir Cambas
        </div>
        <a href="grupos.html" class="groups-see-all">Ver todos <i class="fa-solid fa-chevron-right"></i></a>
      </div>
      <p class="groups-widget-subtitle">Descobre e entra em grupos</p>
      <div class="groups-widget-scroll" id="groupsWidgetScroll">
        <div class="groups-widget-skeleton"></div>
        <div class="groups-widget-skeleton"></div>
        <div class="groups-widget-skeleton"></div>
      </div>
    `;
    
    // Inserir antes do primeiro card (Fly Pulse)
    widgetsContainer.insertBefore(widget, widgetsContainer.firstChild);

    try {
      // Buscar grupos públicos ou recentes
      const { data: groups, error } = await supabaseClient
        .from('groups')
        .select('id, name, avatar_url, is_private')
        .eq('is_private', false)
        .order('created_at', { ascending: false })
        .limit(8);

      const scroll = document.getElementById('groupsWidgetScroll');
      if (error || !groups || groups.length === 0) {
        widget.style.display = 'none'; // Esconde se não houver grupos
        return;
      }

      scroll.innerHTML = groups.map(g => {
        const avatar = g.avatar_url 
          ? `<img src="${g.avatar_url}" class="group-widget-avatar" alt="">` 
          : `<div class="group-widget-avatar">${g.name.charAt(0).toUpperCase()}</div>`;
        return `
          <a href="grupo.html?id=${g.id}" class="group-widget-item">
            ${avatar}
            <span class="group-widget-name">${g.name}</span>
          </a>
        `;
      }).join('');
      
    } catch (e) {
      console.warn('Erro no widget de grupos:', e);
      widget.style.display = 'none';
    }
  }

  // ─── INTERCEPTAR A ABA EXPLORAR ───
  function interceptSwitchFeedTab() {
    // Guarda a função original
    const originalSwitch = window.switchFeedTab;

    if (!originalSwitch) return;

    // Substitui globalmente
    window.switchFeedTab = function(tab, btnElement) {
      // Executa o comportamento original
      originalSwitch(tab, btnElement);

      // Se a aba for "explorar", injeta os grupos no topo do feed
      if (tab === 'explorar') {
        setTimeout(() => {
          injectExploreGroups();
        }, 100); // pequeno delay para o feed original renderizar primeiro
      }
    };
  }

  async function injectExploreGroups() {
    const feedContainer = document.getElementById('feedContainer');
    if (!feedContainer || document.getElementById('exploreGroupsSection')) return;

    const section = document.createElement('div');
    section.className = 'explore-groups-section';
    section.id = 'exploreGroupsSection';
    section.innerHTML = `
      <div class="explore-groups-header">
        <div class="explore-groups-title">
          <i class="fa-solid fa-users-rectangle"></i> Reunir Cambas
        </div>
        <a href="grupos.html" class="groups-see-all" style="font-size:0.75rem; color:#a855f7; text-decoration:none;">Ver todos</a>
      </div>
      <div class="explore-groups-list" id="exploreGroupsList">
        <p style="color:var(--text-muted); font-size:0.8rem;">A carregar grupos...</p>
      </div>
    `;

    // Insere no TOPO do feed
    feedContainer.insertBefore(section, feedContainer.firstChild);

    try {
      // Buscar grupos (públicos)
      const { data: groups, error } = await supabaseClient
        .from('groups')
        .select('id, name, description, avatar_url, is_private, created_by')
        .eq('is_private', false)
        .limit(10);

      const list = document.getElementById('exploreGroupsList');
      if (error || !groups || groups.length === 0) {
        section.style.display = 'none';
        return;
      }

      // Verificar em quais o user já está
      const groupIds = groups.map(g => g.id);
      const { data: myMemberships } = await supabaseClient
        .from('group_members')
        .select('group_id')
        .eq('user_id', currentUserId)
        .in('group_id', groupIds);
      
      const myGroupIds = (myMemberships || []).map(m => m.group_id);

      list.innerHTML = groups.map(g => {
        const isMember = myGroupIds.includes(g.id);
        const avatar = g.avatar_url 
          ? `<img src="${g.avatar_url}" class="explore-group-avatar" alt="">` 
          : `<div class="explore-group-avatar">${g.name.charAt(0).toUpperCase()}</div>`;
        
        const btn = isMember 
          ? `<button class="btn-join-group joined" onclick="event.stopPropagation(); window.location.href='grupo.html?id=${g.id}'">Abrir</button>`
          : `<button class="btn-join-group" onclick="event.stopPropagation(); joinGroupFeed('${g.id}', this)">Juntar</button>`;

        return `
          <div class="explore-group-card" onclick="window.location.href='grupo.html?id=${g.id}'">
            ${avatar}
            <div class="explore-group-info">
              <h4>${g.name}</h4>
              <p>${g.description || 'Sem descrição'}</p>
            </div>
            ${btn}
          </div>
        `;
      }).join('');

    } catch (e) {
      console.warn('Erro ao carregar explorar grupos:', e);
      section.style.display = 'none';
    }
  }

  // ─── AÇÃO DE JUNTAR-SE ───
  window.joinGroupFeed = async function(groupId, btnElement) {
    if (btnElement.disabled) return;
    const originalText = btnElement.innerText;
    
    btnElement.innerText = '...';
    btnElement.disabled = true;

    try {
      const { error } = await supabaseClient.from('group_members').insert([
        { group_id: groupId, user_id: currentUserId, role: 'member' }
      ]);
      if (error) throw error;
      
      btnElement.innerText = 'Abrir';
      btnElement.classList.add('joined');
      btnElement.onclick = (e) => { 
        e.stopPropagation(); 
        window.location.href = `grupo.html?id=${groupId}`; 
      };
      if (typeof showToast === 'function') showToast('Entraste no grupo!', 'success');
    } catch (e) {
      console.error('Erro ao juntar:', e);
      btnElement.innerText = originalText;
      btnElement.disabled = false;
      if (typeof showToast === 'function') showToast('Erro ao entrar no grupo.', 'error');
    }
  };

  // Iniciar
  document.addEventListener('DOMContentLoaded', () => {
    // Delay para garantir que a home.part1.js já carregou
    setTimeout(initGroupsHome, 300);
  });

})();