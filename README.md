# BeatBox

Spotify-style music discovery and playback web app focused on **Hindi/Bollywood + Global** music, powered by the **official YouTube IFrame Player API** and **YouTube Data API v3**.

## Key Features
- **Session-Aware Recommendation Engine**: Keeps the current vibe flowing (Romantic stays Romantic, Workout stays Workout, Party stays Party, Sad stays Sad) with mood hysteresis (requires 2+ consecutive stray songs to shift), Co-Play Graph signals, variety rules (max 2 consecutive tracks by one artist, no repeats within 50), and personalized "Made For You" mixes.
- **Quota-Safe YouTube Integration**: Server-side Quota Manager (`YT_DAILY_QUOTA_BUDGET=9000`), 7-day `searchCache`, in-flight request deduplication, local DB text search first, and graceful degraded mode (`"Showing saved results"`) when the daily budget is reached.
- **YouTube Terms Compliant VideoDock**: Persistent, always-visible YouTube IFrame player (`>= 200x200 px` on both mobile and desktop), external custom controls, auto-skip & flagging on embed errors (`101`, `150`), `"Powered by YouTube"` footer with YouTube Terms of Service & Google Privacy Policy links, and zero ad-blocking or audio extraction.
- **Accounts, Playlists & Sync**: 15m JWT access tokens + 30d rotating `httpOnly` refresh cookies, drag-and-drop playlist reordering, optimistic likes with rollback, JSON backup export/import, and one-click guest library import.

---

## Architecture Overview

```text
+-----------------------+       HTTPS / JSON + Cookies       +------------------------+
|  Client (React 18)    | <--------------------------------> |  Server (Express/TS)   |
|  YouTube IFrame Dock  |                                    |  Quota Manager + Zod   |
|  TanStack Query       |                                    |  Metadata Tagger       |
|  Zustand + PWA        |                                    |  Session Taste Engine  |
+-----------------------+                                    +-----------+------------+
                                                                         |
                                                 +-----------------------+-----------------------+
                                                 |                                               |
                                                 v                                               v
                                    +-------------------------+                     +-------------------------+
                                    |  MongoDB (Mongoose)     |                     |  YouTube Data API v3    |
                                    |  tracks, searchCache,   |                     |  search.list (100u) +   |
                                    |  quotaLedger, coPlay,   |                     |  videos.list (1u)       |
                                    |  users, playlists, etc. |                     |  (Server-only API key)  |
                                    +-------------------------+                     +-------------------------+
```

---

## Environment Variables

Copy `.env.example` to `.env` in both `server/` and `client/`. Never commit `.env` files.

### `server/.env`
| Variable | Description | Example |
|---|---|---|
| `PORT` | HTTP port | `5000` |
| `CLIENT_ORIGIN` | Allowed CORS origin | `http://localhost:5173` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://postgres:postgres@127.0.0.1:5432/beatbox` |
| `JWT_ACCESS_SECRET` | Secret for 15m access JWTs | `change_me_16_chars_min` |
| `JWT_REFRESH_SECRET` | Secret for refresh tokens | `change_me_too_16_chars` |
| `YOUTUBE_API_KEY` | YouTube Data API v3 key (server-only) | `AIza...` |
| `YT_DAILY_QUOTA_BUDGET` | Daily YouTube API unit cap | `9000` |
| `ADMIN_TOKEN` | Admin token for `/api/admin/quota` | `change_me_admin_token` |

### `client/.env`
| Variable | Description | Example |
|---|---|---|
| `VITE_API_URL` | Base URL of the Express API | `http://localhost:5000` |

---

## Scripts

```bash
npm install
npm run build -w shared

# Seed local MongoDB catalog (~4000 quota units max, idempotent)
npm run seed:catalog -w server

# Start client (:5173) + server (:5000)
npm run dev

# Typecheck, build, and run all tests
npm run typecheck
npm run build
npm run test
```

