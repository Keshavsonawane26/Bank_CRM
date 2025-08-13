import { api } from './api.js';
import { loginView } from './auth/login.js';
import { signupView } from './auth/signup.js';
import { customerDashboard } from './dashboards/customer.js';
import { managerDashboard } from './dashboards/manager.js';
import { employeeDashboard } from './dashboards/employee.js';

const app = document.getElementById('app');

// Global state management
let currentView = null;

// Event listeners for view switching
window.addEventListener('showSignup', () => {
  signupView(app, () => showLogin());
});

function showLogin() {
  currentView = 'login';
  loginView(app, boot);
}

async function boot() {
  try {
    const me = await api('/auth/me');
    if (me.role === 'CUSTOMER') {
      currentView = 'customer';
      return customerDashboard(me, app, boot);
    }
    if (me.role === 'MANAGER') {
      currentView = 'manager';
      return managerDashboard(me, app, boot);
    }
    if (me.role === 'EMPLOYEE') {
      currentView = 'employee';
      return employeeDashboard(me, app, boot);
    }
    app.innerHTML = '<div class="center"><div class="panel card">Unknown role</div></div>';
  } catch {
    showLogin();
  }
}

// Initialize the application
boot();
