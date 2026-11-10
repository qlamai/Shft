# shft Video Worker

Background video processing service for **shft** (Node.js + TypeScript + FFmpeg).

It processes queued video jobs (`video_jobs` where `type = 'stitch'`), downloading daily vlog clips, standardizing and stitching them into a unified, gapless 720x1280 30fps MP4, generating the cover image from the best-lit frame, and building a branded shareable video with a 1.5-second end card.

---

## What It Does

1. **Atomic Job Claim**: Every 20 seconds, claims one `queued` stitch job from `video_jobs` and marks it `processing` in an atomic update so concurrent workers never conflict.
2. **Downloads Clips**: Retrieves all clips belonging to the vlog's daily pick from the Supabase Storage bucket `"clips"`, ordered by `position`.
3. **FFmpeg Normalization & Stitch**:
   - Scales and pads all clips to **720x1280** (9:16 vertical), **30 fps**.
   - Synthesizes silent AAC stereo audio for any clips filmed without sound.
   - Encodes with **H.264** (`preset veryfast`, `CRF 26`), **AAC 96k**, and `+faststart`.
   - Concatenates clips into `vlog.mp4`.
4. **Best-Lit Cover Frame**: Samples candidate frames across the first clip using luminance analysis (`signalstats` / `thumbnail`) to extract `cover.jpg`.
5. **Share Video**: Overlays a small, 40%-white `"shft"` wordmark in the bottom-right corner and appends a 1.5-second black end card (with the white `"shft"` wordmark and `"One friend. One day. Every day."` in grey) to produce `share.mp4`.
6. **Uploads & Updates**:
   - Uploads `vlog.mp4`, `share.mp4`, and `cover.jpg` to `clips/{groupId}/{pickId}/`.
   - Updates `vlogs` with `stitched_path`, `cover_path`, and `duration_sec`.
   - Marks the job as `done` (or records `error` and sets `failed` if an error occurs).
   - Deletes all temporary local files.

---

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `SUPABASE_URL` | **Yes** | — | Supabase project URL (`https://xyz.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | — | Supabase **service_role** secret key (worker only, never expose to client!) |
| `PORT` | No | `8080` | Port for the HTTP health check server |
| `POLL_INTERVAL_MS` | No | `20000` | Polling interval in ms (default: 20 seconds) |
| `FFMPEG_PATH` | No | `ffmpeg` | Path to ffmpeg binary (defaults to system PATH) |
| `FFPROBE_PATH` | No | `ffprobe` | Path to ffprobe binary (defaults to system PATH) |

---

## Local Development

### Prerequisites
- Node.js >= 18
- FFmpeg and FFprobe installed and available in your `PATH` (`brew install ffmpeg` on macOS, `sudo apt install ffmpeg` on Ubuntu, or `winget install Gyan.FFmpeg` on Windows)

### Running locally
```bash
cd worker
cp .env.example .env
# Fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env

npm install
npm run dev
```

Health check:
```bash
curl http://localhost:8080/health
# Response: {"status":"ok","uptime":10,"timestamp":"...","jobsProcessed":0}
```

---

## Docker

### Build and Run Locally
```bash
cd worker
docker build -t shft-video-worker .
docker run -p 8080:8080 \
  -e SUPABASE_URL="https://your-project.supabase.co" \
  -e SUPABASE_SERVICE_ROLE_KEY="your-service-role-key" \
  shft-video-worker
```

---

## Deployment Guide

### Deploying on Railway
1. Install Railway CLI or connect GitHub repository: `railway login`.
2. Link your repo: `railway init`.
3. Set the **Root Directory** to `/worker` in Service Settings.
4. Set environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. Railway automatically builds the included `Dockerfile` and monitors `GET /health` on port 8080.

### Deploying on Render
1. In the Render Dashboard, click **New +** -> **Web Service** (or **Background Worker**).
2. Connect your Git repository.
3. Configure settings:
   - **Root Directory**: `worker`
   - **Environment**: `Docker`
   - **Health Check Path**: `/health`
4. Add Environment Variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. Click **Deploy Web Service**.

### Deploying on Fly.io
1. Change into `worker/` directory:
   ```bash
   cd worker
   fly launch --no-deploy
   ```
2. Set Supabase secrets:
   ```bash
   fly secrets set SUPABASE_URL="https://xxx.supabase.co" SUPABASE_SERVICE_ROLE_KEY="ey..."
   ```
3. Deploy:
   ```bash
   fly deploy
   ```

