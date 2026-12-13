# Warrior Gym

Technical foundation for the **Warrior Gym** management web application.

## Repository Structure

- `client/` — React + Vite + TypeScript + Tailwind CSS v4 + GSAP + React Router + shadcn/React Bits registry configuration (Netlify target)
- `server/` — Node.js + Express 5 + TypeScript + Mongoose + Zod backend foundation (Render target)
- `.agents/` — Stage 0 Antigravity agent skills and workspace MCP configuration
- `tools/unsloth/` — Isolated Stage 0 Unsloth reference clone (excluded from builds and `.gitignore`)
- `.env.example` — Separated environment variable templates for `client/` and `server/`

## Local Setup

1. Configure environment files from `.env.example`:
   - Copy the **Frontend** variables into `client/.env`.
   - Copy the **Backend** variables into `server/.env`.
2. Install dependencies (if not already installed):
   - `cd client && npm install`
   - `cd server && npm install`
3. Run locally in separate terminals:
   - Backend: `cd server && npm run dev` (health check at `http://localhost:5000/api/health`)
   - Frontend: `cd client && npm run dev` (app at `http://localhost:5173`)

## Deployment Targets

- **Frontend (Netlify):** Root Directory `client`, Build Command `npm run build`, Publish Directory `dist`, SPA redirect rule included in `client/netlify.toml` and `client/public/_redirects`.
- **Backend (Render):** Root Directory `server`, Build Command `npm install --include=dev && npm run build`, Start Command `npm start`, Health Check Path `/api/health`.
