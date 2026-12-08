# csc47300-2026-fall-claude_warriors
Group for CSC47300

# Project Name
Syllabus-to-Calendar Parser
## Overview
This is a web tool that lets students upload or paste in a course syllabus and automatically extracts key dates — exams, assignment deadlines, readings, project milestones — and converts them into a clean, exportable calendar. Instead of manually transcribing every date from a dense, inconsistently formatted PDF (which most students either do sloppily or skip entirely), the tool does the heavy lifting in seconds.

# Course Flow

## Tech Stack
* **Frontend:** TypeScript, Vite
* **Backend:** Node.js
* **Database:** Supabase

## Core Features & Team Assignments
### Responsibilities are flexible and could change over the course of the semester.

* **Feature 1: Syllabus Upload & Text Extraction**
  * **Assigned Member:** Kenneth Wong
  * **Description:** 
  Handles file upload (PDF, DOCX, or pasted text), converts it into clean plain text, and preps it for the parsing engine. Includes handling edge cases like scanned/image-based PDFs (OCR fallback).

* **Feature 2: AI-Powered Extraction Engine**
  * **Assigned Member:** Tony Christopher
  * **Description:** 
  Sends parsed text to the AI API with a prompt engineered to extract structured data (event name, date, type — exam/assignment/reading, and weight/importance if listed). Returns clean JSON the frontend can render.

* **Feature 3: Interactive Calendar View & Editing**
  * **Assigned Member:** David Girgis
  * **Description:** 
  Builds the visual calendar/timeline UI where extracted events appear, and allows the student to manually edit, delete, or add events in case the parser misses or misreads something (important fallback for trust in the tool).

* **Feature 4: Multi-Course Aggregation Dashboard**
  * **Assigned Member:** Diego Ordonez
  * **Description:** 
  Combines events across multiple uploaded syllabi into a single unified view, with smart prioritization (e.g., surfacing what's due soonest or weighted heaviest) rather than just a flat merged list.

* **Feature 5: Calendar Export & Sync Integration**
  * **Assigned Member:** Junjie 
  * **Description:** Builds the Google Calendar API integration and/or ``.ics`` file export, plus optional reminder/notification settings (email or push) so events sync into whatever calendar system the student already uses.

## Getting Started

### Requirements

- Node.js 20.6+ and npm
- A modern web browser

### Run the local app

1. Clone the repository:

   ```bash
   git clone https://github.com/botkii/csc47300-2026-fall-claude_warriors.git
   ```

2. Move into the project folder:

   ```bash
   cd csc47300-2026-fall-claude_warriors
   ```

3. Install the project dependency:

   ```bash
   npm install
   ```

4. Configure Supabase and Gemini as described below, then start the API and frontend in separate terminals:

   ```bash
   npm run api
   ```

   ```bash
   npm run dev
   ```

5. Open the local URL printed in the terminal, usually `http://localhost:5173`.

The browser loads the TypeScript files in `scripts/` through Vite. Sign in or create an account to see and manage that account's saved deadlines.

### Create a production build

To check that the project builds successfully:

```bash
npm run build
```

Press `Ctrl+C` in each terminal to stop the services.

### Configure accounts, database, and syllabus extraction

The app uses Supabase Auth and Postgres to keep each account's profile and events separate. Gemini extraction runs through the Node API so the Gemini key is never sent to the browser.

1. Create a Supabase project and copy `.env.example` to `.env`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` using the project's URL and public anon/publishable key. Never put a Supabase service-role key in the frontend or in a `VITE_` variable.
3. Run [`supabase/schema.sql`](./supabase/schema.sql) in the Supabase SQL Editor. It creates account profiles, events, and row-level security policies.
4. In Supabase Auth URL configuration, allow the local app URL (`http://localhost:5173`) and your deployed app URL if applicable.
5. Set `GEMINI_API_KEY` in `.env` to enable syllabus extraction. `GEMINI_MODEL` and `API_PORT` are optional.
6. Start `npm run api` and `npm run dev` in separate terminals, then open the Vite URL. Email confirmation may be required depending on your Supabase Auth settings.

Manual deadlines and reviewed syllabus imports are saved to the signed-in account. Sign in from another account to see a separate calendar. See [AI extraction setup](./docs/ai-extraction/README.md) for supported syllabus formats and troubleshooting.
