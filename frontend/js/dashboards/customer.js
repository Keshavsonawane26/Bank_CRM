import { api } from '../api.js';
import { shell, showModal, makeSidebar } from '../utils.js';

async function customerDashboard(me, app, boot) {
  app.innerHTML = shell(`
    <div class="grid">
      <div class="panel" id="accPanel" style="display: block;">
        <h3 style="margin:0 0 8px">Account Summary</h3>
        <div id="accDetails"></div>
      </div>
      <div class="panel" id="actionsPanel" style="display: block;">
        <h3 style="margin:0 0 8px">Actions</h3>
        <div class="grid cols-3">
          <button id="doDeposit">Deposit</button>
          <button id="doWithdraw">Withdraw</button>
          <button id="doTransfer">Transfer</button>
        </div>
        <div class="spacer"></div>
        <div class="error" id="custMsg"></div>
      </div>
      <div class="panel" id="txPanel" style="display: none;">
        <h3 style="margin:0 0 8px">Transaction History</h3>
        <div id="txDetails"></div>
      </div>
      <div class="panel" id="chartPanel" style="display: none;">
        <h3 style="margin:0 0 8px">Credit vs Debit (All Time)</h3>
        <div id="chartDetails"></div>
      </div>
      <div class="panel" id="ticketPanel" style="display: none;">
        <h3 style="margin:0 0 8px">Support Tickets</h3>
        <div id="ticketDetails"></div>
      </div>
      <div class="panel" id="notifPanel" style="display: none;">
        <h3 style="margin:0 0 8px">Notifications</h3>
        <div id="notifDetails"></div>
      </div>
    </div>`);

  document.getElementById('top-actions').innerHTML = `<span class="muted">${me.name} — Customer</span> <button id="logout">Logout</button>`;
  document.getElementById('logout').onclick = async () => { await api('/auth/logout', { method: 'POST' }); await boot(); };
  
  // Tab switching function
  function showTab(tabId) {
    // Hide all panels
    document.getElementById('accPanel').style.display = 'none';
    document.getElementById('actionsPanel').style.display = 'none';
    document.getElementById('txPanel').style.display = 'none';
    document.getElementById('chartPanel').style.display = 'none';
    document.getElementById('ticketPanel').style.display = 'none';
    document.getElementById('notifPanel').style.display = 'none';
    
    // Show selected panel
    if (tabId === 'accPanel') {
      // For Account Overview, show both account summary and actions
      document.getElementById('accPanel').style.display = 'block';
      document.getElementById('actionsPanel').style.display = 'block';
      document.getElementById('chartPanel').style.display = 'block';
    } else {
      document.getElementById(tabId).style.display = 'block';
    }
    
    // Update active navigation button
    document.querySelectorAll('#nav button').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
  }
  
  makeSidebar([
    { label: 'Account Overview', onClick: () => showTab('accPanel') },
    { label: 'Transaction History', onClick: () => showTab('txPanel') },
    { label: 'Support Tickets', onClick: () => showTab('ticketPanel') },
    { label: 'Notifications', onClick: () => showTab('notifPanel') },
  ]);
  
  // Set first tab as active by default
  document.querySelector('#nav button').classList.add('active');

  let currentAccountId = null;
  
  async function loadAccounts() {
    const accs = await api('/accounts');
    if (!accs.length) { 
      document.getElementById('accDetails').innerHTML = '<div class="muted">No accounts</div>'; 
      return; 
    }
    const a = accs[0];
    currentAccountId = a.id;
    document.getElementById('accDetails').innerHTML = `
      <div class="grid" style="gap: 12px;">
        <div class="row">
          <span class="muted">Acc#:</span>
          <span style="font-weight: 600;">${a.account_number}</span>
        </div>
        <div class="row">
          <span class="muted">Type:</span>
          <span class="badge">${a.type}</span>
        </div>
        <div class="row">
          <span class="muted">Bal:</span>
          <span style="font-size: 18px; font-weight: 700; color: var(--success);">$${Number(a.balance).toFixed(2)}</span>
        </div>
      </div>`;
  }
  
  async function loadTx() {
    if (!currentAccountId) return;
    const tx = await api(`/transactions?accountId=${currentAccountId}&limit=10`);
    if (!tx.length) {
      document.getElementById('txDetails').innerHTML = '<div class="muted">No transactions yet</div>';
      return;
    }
    const rows = tx.map(t => `<tr><td class="badge">${t.type}</td><td>$${Number(t.amount).toFixed(2)}</td><td>${t.description || ''}</td><td>${new Date(t.created_at).toLocaleString()}</td></tr>`).join('');
    document.getElementById('txDetails').innerHTML = `
      <table class="table">
        <thead>
          <tr>
            <th>Type</th>
            <th>Amount</th>
            <th>Description</th>
            <th>Date</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div style="text-align: center; margin-top: 16px;">
        <button id="refreshTx" class="ghost">Refresh History</button>
      </div>`;
    
    // Add refresh functionality
    document.getElementById('refreshTx').onclick = async () => {
      await loadTx();
    };
  }
  
  async function loadChart() {
    if (!currentAccountId) return;
    
    try {
      // Get transaction data for the chart
      const tx = await api(`/transactions?accountId=${currentAccountId}&limit=100`);
      
      if (!tx.length) {
        document.getElementById('chartDetails').innerHTML = '<div class="muted">No transaction data available</div>';
        return;
      }
      
      // Calculate credit vs debit totals
      let totalCredit = 0;
      let totalDebit = 0;
      
      tx.forEach(t => {
        if (t.type === 'CREDIT') {
          totalCredit += Number(t.amount);
        } else if (t.type === 'DEBIT') {
          totalDebit += Number(t.amount);
        }
      });
      
      // Create a simple pie chart using CSS and HTML
      const total = totalCredit + totalDebit;
      const creditPercentage = total > 0 ? (totalCredit / total) * 100 : 0;
      const debitPercentage = total > 0 ? (totalDebit / total) * 100 : 0;
      
      document.getElementById('chartDetails').innerHTML = `
        <div style="display: flex; align-items: center; justify-content: center; gap: 24px; margin: 20px 0;">
          <div style="position: relative; width: 200px; height: 200px;">
            <div style="
              width: 200px; 
              height: 200px; 
              border-radius: 50%; 
              background: conic-gradient(
                #ef4444 0deg ${creditPercentage * 3.6}deg,
                #3b82f6 ${creditPercentage * 3.6}deg 360deg
              );
              display: flex;
              align-items: center;
              justify-content: center;
            ">
              <div style="
                width: 120px; 
                height: 120px; 
                border-radius: 50%; 
                background: var(--panel);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: 18px;
                font-weight: 700;
              ">
                $${total.toFixed(2)}
              </div>
            </div>
          </div>
          <div style="display: flex; flex-direction: column; gap: 12px;">
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 16px; height: 16px; border-radius: 50%; background: #ef4444;"></div>
              <span>Total Credit: $${totalCredit.toFixed(2)}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <div style="width: 16px; height: 16px; border-radius: 50%; background: #3b82f6;"></div>
              <span>Total Debit: $${totalDebit.toFixed(2)}</span>
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      document.getElementById('chartDetails').innerHTML = '<div class="muted">Failed to load chart data</div>';
    }
  }

  async function loadNotifications() {
    const ns = await api('/notifications');
    if (!ns.length) {
      document.getElementById('notifDetails').innerHTML = '<div class="muted">None</div>';
      return;
    }
    const items = ns.map(n => `<div class="row" data-id="${n.id}" style="margin-bottom: 12px; padding: 8px; border: 1px solid rgba(255,255,255,0.06); border-radius: 6px;">${n.is_read?'' : '<span class="badge" style="background:rgba(59,130,246,.2)">New</span>'} <div style="flex: 1;">${n.message}</div><div class="muted" style="font-size: 12px; margin-left: auto;">${new Date(n.created_at).toLocaleString()}</div> ${n.is_read?'' : '<button class="ghost mr" style="margin-left: 8px;">Mark read</button>'}</div>`).join('');
    document.getElementById('notifDetails').innerHTML = items;
    document.querySelectorAll('.mr').forEach(btn => btn.onclick = async (e) => {
      const id = e.target.closest('[data-id]').dataset.id;
      await api(`/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
    });
  }

  // Support Tickets section with Create New Ticket button and tickets table
  document.getElementById('ticketDetails').innerHTML = `
    <div style="margin-bottom: 16px;">
      <button id="createNewTicket">Create New Ticket</button>
    </div>
    <div id="ticketsList">
      <h4 style="margin: 0 0 12px;">My Tickets</h4>
      <div id="ticketsTableContent"></div>
    </div>`;

  // Create ticket modal functionality
  document.getElementById('createNewTicket').onclick = async () => {
    const { modal, close } = showModal('Create New Ticket', `
      <h3 style="margin:0 0 12px">Create Support Ticket</h3>
      <div class="grid">
        <div class="field">
          <label>Subject</label>
          <input id="t_subject" placeholder="Enter ticket subject">
        </div>
        <div class="field">
          <label>Priority</label>
          <select id="t_priority">
            <option value="LOW">LOW</option>
            <option value="MEDIUM" selected>MEDIUM</option>
            <option value="HIGH">HIGH</option>
          </select>
        </div>
        <div class="field">
          <label>Description</label>
          <textarea id="t_desc" rows="4" placeholder="Describe your issue in detail"></textarea>
        </div>
        <div class="row" style="gap:8px;justify-content:flex-end">
          <button id="ticketCancel" class="ghost">Cancel</button>
          <button id="ticketCreate">Create Ticket</button>
        </div>
        <div id="ticketErr" class="error"></div>
      </div>
    `);
    
    modal.querySelector('#ticketCancel').onclick = close;
    modal.querySelector('#ticketCreate').onclick = async () => {
      const subject = modal.querySelector('#t_subject').value.trim();
      const description = modal.querySelector('#t_desc').value.trim();
      const priority = modal.querySelector('#t_priority').value;
      const err = modal.querySelector('#ticketErr');
      err.textContent = '';
      
      if (!subject || !description) {
        err.textContent = 'Subject and description are required';
        return;
      }
      
      try { 
        await api('/tickets', { method: 'POST', body: { subject, description, priority } }); 
        close();
        
        // Refresh tickets list
        await loadTickets();
        await loadNotifications();
        
        // Show success message
        document.getElementById('custMsg').textContent = 'Ticket created successfully!';
        setTimeout(() => document.getElementById('custMsg').textContent = '', 3000);
      } catch(e){ 
        err.textContent = e.message; 
      }
    };
  };

  // Load customer's tickets
  async function loadTickets() {
    try {
      const tickets = await api('/tickets');
      if (!tickets.length) {
        document.getElementById('ticketsTableContent').innerHTML = '<div class="muted">No tickets found</div>';
        return;
      }
      
      const rows = tickets.map(t => `
        <tr>
          <td>${t.id}</td>
          <td>${t.subject}</td>
          <td><span class="badge" style="background: ${t.priority === 'HIGH' ? 'var(--danger)' : t.priority === 'MEDIUM' ? 'var(--warning)' : 'var(--success)'}">${t.priority}</span></td>
          <td><span class="badge">${t.status}</span></td>
          <td>${new Date(t.created_at).toLocaleString()}</td>
        </tr>
      `).join('');
      
      document.getElementById('ticketsTableContent').innerHTML = `
        <table class="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Subject</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Created At</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
    } catch (e) {
      document.getElementById('ticketsTableContent').innerHTML = `<div class="error">Failed to load tickets: ${e.message}</div>`;
    }
  }

  document.getElementById('doDeposit').onclick = async () => {
    const { modal, close } = showModal('Deposit', `
      <h3 style="margin:0 0 12px">Deposit Funds</h3>
      <div class="grid">
        <div class="field">
          <label>Amount</label>
          <input id="depositAmount" type="number" min="0.01" step="0.01" placeholder="Enter amount">
        </div>
        <div class="field">
          <label>Description (Optional)</label>
          <input id="depositDesc" placeholder="e.g., Cash deposit">
        </div>
        <div class="row" style="gap:8px;justify-content:flex-end">
          <button id="depositCancel" class="ghost">Cancel</button>
          <button id="depositConfirm">Deposit</button>
        </div>
        <div id="depositErr" class="error"></div>
      </div>
    `);
    
    modal.querySelector('#depositCancel').onclick = close;
    modal.querySelector('#depositConfirm').onclick = async () => {
      const amount = Number(modal.querySelector('#depositAmount').value);
      const description = modal.querySelector('#depositDesc').value.trim();
      const err = modal.querySelector('#depositErr');
      err.textContent = '';
      
      if (!amount || amount <= 0) {
        err.textContent = 'Please enter a valid amount';
        return;
      }
      
      try {
        await api('/transactions/deposit', { 
          method: 'POST', 
          body: { 
            accountId: currentAccountId, 
            amount,
            description: description || 'Deposit'
          } 
        });
        close();
        await loadAccounts();
        await loadTx();
        document.getElementById('custMsg').textContent = 'Deposit successful!';
        setTimeout(() => document.getElementById('custMsg').textContent = '', 3000);
      } catch(e) {
        err.textContent = e.message;
      }
    };
  };

  document.getElementById('doWithdraw').onclick = async () => {
    const { modal, close } = showModal('Withdraw', `
      <h3 style="margin:0 0 12px">Withdraw Funds</h3>
      <div class="grid">
        <div class="field">
          <label>Amount</label>
          <input id="withdrawAmount" type="number" min="0.01" step="0.01" placeholder="Enter amount">
        </div>
        <div class="field">
          <label>Description (Optional)</label>
          <input id="withdrawDesc" placeholder="e.g., ATM withdrawal">
        </div>
        <div class="row" style="gap:8px;justify-content:flex-end">
          <button id="withdrawCancel" class="ghost">Cancel</button>
          <button id="withdrawConfirm">Withdraw</button>
        </div>
        <div id="withdrawErr" class="error"></div>
      </div>
    `);
    
    modal.querySelector('#withdrawCancel').onclick = close;
    modal.querySelector('#withdrawConfirm').onclick = async () => {
      const amount = Number(modal.querySelector('#withdrawAmount').value);
      const description = modal.querySelector('#withdrawDesc').value.trim();
      const err = modal.querySelector('#withdrawErr');
      err.textContent = '';
      
      if (!amount || amount <= 0) {
        err.textContent = 'Please enter a valid amount';
        return;
      }
      
      try {
        await api('/transactions/withdraw', { 
          method: 'POST', 
          body: { 
            accountId: currentAccountId, 
            amount,
            description: description || 'Withdrawal'
          } 
        });
        close();
        await loadAccounts();
        await loadTx();
        document.getElementById('custMsg').textContent = 'Withdrawal successful!';
        setTimeout(() => document.getElementById('custMsg').textContent = '', 3000);
      } catch(e) {
        err.textContent = e.message;
      }
    };
  };

  document.getElementById('doTransfer').onclick = async () => {
    const { modal, close } = showModal('Transfer', `
      <h3 style="margin:0 0 12px">Transfer Funds</h3>
      <div class="grid">
        <div class="field">
          <label>Recipient Account Number</label>
          <input id="transferTo" placeholder="Enter account number">
        </div>
        <div class="field">
          <label>Amount</label>
          <input id="transferAmount" type="number" min="0.01" step="0.01" placeholder="Enter amount">
        </div>
        <div class="field">
          <label>Description (Optional)</label>
          <input id="transferDesc" placeholder="e.g., Transfer to savings">
        </div>
        <div class="row" style="gap:8px;justify-content:flex-end">
          <button id="transferCancel" class="ghost">Cancel</button>
          <button id="transferConfirm">Transfer</button>
        </div>
        <div id="transferErr" class="error"></div>
      </div>
    `);
    
    modal.querySelector('#transferCancel').onclick = close;
    modal.querySelector('#transferConfirm').onclick = async () => {
      const toAccount = modal.querySelector('#transferTo').value.trim();
      const amount = Number(modal.querySelector('#transferAmount').value);
      const description = modal.querySelector('#transferDesc').value.trim();
      const err = modal.querySelector('#transferErr');
      err.textContent = '';
      
      if (!toAccount) {
        err.textContent = 'Please enter recipient account number';
        return;
      }
      
      if (!amount || amount <= 0) {
        err.textContent = 'Please enter a valid amount';
        return;
      }
      
      try {
        await api('/transactions/transfer', { 
          method: 'POST', 
          body: { 
            fromAccountId: currentAccountId, 
            toAccountNumber: toAccount, 
            amount,
            description: description || 'Transfer'
          } 
        });
        close();
        await loadAccounts();
        await loadTx();
        document.getElementById('custMsg').textContent = 'Transfer successful!';
        setTimeout(() => document.getElementById('custMsg').textContent = '', 3000);
      } catch(e) {
        err.textContent = e.message;
      }
    };
  };

  await loadAccounts();
  await loadTx();
  await loadChart();
  await loadTickets();
  await loadNotifications();
}

export { customerDashboard };
