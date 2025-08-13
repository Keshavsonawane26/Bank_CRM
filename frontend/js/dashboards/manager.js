import { api } from '../api.js';
import { shell, showModal, makeSidebar } from '../utils.js';

async function managerDashboard(me, app, boot) {
  app.innerHTML = shell(`<div class="grid">
    <div class="panel" id="empPanel" style="display: block;"></div>
    <div class="panel" id="custPanel" style="display: none;"></div>
    <div class="panel" id="tickets" style="display: none;"></div>
    <div class="panel" id="reports" style="display: none;"></div>
    <div class="panel" id="mNotif" style="display: none;"></div>
  </div>`);
  
  document.getElementById('top-actions').innerHTML = `<span class="muted">${me.name} — Manager</span> <button id="logout">Logout</button>`;
  document.getElementById('logout').onclick = async () => { await api('/auth/logout', { method: 'POST' }); await boot(); };
  
  // Tab switching function
  function showTab(tabId) {
    // Hide all panels
    document.getElementById('empPanel').style.display = 'none';
    document.getElementById('custPanel').style.display = 'none';
    document.getElementById('tickets').style.display = 'none';
    document.getElementById('reports').style.display = 'none';
    document.getElementById('mNotif').style.display = 'none';
    
    // Show selected panel
    document.getElementById(tabId).style.display = 'block';
    
    // Update active navigation button
    document.querySelectorAll('#nav button').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
  }
  
  makeSidebar([
    { label: 'Employee Management', onClick: () => showTab('empPanel') },
    { label: 'Customers', onClick: () => showTab('custPanel') },
    { label: 'Support Tickets', onClick: () => showTab('tickets') },
    { label: 'Reports', onClick: () => showTab('reports') },
    { label: 'Notifications', onClick: () => showTab('mNotif') },
  ]);
  
  // Set first tab as active by default
  document.querySelector('#nav button').classList.add('active');

  // Employees (toolbar + selectable list)
  document.getElementById('empPanel').innerHTML = `
    <h3 style="margin:0 0 8px">Employees</h3>
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button id="empAdd">Add</button>
      <button id="empDel" class="ghost">Delete</button>
    </div>
    <div id="e_msg" class="error" style="margin-top:8px"></div>
    <div class="spacer"></div>
    <div id="empList"></div>`;

  let selectedEmployeeId = null;
  let selectedRowEl = null;

  function renderEmployeeRows(emps) {
    const rows = emps.map(e => `<tr data-id="${e.id}" style="cursor:pointer"><td>${e.id}</td><td>${e.name}</td><td>${e.email}</td><td>${e.phone}</td></tr>`).join('');
    document.getElementById('empList').innerHTML = `<table class="table" id="empTable"><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th></tr></thead><tbody>${rows}</tbody></table>`;
    selectedEmployeeId = null;
    selectedRowEl = null;
    const list = document.getElementById('empList');
    list.onclick = (ev) => {
      const tr = ev.target.closest('tbody tr');
      if (!tr) return;
      if (selectedRowEl) selectedRowEl.style.background = '';
      selectedRowEl = tr;
      tr.style.background = 'rgba(96,165,250,.15)';
      selectedEmployeeId = tr.dataset.id;
    };
  }

  async function loadEmployees() {
    const emps = await api('/admin/employees');
    renderEmployeeRows(emps);
  }

  document.getElementById('empAdd').onclick = async () => {
    const msg = document.getElementById('e_msg'); 
    msg.textContent='';
    
    const { modal, close } = showModal('Add Employee', `
      <h3 style="margin:0 0 12px">Add Employee</h3>
      <div class="grid">
        <div class="field"><label>Name</label><input id="m_name" placeholder="Full name"></div>
        <div class="field"><label>Email</label><input id="m_email" type="email" placeholder="email@bank.com"></div>
        <div class="field"><label>Phone</label><input id="m_phone" placeholder="Phone"></div>
        <div class="field"><label>Temp password</label><input id="m_pass" type="password" placeholder="••••••••"></div>
        <div class="row" style="gap:8px;justify-content:flex-end">
          <button id="m_save">Save</button>
          <button id="m_cancel" class="ghost">Cancel</button>
        </div>
        <div id="m_err" class="error"></div>
      </div>
    `);
    
    modal.querySelector('#m_cancel').onclick = close;
    modal.querySelector('#m_save').onclick = async () => {
      const name = modal.querySelector('#m_name').value.trim();
      const email = modal.querySelector('#m_email').value.trim();
      const phone = modal.querySelector('#m_phone').value.trim();
      const password = modal.querySelector('#m_pass').value;
      const em = modal.querySelector('#m_err'); 
      em.textContent = '';
      
      if (!name || !email || !phone || !password) { 
        em.textContent = 'All fields are required.'; 
        return; 
      }
      
      try {
        await api('/admin/employees', { method: 'POST', body: { name, email, phone, password } });
        close();
        await loadEmployees();
      } catch (e) {
        em.textContent = e.message;
      }
    };
  };

  document.getElementById('empDel').onclick = async () => {
    const msg = document.getElementById('e_msg'); 
    msg.textContent='';
    if (!selectedEmployeeId) { 
      msg.textContent = 'Select employee.'; 
      return; 
    }
    const ok = confirm('Delete selected employee?');
    if (!ok) return;
    try {
      await api(`/admin/employees/${selectedEmployeeId}`, { method: 'DELETE' });
      await loadEmployees();
    } catch (e) {
      msg.textContent = e.message;
    }
  };

  // Customers (read-only list for manager)
  async function loadCustomers() {
    try {
      const cs = await api('/staff/customers');
      const rows = cs.map(c => `<tr><td>${c.id}</td><td>${c.name}</td><td>${c.email}</td><td>${c.phone}</td><td>${c.status}</td></tr>`).join('');
      document.getElementById('custPanel').innerHTML = `
        <h3 style="margin:0 0 8px">Customers</h3>
        <div id="cErr" class="error"></div>
        <table class="table"><thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>`;
    } catch (e) {
      document.getElementById('custPanel').innerHTML = `<div class="error">Failed to load customers: ${e.message}</div>`;
    }
  }

  // Tickets
  let selectedTicketId = null; 
  let selectedTicketRow = null;
  
  async function loadTickets() {
    try {
      const ts = await api('/admin/tickets');
      const emps = await api('/admin/employees');
      const statusOpts = s => ['OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED']
        .map(x => `<option ${x===s?'selected':''}>${x}</option>`).join('');
      const rows = ts.map(t => {
        const assOpts = ['<option value="">Unassigned</option>']
          .concat(emps.map(e => `<option value="${e.id}" ${t.assigned_id===e.id?'selected':''}>${e.name} (#${e.id})</option>`))
          .join('');
        return `<tr data-id="${t.id}" style="cursor:pointer">
          <td>${t.id}</td>
          <td>${t.customer_name}</td>
          <td>${t.subject}</td>
          <td>${t.priority}</td>
          <td><span class="badge">${t.status}</span></td>
          <td>${t.assigned_name || '—'}</td>
          <td>${new Date(t.created_at).toLocaleString()}</td>
          <td style="display:none">
            <select class="ass">${assOpts}</select>
            <select class="ns">${statusOpts(t.status)}</select>
          </td>
        </tr>`;
      }).join('');
      
      document.getElementById('tickets').innerHTML = `
        <h3 style="margin:0 0 8px">Tickets</h3>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button id="tkAssign">Assign</button>
          <button id="tkUpdate" class="ghost">Update Status</button>
        </div>
        <div id="tErr" class="error"></div>
        <div class="spacer"></div>
        <table class="table" id="tkTable"><thead><tr><th>ID</th><th>Customer</th><th>Subject</th><th>Priority</th><th>Status</th><th>Assigned To</th><th>Created At</th></tr></thead><tbody>${rows}</tbody></table>`;
      
      const showErr = msg => { const d = document.getElementById('tErr'); if (d) d.textContent = msg; };
      
      // row selection
      const tbody = document.querySelector('#tkTable tbody');
      selectedTicketId = null; 
      selectedTicketRow = null;
      tbody.onclick = (ev) => {
        const tr = ev.target.closest('tr');
        if (!tr) return;
        if (selectedTicketRow) selectedTicketRow.style.background = '';
        selectedTicketRow = tr;
        tr.style.background = 'rgba(96,165,250,.15)';
        selectedTicketId = tr.dataset.id;
      };
      
      // toolbar actions
      document.getElementById('tkAssign').onclick = async () => {
        showErr('');
        if (!selectedTicketId || !selectedTicketRow) { 
          showErr('Select ticket.'); 
          return; 
        }
        
        const { modal, close } = showModal('Assign Ticket', `
          <h3 style="margin:0 0 12px">Assign Ticket #${selectedTicketId}</h3>
          <div class="grid">
            <div class="field">
              <label>Employee</label>
              <select id="assignEmployee">
                <option value="">Unassigned</option>
                ${emps.map(e => `<option value="${e.id}">${e.name} (#${e.id})</option>`).join('')}
              </select>
            </div>
            <div class="row" style="gap:8px;justify-content:flex-end">
              <button id="assignSave">Assign</button>
              <button id="assignCancel" class="ghost">Cancel</button>
            </div>
            <div id="assignErr" class="error"></div>
          </div>
        `);
        
        modal.querySelector('#assignCancel').onclick = close;
        modal.querySelector('#assignSave').onclick = async () => {
          const employeeId = modal.querySelector('#assignEmployee').value || null;
          try { 
            await api(`/admin/tickets/${selectedTicketId}/assign`, { 
              method: 'PATCH', 
              body: { employeeId: employeeId ? Number(employeeId) : null } 
            }); 
            close(); 
            await loadTickets(); 
          } catch (err) { 
            modal.querySelector('#assignErr').textContent = `Assign failed: ${err.message}`; 
          }
        };
      };
      
      document.getElementById('tkUpdate').onclick = async () => {
        showErr('');
        if (!selectedTicketId || !selectedTicketRow) { 
          showErr('Select ticket.'); 
          return; 
        }
        
        const { modal, close } = showModal('Update Status', `
          <h3 style="margin:0 0 12px">Update Status #${selectedTicketId}</h3>
          <div class="grid">
            <div class="field">
              <label>Status</label>
              <select id="newStatus">
                <option value="OPEN">OPEN</option>
                <option value="ASSIGNED">ASSIGNED</option>
                <option value="IN_PROGRESS">IN_PROGRESS</option>
                <option value="RESOLVED">RESOLVED</option>
                <option value="CLOSED">CLOSED</option>
              </select>
            </div>
            <div class="row" style="gap:8px;justify-content:flex-end">
              <button id="statusSave">Update</button>
              <button id="statusCancel" class="ghost">Cancel</button>
            </div>
            <div id="statusErr" class="error"></div>
          </div>
        `);
        
        modal.querySelector('#statusCancel').onclick = close;
        modal.querySelector('#statusSave').onclick = async () => {
          const status = modal.querySelector('#newStatus').value;
          try { 
            await api(`/admin/tickets/${selectedTicketId}/status`, { 
              method: 'PATCH', 
              body: { status } 
            }); 
            close(); 
            await loadTickets(); 
          } catch (err) { 
            modal.querySelector('#statusErr').textContent = `Update status failed: ${err.message}`; 
          }
        };
      };
    } catch (e) {
      document.getElementById('tickets').innerHTML = `<div class="error">Failed to load tickets: ${e.message}</div>`;
    }
  }

  // Reports
  let acctTypeChart, ticketStatusChart;
  async function loadReports() {
    const c = await api('/reports/customers/stats');
    const t = await api('/reports/tickets/stats');
    document.getElementById('reports').innerHTML = `<h3 style="margin:0 0 8px">Reports</h3>
      <div class="grid cols-3">
        <div class="panel"><div class="muted">Customers</div><div style="font-size:24px;font-weight:700">${c.customers.total}</div></div>
        <div class="panel"><div class="muted">Active</div><div style="font-size:24px;font-weight:700;color:var(--success)">${c.customers.active}</div></div>
        <div class="panel"><div class="muted">Inactive</div><div style="font-size:24px;font-weight:700;color:var(--danger)">${c.customers.inactive}</div></div>
      </div>
      <div class="spacer"></div>
      <div class="grid cols-2">
        <div class="panel">
          <h4 style="margin: 0 0 12px; text-align: center;">Account Types</h4>
          <div style="height: 300px; display: flex; align-items: center; justify-content: center;">
            <canvas id="acctTypeChart" height="250"></canvas>
          </div>
        </div>
        <div class="panel">
          <h4 style="margin: 0 0 12px; text-align: center;">Tickets</h4>
          <div style="height: 300px; display: flex; align-items: center; justify-content: center;">
            <canvas id="ticketStatusChart" height="250"></canvas>
          </div>
        </div>
      </div>`;
    
    try {
      const atCtx = document.getElementById('acctTypeChart').getContext('2d');
      if (acctTypeChart) acctTypeChart.destroy();
      acctTypeChart = new Chart(atCtx, {
        type: 'pie',
        data: { 
          labels: c.accountsByType.map(x => x.type), 
          datasets: [{ 
            data: c.accountsByType.map(x => x.count), 
            backgroundColor: ['#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6'] 
          }] 
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { 
              position: 'bottom',
              labels: { color: 'white' }
            },
            tooltip: {
              callbacks: {
                label: function(context) {
                  return context.label + ': ' + context.parsed;
                }
              }
            },
            datalabels: {
              color: 'white',
              font: {
                weight: 'bold',
                size: 14
              },
              formatter: function(value, context) {
                return value;
              }
            }
          }
        }
      });
    } catch (e) { 
      console.warn('Account type chart failed', e); 
    }
    
    try {
      const tsCtx = document.getElementById('ticketStatusChart').getContext('2d');
      if (ticketStatusChart) ticketStatusChart.destroy();
      ticketStatusChart = new Chart(tsCtx, {
        type: 'bar',
        data: { 
          labels: t.byStatus.map(x => x.status), 
          datasets: [{ 
            label: 'Tickets', 
            data: t.byStatus.map(x => x.count), 
            backgroundColor: '#60a5fa' 
          }] 
        },
        options: { 
          responsive: true,
          maintainAspectRatio: false,
          scales: { 
            y: { 
              beginAtZero: true, 
              ticks: { precision: 0 },
              grid: { color: 'rgba(255,255,255,0.1)' }
            },
            x: {
              grid: { color: 'rgba(255,255,255,0.1)' }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function(context) {
                  return 'Tickets: ' + context.parsed.y;
                }
              }
            },
            datalabels: {
              color: 'white',
              font: {
                weight: 'bold',
                size: 14
              },
              anchor: 'end',
              align: 'top',
              offset: 4,
              formatter: function(value, context) {
                return value;
              }
            }
          }
        }
      });
    } catch (e) { 
      console.warn('Ticket status chart failed', e); 
    }
  }

  // Notifications for manager
  async function loadMNotifications() {
    try {
      const ns = await api('/notifications');
      const items = ns.map(n => `<div class="row" data-id="${n.id}">${n.is_read?'' : '<span class="badge" style="background:rgba(59,130,246,.2)">New</span>'} <div style="flex: 1;">${n.message}</div><div class="muted" style="font-size: 12px; margin-left: auto;">${new Date(n.created_at).toLocaleString()}</div> ${n.is_read?'' : '<button class="ghost mr">Mark read</button>'}</div>`).join('');
      document.getElementById('mNotif').innerHTML = `<h3 style="margin:0 0 8px">Notifications</h3>${items || '<div class="muted">None</div>'}`;
      document.querySelectorAll('#mNotif .mr').forEach(btn => btn.onclick = async (e) => {
        const id = e.target.closest('[data-id]').dataset.id; 
        await api(`/notifications/${id}/read`, { method: 'PATCH' }); 
        await loadMNotifications();
      });
    } catch (e) {
      document.getElementById('mNotif').innerHTML = `<div class="error">Failed to load notifications: ${e.message}</div>`;
    }
  }

  await loadEmployees();
  await loadCustomers();
  await loadTickets();
  await loadReports();
  await loadMNotifications();
}

export { managerDashboard };
