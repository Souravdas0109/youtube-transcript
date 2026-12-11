# Frame — Chat with a YouTube video

Paste a YouTube URL to fetch its English captions, build a transcript search index, and ask questions answered from the transcript.

## Requirements

- Python 3.10+
- Node.js 20+
- An OpenAI API key with access to `text-embedding-3-small` and `gpt-4o-mini`
- A public YouTube video with English captions, or captions that YouTube can translate into English

## Run locally

1. In `backend`, create a `.env` file from `.env.example` and set `OPENAI_API_KEY` to your own key.
2. Install and start the API:

   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install -r requirements.txt
   uvicorn app.main:app --reload
   ```

3. In a second terminal, start the UI:

   ```powershell
   cd frontend
   npm install
   npm run dev
   ```

4. Open the Vite URL shown in the terminal (usually `http://localhost:5173`).

The backend keeps video sessions in memory. Restarting it clears the indexed videos and their chats. The API is available at `http://localhost:8000`, with interactive docs at `/docs`.

## Tests and build

```powershell
cd backend
python -m unittest discover -s tests
```

```powershell
cd frontend
npm run build
```

## API

- `POST /api/videos` with `{"url":"https://www.youtube.com/watch?v=..."}` fetches an English transcript and builds the FAISS index.
- `POST /api/chat` with `{"session_id":"...","question":"..."}` answers from retrieved transcript passages and returns those passages as sources.
- `GET /api/health` reports service health and whether an OpenAI key is configured.

If a video has neither an English transcript nor captions that can be translated to English, the API responds that the English transcript is not available.
