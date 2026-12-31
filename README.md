# Support Team

A ticketing app for end users and consultants. Users describe a problem in chat, Claude suggests
a fix or fills in a ticket, and consultants answer it.

- `frontend/`: React and Vite
- `backend/`: FastAPI, PostgreSQL and the Claude API

## Set up (Windows, PowerShell)

1. Install Python and PostgreSQL. Remember the password you choose for the `postgres` user.

   ```powershell
   winget install Python.Python.3.12
   winget install PostgreSQL.PostgreSQL.17
   ```

2. Open a new terminal and create the database.

   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -U postgres support
   ```

3. Fill in `backend/.env` (copy `.env.example` if it doesn't exist):
   - `ANTHROPIC_API_KEY`: from https://platform.claude.com/settings/keys
   - `DATABASE_URL`: replace `YOUR_PASSWORD`. Write special characters URL-encoded, such as `%40` for `@`.
   - `SECRET_KEY`: any random text of at least 32 characters

4. Install the backend and add the demo data.

   ```powershell
   cd backend
   python -m venv .venv
   .venv\Scripts\python -m pip install -r requirements.txt
   .venv\Scripts\python -m app.seed
   ```

## Run

On a computer set up with the password-free local database (`backend/.pgdata`, port 5433), double-click
`start.cmd`. It runs in the background; `stop.cmd` stops it, and logs are in `logs`. Run both after changing Python code or `.env`. That database accepts any program on this
computer without a password, so use it for development only.

Otherwise, start the two parts yourself:

```powershell
# Terminal 1, in backend
.venv\Scripts\python -m uvicorn app.main:app --reload

# Terminal 2, in frontend
npm install
npm run dev
```

Open http://localhost:5173. The API reference is at http://localhost:8000/docs.

| Demo account | Role |
| --- | --- |
| shoumik.chatterjee@company.com | End user |
| ravi.menon@company.com | Consultant |

The password for both is `Demo-1234`. To add real people:
`.venv\Scripts\python -m app.create_user "Name" name@company.com consultant --department Finance`

## Tests

The tests erase their database, so they need their own, with a name ending in `_test`.

```powershell
& "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -U postgres support_test
.venv\Scripts\python -m pip install -r requirements-dev.txt
$env:TEST_DATABASE_URL = "postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/support_test"
.venv\Scripts\python -m pytest
```

## Before real use

- **Email:** password reset links are printed in the API console, or `logs/backend.log` with `start.cmd`. Connect an email service in
  `backend/app/routers/auth.py`.
- **Work account login:** the button explains that it isn't connected. It needs your identity provider.
- **Login attempts** are limited to 10 wrong passwords per email in 15 minutes, counted in memory. Use a
  shared store if you run more than one server process.
- **Database changes:** tables are created on first start, but later model changes need a migration tool
  such as Alembic.
- **Claude:** chat text, screenshots and, for suggested replies, ticket contents (including internal
  notes) are sent to the Claude API.
- **Hosting:** set `APP_ENV=production` and serve the frontend and `/api` from one HTTPS address.

## Demo mode (website without a backend)

`npm run build` creates a demo by default: the logins and sample tickets are built into the page
(`frontend/src/demo.js`), so any static host can serve it. Each visitor's changes stay in their own
browser, and chat answers are scripted. All of it is public, so never add real data, passwords or keys.

To build the real app, set `VITE_DEMO=false` in `frontend/.env.production` and make the backend
available at `/api` on the same address. `npm run dev` and `start.cmd` always use the real backend.

## Railway

Without a `DATABASE_URL` variable, Railway serves the demo and needs no settings. To run the real app
instead, with the website and API in one service:

1. Add a PostgreSQL database.
2. In the app service, open **Variables** and add:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (use your database service's name) |
   | `SECRET_KEY` | A long random text of at least 32 characters |
   | `ANTHROPIC_API_KEY` | Your Claude API key |
   | `DEMO_PASSWORD` | Optional: adds the sample accounts to an empty database, with this password (12 characters or more) |

3. In **Settings > Networking**, generate a domain, then set `FRONTEND_URL` to that address.
