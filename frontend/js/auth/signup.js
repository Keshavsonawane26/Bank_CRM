import { api } from '../api.js';

function signupView(app, loginView) {
  app.innerHTML = `
    <div class="center">
      <div class="panel card">
        <h2 style="margin:0 0 12px">Create customer account</h2>
        <div class="grid">
          <div class="field"><label>Name</label><input id="s_name" placeholder="Full name"></div>
          <div class="field"><label>Email</label><input id="s_email" type="email" placeholder="you@example.com"></div>
          <div class="field"><label>Phone</label><input id="s_phone" placeholder="Phone"></div>
          <div class="field"><label>Password</label><input id="s_password" type="password" placeholder="••••••••"></div>
          <div class="row">
            <div class="field" style="flex:1"><label>Account type</label><select id="s_type"><option value="SAVINGS">Savings</option><option value="CURRENT">Current</option></select></div>
            <div class="field" style="flex:1"><label>Initial deposit</label><input id="s_deposit" type="number" min="0" step="0.01" value="0"></div>
          </div>
          <button id="s_btn">Create account</button>
          <button id="backLogin" class="ghost">Back to login</button>
          <div class="error" id="s_msg"></div>
        </div>
      </div>
    </div>`;

  document.getElementById('s_btn').onclick = async () => {
    const name = document.getElementById('s_name').value.trim();
    const email = document.getElementById('s_email').value.trim();
    const phone = document.getElementById('s_phone').value.trim();
    const password = document.getElementById('s_password').value;
    const accountType = document.getElementById('s_type').value;
    const initialDeposit = Number(document.getElementById('s_deposit').value || 0);
    
    const msg = document.getElementById('s_msg'); 
    msg.textContent = '';
    msg.style.color = 'var(--danger)';
    
    // Validation
    if (!name || !email || !phone || !password) {
      msg.textContent = 'All fields are required.';
      return;
    }
    
    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      msg.textContent = 'Please enter a valid email address.';
      return;
    }
    
    // Phone validation (basic - 10 digits)
    const phoneRegex = /^\d{10}$/;
    if (!phoneRegex.test(phone)) {
      msg.textContent = 'Please enter a valid 10-digit phone number.';
      return;
    }
    
    // Deposit amount validation
    if (initialDeposit < 0) {
      msg.textContent = 'Initial deposit cannot be negative.';
      return;
    }
    
    if (initialDeposit > 1000000) {
      msg.textContent = 'Initial deposit cannot exceed $1,000,000.';
      return;
    }
    
    try { 
      const body = { name, email, phone, password, accountType, initialDeposit };
      await api('/auth/signup', { method: 'POST', body }); 
      
      // Show success message with button
      document.getElementById('s_btn').style.display = 'none';
      document.getElementById('backLogin').style.display = 'none';
      
      msg.innerHTML = `
        <div style="text-align: center; color: var(--success); margin: 16px 0;">
          <div style="font-size: 18px; font-weight: 600; margin-bottom: 8px;">✓ Account Created Successfully!</div>
          <div style="margin-bottom: 16px;">Your account has been created. You can now login with your credentials.</div>
          <button id="goToLogin" style="background: var(--success); color: white; border: none; padding: 8px 24px; border-radius: 4px; cursor: pointer; font-size: 14px;">Go to Login</button>
        </div>
      `;
      msg.style.color = 'var(--success)';
      
      // Add click handler for the button
      document.getElementById('goToLogin').onclick = () => {
        loginView();
      };
    } catch(e){ 
      msg.textContent = e.message; 
      msg.style.color = 'var(--danger)';
    }
  };
  
  document.getElementById('backLogin').onclick = () => loginView();
}

export { signupView };
