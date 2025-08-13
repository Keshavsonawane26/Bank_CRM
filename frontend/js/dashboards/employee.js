import { api } from '../api.js';
import { shell, showModal, makeSidebar } from '../utils.js';

async function employeeDashboard(me, app, boot) {
  app.innerHTML = shell(`<div class="grid">
    <div class="panel" id="eTickets" style="display: block;"></div>
    <div class="panel" id="eCustomers" style="display: none;"></div>
    <div class="panel" id="eNotif" style="display: none;"></div>
  </div>`);
  
  document.getElementById('top-actions').innerHTML = `<span class="muted">${me.name} — Employee</span> <button id="logout">Logout</button>`;
  document.getElementById('logout').onclick = async () => { await api('/auth/logout', { method: 'POST' }); await boot(); };
  
  // Tab switching function
  function showTab(tabId) {
    // Hide all panels
    document.getElementById('eTickets').style.display = 'none';
    document.getElementById('eCustomers').style.display = 'none';
    document.getElementById('eNotif').style.display = 'none';
    
    // Show selected panel
    document.getElementById(tabId).style.display = 'block';
    
    // Update active navigation button
    document.querySelectorAll('#nav button').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
  }
  
           makeSidebar([
           { label: 'Tickets', onClick: () => showTab('eTickets') }, 
           { label: 'Customers', onClick: () => showTab('eCustomers') },
           { label: 'Notifications', onClick: () => showTab('eNotif') }
         ]);
  
  // Set first tab as active by default
  document.querySelector('#nav button').classList.add('active');

  async function loadETickets() {
    const ts = await api('/staff/tickets');
    const rows = ts.map(t => `<tr data-id="${t.id}" style="cursor:pointer"><td>${t.id}</td><td>${t.customer_name}</td><td>${t.subject}</td><td><span class="badge">${t.status}</span></td><td>${new Date(t.created_at).toLocaleString()}</td></tr>`).join('');
    document.getElementById('eTickets').innerHTML = `
      <h3 style="margin:0 0 8px">Assigned tickets</h3>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button id="updateTicketStatus">Update Ticket Status</button>
      </div>
      <div id="eTicketErr" class="error" style="margin-top:8px"></div>
      <div class="spacer"></div>
      <table class="table" id="eTicketTable"><thead><tr><th>ID</th><th>Customer</th><th>Subject</th><th>Status</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table>`;
    
    // Add row selection functionality
    let selectedTicketId = null;
    let selectedTicketRow = null;
    
    const tbody = document.querySelector('#eTicketTable tbody');
    tbody.onclick = (ev) => {
      const tr = ev.target.closest('tr');
      if (!tr) return;
      if (selectedTicketRow) selectedTicketRow.style.background = '';
      selectedTicketRow = tr;
      tr.style.background = 'rgba(96,165,250,.15)';
      selectedTicketId = tr.dataset.id;
    };
    
    // Add update status button functionality
    document.getElementById('updateTicketStatus').onclick = async () => {
      const err = document.getElementById('eTicketErr');
      err.textContent = '';
      
      if (!selectedTicketId || !selectedTicketRow) {
        err.textContent = 'Please select a ticket first.';
        return;
      }
      
      // Create modal for status update
      const { modal, close } = showModal('Update Ticket Status', `
        <h3 style="margin:0 0 12px">Update Ticket Status #${selectedTicketId}</h3>
        <div class="grid">
          <div class="field">
            <label>New Status</label>
            <select id="newStatus">
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
          </div>
          <div class="row" style="gap:8px;justify-content:flex-end">
            <button id="statusCancel" class="ghost">Cancel</button>
            <button id="statusUpdate">Update Status</button>
          </div>
          <div id="statusErr" class="error"></div>
        </div>
      `);
      
      modal.querySelector('#statusCancel').onclick = close;
      modal.querySelector('#statusUpdate').onclick = async () => {
        const newStatus = modal.querySelector('#newStatus').value;
        const statusErr = modal.querySelector('#statusErr');
        statusErr.textContent = '';
        
        try {
          await api(`/staff/tickets/${selectedTicketId}/status`, { 
            method: 'PATCH', 
            body: { status: newStatus } 
          });
          close();
          await loadETickets();
          err.textContent = 'Status updated successfully!';
          setTimeout(() => err.textContent = '', 3000);
        } catch (e) {
          statusErr.textContent = e.message;
        }
      };
    };
  }
  
  async function loadECustomers() {
    const cs = await api('/staff/customers');
    const rows = cs.map(c => `<tr><td>${c.id}</td><td>${c.name}</td><td>${c.email}</td><td>${c.phone}</td><td>${c.status}</td></tr>`).join('');
    document.getElementById('eCustomers').innerHTML = `<h3 style="margin:0 0 8px">Customers</h3><table class="table"><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  
  async function loadENotifications() {
    const ns = await api('/notifications');
    document.getElementById('eNotif').innerHTML = `<h3 style="margin:0 0 8px">Notifications</h3>${ns.map(n=>`<div class="row" data-id="${n.id}">${n.is_read?'' : '<span class="badge" style="background:rgba(59,130,246,.2)">New</span>'} <div style="flex: 1;">${n.message}</div><div class="muted" style="font-size: 12px; margin-left: auto;">${new Date(n.created_at).toLocaleString()}</div> ${n.is_read?'' : '<button class="ghost mr">Mark read</button>'}</div>`).join('')}`;
    document.querySelectorAll('.mr').forEach(btn => btn.onclick = async (e) => {
      const id = e.target.closest('[data-id]').dataset.id; 
      await api(`/notifications/${id}/read`, { method: 'PATCH' }); 
      await loadENotifications();
    });
  }
  
  await loadETickets();
  await loadECustomers();
  await loadENotifications();
}

export { employeeDashboard };
