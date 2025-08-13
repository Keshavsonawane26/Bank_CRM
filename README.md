# 🏦 Bank CRM System

A Customer Relationship Management system for banking operations with role-based access control.

## ✨ Features

- **Authentication**: Login/Signup with role-based access (Customer, Employee, Manager)
- **Banking**: Account management, transactions (deposit/withdraw/transfer)
- **Support**: Ticket creation, assignment, and status tracking
- **Analytics**: Customer statistics and ticket reports with charts
- **Notifications**: Real-time in-app notifications

## 🛠️ Tech Stack

- **Backend**: Node.js, Express.js, MySQL
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **Database**: MySQL with connection pooling
- **Charts**: Chart.js for data visualization

## 🚀 Quick Start

1. **Clone & Setup**
   ```bash
   git clone <repo-url>
   cd crm_bank_web/backend
   npm install
   ```

2. **Database Setup**
   ```bash
   # Create database
   mysql -u root -p
   CREATE DATABASE crm_bank;
   
   # Import schema
   mysql -u root -p crm_bank < database/schema.sql
   ```

3. **Environment Variables**
   ```bash
   # Create .env file in backend directory
   DB_HOST=localhost
   DB_USER=root
   DB_PASS=your_password
   DB_NAME=crm_bank
   SESSION_SECRET=your_secret
   ```

4. **Run Application**
   ```bash
   # Backend
   npm start
   
   # Frontend (new terminal)
   cd ../frontend
   .\start-server.bat
   ```

5. **Access**: http://localhost:5173

## 🔑 Default Accounts

- **Manager**: manager@bank.com / manager123
- **Employee**: employee@bank.com / employee123  
- **Customer**: customer@bank.com / customer123

## 📁 Project Structure

```
crm_bank_web/
├── backend/          # Node.js server, routes, database
│   ├── app.js       # Main server file
│   ├── routes/      # API routes
│   ├── middleware/  # Authentication middleware
│   ├── database/    # Database schema and scripts
│   └── package.json # Backend dependencies
├── frontend/        # HTML, CSS, JavaScript files
│   ├── index.html   # Main page
│   ├── styles.css   # Styling
│   ├── js/          # JavaScript modules
│   └── start-server.bat # Frontend server script
└── README.md        # This file
```

## 🎯 What You Can Do

- **Customers**: Manage accounts, transactions, create tickets
- **Employees**: Handle assigned tickets, view customers
- **Managers**: Manage employees, assign tickets, view reports

## 🔧 Development

- **Backend Port**: 3000 (default)
- **Frontend Port**: 5173
- **Database**: MySQL on localhost:3306

---

⭐ **Star if helpful!** | 📧 **Issues welcome**
