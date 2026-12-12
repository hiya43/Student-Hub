# Student Hub — Campus OS

A full-stack portfolio and demonstration platform for campus communities, built with **React 18**, **Vite 5**, **Node.js**, **Express**, **MongoDB Atlas (M0)**, **MongoDB GridFS**, **JWT authentication**, **Groq Cloud AI** (production), and **Ollama** (local development), designed for **₹0 free-tier hosting on Render**.

---

## Problem Statement

College students often rely on fragmented chat groups for academic doubts, second-hand textbooks/calculators, and peer discovery—leading to lost threads, spam, unsafe direct messaging, and zero moderation. **Student Hub — Campus OS** unifies Q&A discussions (with anonymous posting), a transaction-gated campus marketplace, a student/senior directory, and a privacy-aware AI assistant in one clean platform.

---

## Main Features

- **Campus Discussion Feed (`/app/home`)**: Named and anonymous Q&A posts, nested replies, likes, bookmarks, helpful answer marking, author editing/deletion, keyword search, category/sort filters, and content reporting.
- **Transaction-Gated Marketplace (`/app/marketplace`)**:
  - **Browse & Sell**: Search/filter by category, condition, availability, and INR price range; upload 1–3 images validated by magic-byte + Sharp decoding, stripped of EXIF data, and stored as WebP in **MongoDB GridFS** (`/api/images/:fileId`).
  - **Atomic Purchase Workflow**: Sellers accept/reject requests inside MongoDB transactions; accepting reserves the listing, rejects competing requests, and opens a private **transaction-only chat** (no general student DMs). Completing or cancelling updates the listing and locks chat as read-only.
  - **Authoritative Pending Badge**: Red Marketplace badge reflects live incoming pending requests for active listings.
- **Quiet, Deduplicated Notifications (`/app/notifications`)**: Durable event deduplication (`NotificationEvent`), unread grouping (messages per conversation, comments per discussion, requests per listing), All/Unread filters, delete/clear-read actions, and user preferences in Settings.
- **Global Light / Dark Theme Switch**: Instant, flash-free theme toggle in the navbar, auth pages, and Settings, persisted in `localStorage` with system-preference detection.
- **Campus AI Assistant (`/app/chat`)**: Uses **Groq Free Cloud Inference** in production and **Ollama** in local development, with safe public campus retrieval (excluding private chats and anonymous author identities), quota-exhaustion handling, and persistent chat history.
- **Student & Senior Directory (`/app/directory`)**: Filter peers and seniors by branch, year, skills, and interests.
- **Role-Protected Admin Portal (`/app/admin`)**: Platform overview, Recharts analytics (light/dark aware) + CSV export, user warnings/suspension, moderation report queue, audited anonymous author unmasking, announcement broadcasts, audit logs, and system health.

---

## Architecture & Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite 5, React Router 6, Axios, Lucide React, Recharts |
| **Backend** | Node.js 20+, Express 4, Mongoose 8, JWT, `bcryptjs`, `multer`, `sharp`, `zod`, `helmet` |
| **Database & Image Storage** | MongoDB Atlas M0 + Native MongoDB GridFS (`images` bucket) |
| **AI Inference** | Groq Free (`openai/gpt-oss-20b`) in production; Ollama (`qwen2.5:3b`) locally |
| **Hosting** | Render Free single web service (Express serves compiled `client/dist` + `/api/*`) |

---

## Local Installation & Development

```powershell
# 1. Install dependencies
npm install
npm run install:all

# 2. Configure environment (preserve existing server/.env if already configured)
Copy-Item .env.example server/.env
notepad server/.env

# 3. Start backend (port 5000) and Vite frontend (port 5173)
npm start
```

- Local Web App: `http://localhost:5173`
- Health Check: `http://localhost:5000/api/health`
- Create Admin Account: `npm run create-admin`

---

## Production Deployment (Render Free)

See [FREE_DEPLOYMENT_GUIDE.md](FREE_DEPLOYMENT_GUIDE.md) for exact step-by-step instructions covering Render Free (`render.yaml`), MongoDB Atlas M0 Network Access, GridFS storage quotas, Groq Free API setup, admin creation, and backups.

# Student Hub

**Live demo:** [Open Student Hub](https://student-hub-snyi.onrender.com/)
---

## Testing

```powershell
# Syntax & production frontend build check
npm run lint

# Backend security, GridFS, notification, marketplace & AI integration tests
npm test

# Playwright end-to-end browser suite (desktop + mobile + light/dark themes)
npm run test:e2e
```

---

## Security Considerations & Known Limitations

- **Zero-Cost Hosting Constraints:** Render Free spins down after 15 minutes of inactivity (~50–60s cold start); MongoDB Atlas M0 caps total storage at 512 MB (enforced conservatively at 460 MB for image uploads); Groq Free enforces per-minute/per-day token and request limits.
- **External AI Provider:** Production AI queries are processed by Groq Cloud; private marketplace messages and anonymous author identities are never sent to Groq.
- **Portfolio Scope:** Built as a personal portfolio and college demonstration project rather than high-concurrency multi-thousand-user production infrastructure.
