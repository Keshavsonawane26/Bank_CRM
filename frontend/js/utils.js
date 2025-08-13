function shell(content) {
  return `
    <div class="shell">
      <div class="topbar">
        <div class="brand">Bank CRM</div>
        <div id="top-actions"></div>
      </div>
      <div class="content">
        <aside class="sidebar">
          <h4>Navigation</h4>
          <div class="nav" id="nav"></div>
        </aside>
        <main style="padding:16px;">
          ${content}
        </main>
      </div>
    </div>`;
}

function showModal(title, content) {
  const overlay = document.createElement('div');
  overlay.style.position = 'fixed';
  overlay.style.inset = '0';
  overlay.style.background = 'rgba(0,0,0,.4)';
  overlay.style.display = 'flex';
  overlay.style.alignItems = 'center';
  overlay.style.justifyContent = 'center';
  overlay.style.zIndex = '1000';
  
  const modal = document.createElement('div');
  modal.className = 'panel card';
  modal.style.maxWidth = '420px';
  modal.style.width = '90%';
  modal.innerHTML = content;
  
  overlay.appendChild(modal);
  document.body.appendChild(overlay);
  
  function close() { document.body.removeChild(overlay); }
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  
  return { modal, close };
}

function makeSidebar(items) {
  const nav = document.getElementById('nav');
  nav.innerHTML = '';
  items.forEach(item => {
    const btn = document.createElement('button');
    btn.textContent = item.label; 
    btn.onclick = item.onClick;
    nav.appendChild(btn);
  });
}

export { shell, showModal, makeSidebar };
