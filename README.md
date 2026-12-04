# Bol-Khata

Voice-first ledger (*udhaar khata*) and inventory agent for Indian kirana stores and MSME distributors, built for the **Built With Gemini** hackathon.

A shopkeeper speaks in **Hindi, Hinglish, Tamil, or Tanglish**. Bol-Khata listens via the Gemini Live API (`google-genai` native audio), validates every write through a deterministic rules engine, reads back transactions for spoken confirmation, persists data per shop with JWT auth, and streams live updates to an Apple-inspired multi-page web app.

---

## Architecture & Persistence Choice

- **Database & Auth:** **SQLAlchemy 2.0 + Alembic** (SQLite by default via `DATABASE_URL`, PostgreSQL-ready for Cloud SQL) with **bcrypt + JWT `httpOnly` cookie authentication**, behind a repository interface (`app/repositories/base.py`).
- **Why SQLAlchemy + JWT over Firebase:** Keeps local development zero-config (one command, no external project setup), supports ACID append-only ledger transactions, and allows swapping to Firestore or Cloud SQL Postgres without touching the rules or API layers.

---

## Setup & Environment Variables

1. **Create and activate a virtual environment:**
   ```bash
   python -m venv .venv
   .venv\Scripts\Activate.ps1   # Windows PowerShell
   ```
2. **Install backend dependencies:**
   ```bash
   pip install -r requirements.txt
   ```
3. **Build the React frontend:**
   ```bash
   cd frontend && npm install && npm run build && cd ..
   ```
4. **Configure `.env`:**
   ```bash
   cp .env.example .env
   ```
   - `GEMINI_API_KEY`: Google AI Studio API key (required for live voice).
   - `GEMINI_LIVE_MODEL`: Live API native audio model (default: `gemini-3.8-live`).
   - `JWT_SECRET`: Secret key for signing `httpOnly` session cookies.
   - `DB_PATH` / `DATABASE_URL`: SQLite file path or Postgres URL.

---

## Run Locally (One Command)

```bash
python -m app.main
```

Open **http://localhost:8080** in Chrome or Edge.

---

## Run Tests

```bash
python -m pytest -v
```

---

## Deploy to Google Cloud Run

```bash
gcloud run deploy bol-khata \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars "GEMINI_API_KEY=your_key,JWT_SECRET=your_random_secret,COOKIE_SECURE=true"
```

---

## Demo Steps

1. Visit **http://localhost:8080/demo** (or click **Watch demo** on the landing page).
2. Click **Start demo** to enter the pre-seeded sandbox shop (`Gupta Kirana & General Store`) with a floating scenario checklist.
3. Allow microphone access, tap the Voice Orb, and try:
   - *"Sharma ji ko 5 kilo cheeni udhaar likh do... nahi, 7 kilo."* (Disambiguation + correction + read-back)
   - *"Murugan Stores ku 3 packet Maggi udhaar ezhuthunga."* (Tamil/Tanglish switch)
   - *"Vikram Sharma ko 10 litre tel udhaar likh do."* (Over-credit-limit → Approvals queue)
   - *"Rajesh Sharma ko 7 kilo cheeni udhaar likh do."* (Duplicate warning)
   - *"Undo that."* (Append-only reversing entry)
   - *"...ummm... wo cheez likh do..."* (Clarifying question)
