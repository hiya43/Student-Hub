# Student Hub — Campus OS

A full-stack dark-mode campus community and marketplace platform built with React, Vite, Node.js, Express, MongoDB Atlas, JWT authentication, and local Ollama AI.

## Features

- **Home Dashboard (`/app/home`)**: Personalised welcome, unread notification preview, active marketplace requests/transactions, recent campus discussions, recent marketplace listings, and quick access to Student Directory and AI Assistant.
- **Campus Discussions (`/app/discussions`)**: Named and anonymous Q&A posts, nested replies, likes, bookmarks, helpful answer marking, edit/delete for authors, keyword search, category/sort filters, and content reporting.
- **Consolidated Campus Marketplace (`/app/marketplace`)**:
  - **Browse**: Search and filter by category, condition, availability, and INR price range; view multi-image details and submit purchase requests (self-purchase and duplicate active requests blocked).
  - **Sell Item (`+ Sell Item`)**: Upload 1–5 JPEG/PNG/WebP images with magic-byte verification and upload progress tracking.
  - **My Listings**: Manage listings, inspect incoming requests per listing, and protect active/sold items from unsafe edits or deletion.
  - **Requests**: Separate Incoming (Accept/Reject) and Outgoing (Track/Cancel) request queues.
  - **Transactions**: Integrated split-pane transaction history and private transaction-only chat (available only after seller acceptance; read-only upon completion, cancellation, or moderation).
- **Real-Time Notification System**: Persistent MongoDB notifications with 12-second authenticated polling, focus-refresh, top-bar Notification Bell (`99+` cap), and synchronized unread badges on Marketplace, Requests, Transactions, and individual conversations.
- **Student & Senior Directory (`/app/directory`)**: Browse and filter students and seniors by name, branch/department, year, skills, and interests (no unrestricted DMs or friend requests).
- **Local AI Assistant (`/app/chat`)**: Powered by local Ollama with safe public campus context retrieval (excludes private messages and anonymous author identities) and graceful offline/missing-model handling.
- **Admin Portal (`/app/admin`)**: Role-protected administrative console with real MongoDB statistics, Recharts analytics + CSV export, user suspension/warnings, report moderation, audited anonymous author unmasking, marketplace moderation, campus announcements, audit logs, and system health diagnostics.

## Technology Stack

- **Frontend**: React 18, Vite 5, React Router 6, Axios, Lucide React, Recharts
- **Backend**: Node.js, Express 4, Mongoose 8, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, `zod`, `helmet`, `express-rate-limit`
- **Database**: MongoDB Atlas (replica set required for multi-document purchase transactions)
- **Local AI**: Ollama (`/api/tags`, `/api/chat`)
- **Testing**: Node built-in test runner (`node --test`), `supertest`, `mongodb-memory-server` (`MongoMemoryReplSet`), Playwright

## Project Structure

```text
student-hub-reviewed/
├── client/
│   ├── src/
│   │   ├── api/client.js
│   │   ├── components/
│   │   │   ├── marketplace/
│   │   │   │   ├── SellItemModal.jsx
│   │   │   │   └── TransactionsPane.jsx
│   │   │   ├── AppShell.jsx
│   │   │   ├── ConfirmModal.jsx
│   │   │   ├── Navbar.jsx
│   │   │   ├── PostCard.jsx
│   │   │   ├── Toast.jsx
│   │   │   └── WindowCard.jsx
│   │   ├── context/
│   │   │   ├── AuthContext.jsx
│   │   │   └── NotificationContext.jsx
│   │   ├── pages/
│   │   │   ├── AdminDashboard.jsx
│   │   │   ├── AuthPage.jsx
│   │   │   ├── Chat.jsx
│   │   │   ├── Directory.jsx
│   │   │   ├── Feed.jsx
│   │   │   ├── Home.jsx
│   │   │   ├── Marketplace.jsx
│   │   │   ├── Notifications.jsx
│   │   │   ├── Profile.jsx
│   │   │   ├── ProfileSetup.jsx
│   │   │   ├── SavedPosts.jsx
│   │   │   └── Settings.jsx
│   │   ├── styles/global.css
│   │   ├── utils/helpers.jsx
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
├── server/
│   ├── config/
│   │   ├── db.js
│   │   └── ollama.js
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   │   ├── createAdmin.js
│   │   └── seed.js
│   ├── services/
│   ├── tests/api.test.js
│   ├── uploads/
│   ├── utils/
│   ├── validators/
│   ├── app.js
│   ├── index.js
│   └── .env.example
├── scripts/start-all.js
├── tests/e2e.test.mjs
├── package.json
└── README.md
```

## Installation & Windows PowerShell Startup

From the project root in Windows PowerShell:

