let selectedFile = null;
    let editProductId = null;
    let currentImageUrl = null;

    async function init() {
      const urlParams = new URLSearchParams(window.location.search);
      editProductId = urlParams.get('id');

      if (editProductId) {
        document.getElementById('pageTitle').innerText = "Editar Produto";
        document.getElementById('btnPublish').innerHTML = '<i class="fa-solid fa-check"></i> Guardar Alterações';
        
        const { data: product, error } = await supabaseClient.from('products').select('*').eq('id', editProductId).single();
        if (product) {
          document.getElementById('pName').value = product.name;
          document.getElementById('pCategory').value = product.category;
          document.getElementById('pDescription').value = product.description;
          document.getElementById('pPrice').value = product.price;
          document.getElementById('pStock').value = product.stock || 1; // NOVO
          
          if (product.image_url) {
            currentImageUrl = product.image_url;
            const preview = document.getElementById('previewImg');
            preview.src = product.image_url;
            preview.style.display = 'block';
            document.getElementById('uploadText').style.display = 'none';
          }
        }
      }
    }

    function previewImage(event) {
      const input = event.target;
      if (input.files && input.files[0]) {
        selectedFile = input.files[0];
        const reader = new FileReader();
        reader.onload = function(e) {
          const preview = document.getElementById('previewImg');
          preview.src = e.target.result; preview.style.display = 'block';
          document.getElementById('uploadText').style.display = 'none';
        }
        reader.readAsDataURL(selectedFile);
      }
    }

    async function saveProduct() {
      const btn = document.getElementById('btnPublish'); const msg = document.getElementById('message');
      const name = document.getElementById('pName').value; const category = document.getElementById('pCategory').value;
      const description = document.getElementById('pDescription').value; const price = parseFloat(document.getElementById('pPrice').value);
      const stock = parseInt(document.getElementById('pStock').value) || 1; // NOVO
      
      if (!name || !price) { msg.style.color = 'var(--danger)'; msg.innerText = 'Preencha o nome e o preço.'; return; }
      if (!selectedFile && !currentImageUrl) { msg.style.color = 'var(--danger)'; msg.innerText = 'Selecione uma imagem.'; return; }
      
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> A processar...'; btn.disabled = true;
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session) { window.location.href = 'index.html'; return; }
      const userId = session.user.id;

      let finalImageUrl = currentImageUrl;

      if (selectedFile) {
        const fileExt = selectedFile.name.split('.').pop(); const fileName = `${Date.now()}.${fileExt}`; const filePath = `produtos/${fileName}`;
        const { error: uploadError } = await supabaseClient.storage.from('fly_bucket').upload(filePath, selectedFile);
        if (uploadError) { msg.style.color = 'var(--danger)'; msg.innerText = 'Erro upload: ' + uploadError.message; btn.innerHTML = 'Publicar'; btn.disabled = false; return; }
        const { data: publicUrlData } = supabaseClient.storage.from('fly_bucket').getPublicUrl(filePath);
        finalImageUrl = publicUrlData.publicUrl;
      }

      if (editProductId) {
        const { error: dbError } = await supabaseClient.from('products').update({ name, description, price, category, stock, image_url: finalImageUrl }).eq('id', editProductId);
        if (dbError) { msg.style.color = 'var(--danger)'; msg.innerText = 'Erro ao salvar: ' + dbError.message; btn.innerHTML = 'Guardar'; btn.disabled = false; return; }
        msg.style.color = 'var(--success)'; msg.innerText = 'Produto atualizado com sucesso!';
      } else {
        const { error: dbError } = await supabaseClient.from('products').insert([{ seller_id: userId, name, description, price, category, stock, image_url: finalImageUrl }]);
        if (dbError) { msg.style.color = 'var(--danger)'; msg.innerText = 'Erro ao salvar: ' + dbError.message; btn.innerHTML = 'Publicar'; btn.disabled = false; return; }
        msg.style.color = 'var(--success)'; msg.innerText = 'Produto publicado com sucesso!';
      }

      setTimeout(() => { window.location.href = 'mercado.html'; }, 1500);
    }

    init();
