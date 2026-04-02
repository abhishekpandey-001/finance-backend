# Finance Dashboard Backend

This project is a backend system for a finance dashboard where users can manage financial records based on their roles.

The main focus was to design clean APIs, implement role-based access control, and provide useful aggregated data for a dashboard view.

---

## 🚀 Features

* Role-based access control (Admin, Analyst, Viewer)
* JWT-based authentication
* Financial records CRUD operations
* Filtering (date range, category, type)
* Pagination support
* Dashboard analytics:

  * Total income
  * Total expenses
  * Net balance
  * Category-wise breakdown
  * Recent transactions
  * Monthly trends
* Input validation and error handling

---

## 🧑‍💼 Roles & Access

**Admin**

* Full access to all records
* Can create, update, and delete records
* Can view all users' data

**Analyst**

* Can view their own records
* Can access dashboard insights

**Viewer**

* Read-only access to their own data

---

## Tech Stack

* Node.js
* Express.js
* MongoDB (Mongoose)
* JWT Authentication

---

## 📦 Project Structure

```
finance-backend/
├── src/
│   ├── config/
│   │   └── db.js                  # MongoDB connection
│   ├── models/
│   │   ├── User.js                # User schema (roles, status, password hashing)
│   │   └── Record.js              # Financial record schema (soft delete support)
│   ├── controllers/
│   │   ├── authController.js      # Register, login, get current user
│   │   ├── userController.js      # User CRUD + role/status management
│   │   ├── recordController.js    # Financial record CRUD + filtering
│   │   └── dashboardController.js # Aggregated analytics APIs
│   ├── middleware/
│   │   ├── auth.js                # JWT verification + role-based authorization
│   │   ├── errorHandler.js        # Global error handler
│   │   └── validators.js          # Input validation rules
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── userRoutes.js
│   │   ├── recordRoutes.js
│   │   └── dashboardRoutes.js
│   ├── app.js                     # Express app setup
│   └── server.js                  # Entry point
├── tests/
│   ├── setup.js
│   ├── auth.test.js
│   ├── records.test.js
│   └── dashboard.test.js
├── .env.example
├── .gitignore
└── README.md

```
---

## 📌 Assumptions

* Each financial record belongs to a single user
* A simplified record model is used instead of a full ledger system
* Roles are limited to Admin, Analyst, and Viewer
* Analyst and Viewer can only access their own data

---

## ⚙️ Setup Instructions

1. Clone the repository

```
git clone https://github.com/abhishekpandey-001/finance-backend
cd finance-backend
```

2. Install dependencies

```
npm install
```

3. Create a `.env` file in the root directory

```
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
```

4. Run the server

```
npm run dev
```

---

## 🔑 API Endpoints

### Auth

```
POST /api/auth/register
POST /api/auth/login
```

### Records

```
GET    /api/records
POST   /api/records
PUT    /api/records/:id
DELETE /api/records/:id
```

### Dashboard

```
GET /api/dashboard/summary
GET /api/dashboard/trends
```

---

## 🔍 Filtering Example

```
GET /api/records?type=expense&category=food&startDate=2024-01-01&endDate=2024-12-31
```

---

## 🧠 Design Decisions

* Used middleware for role-based access control to keep routes clean
* Separated controllers and models for better structure
* Implemented data scoping so non-admin users can only access their own records
* Used MongoDB aggregation for dashboard analytics

---

## ⚠️ Limitations

* This is a simplified backend and does not include a full accounting/ledger system
* No frontend is included
* Authentication is basic JWT without refresh tokens

---

## 📌 Future Improvements

* Add caching for dashboard endpoints
* Implement rate limiting
* Add refresh token support
* Integrate a frontend dashboard

---

## 💬 Note

This project focuses on backend fundamentals like API design, access control, and data aggregation rather than building a full production system.

---

## 👨‍💻 Author

Abhishek Pandey