```powershell
# 1. Install root, server, and client dependencies
npm install
npm run install:all

# 2. Configure environment (skip if server/.env already exists)
Copy-Item server/.env.example server/.env
notepad server/.env

# 3. Start both backend (port 5000) and frontend (port 5173)
npm start
```

Open `http://localhost:5173` in your browser.
API health endpoint: `http://localhost:5000/api/health`.

## Environment Variables (`server/.env`)

| Variable | Description | Example / Default |
|---|---|---|
| `NODE_ENV` | Runtime mode | `development` |
| `PORT` | Backend API port | `5000` |
| `CLIENT_URL` | Allowed frontend origin for CORS/CSRF | `http://localhost:5173` |
| `MONGODB_URI` | MongoDB Atlas SRV connection string (required) | `mongodb+srv://...` |
| `JWT_SECRET` | Secret for signing JWT tokens (auto-generated if blank) | 96-char hex |
| `JWT_EXPIRES_IN` | Token expiration duration | `7d` |
| `ALLOWED_EMAIL_DOMAINS` | Optional comma-separated registration domains | `.edu,.ac.in` (blank = any) |
| `OLLAMA_BASE_URL` | Local Ollama server URL | `http://localhost:11434` |
| `OLLAMA_MODEL` | Ollama model tag to query | `qwen2.5:3b` |
| `UPLOAD_DIR` | Directory for uploaded images | `uploads` |
| `MAX_IMAGE_SIZE_MB` | Max image upload size in MB | `5` |

## MongoDB Atlas & Windows DNS Workaround

- **Replica Set Requirement**: Marketplace purchase creation, acceptance, rejection, cancellation, and completion use MongoDB multi-document transactions (`mongoose.connection.transaction`). MongoDB Atlas clusters provide replica sets out of the box.
- **DNS Workaround**: On Windows, Node.js `mongodb+srv://` SRV lookups can fail against certain local ISP/router DNS resolvers. `server/index.js`, `server/scripts/createAdmin.js`, and `server/scripts/seed.js` explicitly configure `require('dns').setServers(['8.8.8.8', '1.1.1.1'])` before connecting to Atlas.

## Ollama Local AI Setup & Troubleshooting

1. Install Ollama and start the local service:
   ```powershell
   ollama serve
   ```
2. Pull the configured model (matching `OLLAMA_MODEL` in `server/.env`):
   ```powershell
   ollama pull qwen2.5:3b
   ```
3. Verify installed models:
   ```powershell
   ollama list
   ```
4. If Ollama is offline or the model is missing, the AI Assistant page displays a clear status banner while all other Student Hub modules remain fully usable.

## Admin Account Creation & Portal Access

Create or promote an administrator securely via the interactive CLI script:

```powershell
npm run create-admin
```

*(Equivalent to `node server/scripts/createAdmin.js`.)*
Enter the administrator email, name, optional username, and a password (minimum 8 characters). Passwords are hashed with `bcryptjs` (12 rounds) and logged to `AuditLog`.

**Accessing the Admin Portal:**
1. Open `http://localhost:5173` and click the **Admin Portal** tab on the sign-in card, then enter your administrator credentials.
2. Or, if already signed in as an admin, open the **Profile Dropdown** in the top-right navigation bar and click **Admin Portal** (`/app/admin`).

## Marketplace Workflow & Notification Behaviour

1. **Browse & Request**: Buyers browse available listings and click **Request to Buy** (self-purchase and duplicate active requests are prevented). Sellers receive a persistent `purchase_request` notification, incrementing the Notification Bell badge, Marketplace nav badge, and Requests tab badge.
2. **Accept & Chat**: Sellers accept a pending request in **Marketplace -> Requests** (or **My Listings -> Requests**). This atomically reserves the listing, rejects competing pending requests, and creates one private transaction conversation under **Marketplace -> Transactions**.
3. **Transaction Messaging**: Only the buyer and seller can read or send messages in that transaction. Opening a conversation marks its unread messages and corresponding message notifications as read, synchronizing all badges.
4. **Complete / Cancel**: Sellers can mark an accepted transaction as **Completed** (listing becomes `sold`, conversation becomes read-only). Either party can **Cancel** an accepted transaction (listing returns to `available`, conversation becomes read-only).
5. **Notification Synchronization**: Notifications are polled every 12 seconds, refreshed on window focus, and updated immediately after actions. Reading a notification does not alter the underlying purchase request status.

## Testing & Build Commands

```powershell
# Backend security & integration test suite (uses isolated MongoMemoryReplSet)
npm test

# Frontend production build
npm run build

# Playwright end-to-end browser test suite (requires built client/dist)
npm run test:e2e

# Syntax checks
npm run lint
```

## Known Limitations

- No outbound email/SMTP verification or password-reset flow is included; password changes are performed from Account Settings while authenticated.
- Uploaded images are stored on local disk (`server/uploads/`) rather than external object storage.
- Local AI responses require a running Ollama instance with the configured model pulled locally.
