import { api } from '../api.js';

function loginView(app, boot) {
  app.innerHTML = `
    <div class="landing-container">
      <!-- Hero Section -->
      <div class="hero-section">
        <div class="hero-content">
          <div class="hero-text">
            <h1 class="hero-title">Bank CRM</h1>
            <p class="hero-subtitle">Streamline your banking operations with our comprehensive Customer Relationship Management system</p>
            <div class="hero-features">
              <div class="feature-item">
                <span class="feature-icon">🏦</span>
                <span>Account Management</span>
              </div>
              <div class="feature-item">
                <span class="feature-icon">📊</span>
                <span>Real-time Analytics</span>
              </div>
              <div class="feature-item">
                <span class="feature-icon">🎫</span>
                <span>Support Tickets</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Login Form Section -->
      <div class="login-section">
        <div class="panel card login-card">
          <div class="login-header">
            <h2 style="margin:0 0 8px">Welcome back</h2>
            <div class="muted" style="margin-bottom:20px">Sign in to your account</div>
          </div>
          
          <div class="grid">
            <div class="field">
              <label>Email</label>
              <input id="email" type="email" placeholder="Enter your email">
            </div>
            <div class="field">
              <label>Password</label>
              <input id="password" type="password" placeholder="Enter your password">
            </div>
            <button id="loginBtn" class="login-btn">Sign in</button>
            <div class="error" id="loginMsg"></div>
          </div>
          
          <div class="login-footer">
            <div style="text-align: center; margin-top: 20px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.1);">
              <span class="muted">New user? </span>
              <a href="#" id="gotoSignup" class="register-link">Register here</a>
            </div>
          </div>
        </div>
      </div>
    </div>`;

  document.getElementById('loginBtn').onclick = async () => {
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const msg = document.getElementById('loginMsg'); 
    msg.textContent = '';
    try { 
      await api('/auth/login', { method: 'POST', body: { email, password } }); 
      await boot(); 
    } catch(e){ 
      msg.textContent = e.message; 
    }
  };
  
  document.getElementById('gotoSignup').onclick = () => {
    // This will be handled by the main app to switch to signup view
    window.dispatchEvent(new CustomEvent('showSignup'));
  };
}

export { loginView };