---

## API Reference

| Method & Path | Auth | Description |
|---|---|---|
| `GET /api/health` | Public | Health & DB status |
| `GET /api/search?q=&limit=&cursor=` | Public | Local-first search + YouTube fallback |
| `GET /api/browse/:mood` | Public | Browse `romantic\|workout\|sad\|party\|chill` |
| `GET /api/artist/:name` | Public | Artist tracks from catalog |
| `GET /api/tracks/:id` | Public | Single track metadata |
| `POST /api/tracks/:id/unplayable` | Public | Flag embed-failing video as unplayable |
| `GET /api/next?currentId=&mood=&exclude=&limit=` | Optional | Session-aware auto-next queue |
| `GET /api/recommendations/home` | Optional | Personalized home sections |
| `GET /api/admin/quota` | Admin Token | Daily quota ledger & remaining budget |
| `POST /api/auth/*` | Public/Cookie | Register, login, refresh rotation, logout |
| `GET/PATCH/DELETE /api/me` | Bearer | Profile, settings, onboarding, taste reset |
| `GET/POST/PATCH/DELETE /api/playlists/*` | Bearer | Playlist CRUD & drag-reorder |
| `GET /api/public/playlists/:id` | Public | Shared public playlist |
| `GET/PUT/DELETE /api/likes/*` | Bearer | Idempotent liked songs |
| `GET/POST /api/history` | Bearer | Play history + taste & coPlay updates |
| `POST /api/library/import`, `GET /api/library/export` | Bearer | JSON backup & restore |

---

## Database Schema & Indexes
- **tracks**: `_id` (videoId), `title`, `cleanTitle`, `artist`, `channelId`, `durationSec`, `viewCount`, `moodTags[]`, `language`, `energy`, `embeddable`, `playable`, text index + `{ moodTags: 1, playable: 1, viewCount: -1 }`.
- **searchCache**: `queryKey` (unique), `videoIds[]`, `fetchedAt` (TTL 7 days).
- **quotaLedger**: `date` (unique YYYY-MM-DD UTC), `unitsUsed`, `calls[]`.
- **coPlay**: `fromTrackId`, `toTrackId`, `weight`, unique `{ fromTrackId: 1, toTrackId: 1 }`.
- **users**, **playlists**, **likes**, **history** (180d TTL), **refreshTokens** (TTL on `expiresAt`), **tasteProfiles** (`artists`, `tags`, `languages`, `lastDecayAt`).

---

## Deployment & API Key Security
1. **Restrict `YOUTUBE_API_KEY` in Google Cloud Console**:
   - Under *API restrictions*, restrict key to **YouTube Data API v3** only.
   - Under *Application restrictions*, restrict by **IP addresses** (your Render server's outbound IPs) so the key cannot be abused elsewhere.
2. **PostgreSQL (Neon / Supabase / Render Postgres — Free Tier)**: Create a PostgreSQL database and copy the `DATABASE_URL` (`postgresql://...`). Tables and indexes are created automatically on server startup.
3. **Server on Render**: Deploy via `render.yaml` with `NODE_ENV=production`, `CLIENT_ORIGIN=https://your-app.vercel.app`, `DATABASE_URL`, `YOUTUBE_API_KEY`, `YT_DAILY_QUOTA_BUDGET=9000`. Cross-site `SameSite=None; Secure` cookies and `trust proxy` are enabled automatically in production.
4. **Client on Vercel**: Build command `npm run build -w shared && npm run build -w client`, output `client/dist`, env `VITE_API_URL=https://your-server.onrender.com`.

---

## YouTube Terms Compliance
- All playback uses the official YouTube IFrame Player API (`https://www.youtube.com/iframe_api`).
- The VideoDock remains visible (`>= 200x200 px`) whenever a track is loaded/playing.
- No ad-blocking, video hiding, or audio downloading/extraction exists anywhere in the codebase.
