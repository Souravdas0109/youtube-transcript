import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUp,
  Check,
  CircleHelp,
  Clock3,
  ExternalLink,
  LoaderCircle,
  MessageCircle,
  Play,
  Plus,
  Sparkles,
  Youtube,
} from "lucide-react";

type VideoSession = {
  session_id: string;
  video_id: string;
  chunk_count: number;
  transcript_length: number;
};

type Message = {
  role: "assistant" | "user";
  content: string;
  sources?: string[];
};

const suggestedQuestions = [
  "What is this video about?",
  "What are the key takeaways?",
  "Explain the main idea simply",
];

async function requestJson<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.detail ?? "Something went wrong. Please try again.");
  }
  return data as T;
}

function App() {
  const [url, setUrl] = useState("");
  const [session, setSession] = useState<VideoSession | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function handleVideoSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const video = await requestJson<VideoSession>("/api/videos", { url: url.trim() });
      setSession(video);
      setMessages([
        {
          role: "assistant",
          content:
            "Your video is ready. I’ve indexed its English transcript—ask me anything about what’s covered.",
        },
      ]);
      setQuestion("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't load this video.");
    } finally {
      setBusy(false);
    }
  }

  async function askQuestion(text = question) {
    const trimmed = text.trim();
    if (!trimmed || !session || busy) return;
    setQuestion("");
    setError("");
    setMessages((current) => [...current, { role: "user", content: trimmed }]);
    setBusy(true);
    try {
      const result = await requestJson<{ answer: string; sources: string[] }>("/api/chat", {
        session_id: session.session_id,
        question: trimmed,
      });
      setMessages((current) => [
        ...current,
        { role: "assistant", content: result.answer, sources: result.sources },
      ]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't get an answer.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function handleQuestionKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void askQuestion();
    }
  }

  function startOver() {
    setSession(null);
    setMessages([]);
    setUrl("");
    setQuestion("");
    setError("");
  }

  if (!session) {
    return (
      <main className="landing">
        <nav className="topbar">
          <a className="brand" href="/" aria-label="Frame home">
            <span className="brand-mark"><Play size={14} fill="currentColor" /></span>
            <span>frame<span className="brand-period">.</span></span>
          </a>
          <div className="topbar-note"><span className="status-dot" /> YOUR VIDEO, UNDERSTOOD</div>
          <a className="topbar-help" href="#how-it-works"><CircleHelp size={15} /> How it works</a>
        </nav>

        <section className="hero">
          <div className="hero-kicker"><Sparkles size={14} /> THE VIDEO KNOWLEDGE COMPANION</div>
          <h1>Every video has<br />a <span>deeper story.</span></h1>
          <p className="hero-copy">
            Drop in a YouTube link. Get a transcript-aware conversation that
            helps you find the ideas worth remembering.
          </p>

          <form className="video-form" onSubmit={handleVideoSubmit}>
            <Youtube className="url-icon" size={19} />
            <input
              aria-label="YouTube video URL"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="Paste a YouTube link to get started"
              required
              disabled={busy}
            />
            <button type="submit" className="analyze-button" disabled={busy || !url.trim()}>
              {busy ? <><LoaderCircle className="spin" size={16} /> Reading...</> : <>Analyze video <ArrowUp size={16} /></>}
            </button>
          </form>
          <div className="form-meta">
            <span><Check size={13} /> English captions required</span>
            <span className="meta-separator">·</span>
            <span>Usually ready in a few seconds</span>
          </div>
          {error && <div className="error-banner" role="alert">{error}</div>}

          <div className="hero-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="art-spark spark-a">✳</div>
            <div className="art-spark spark-b">✳</div>
            <div className="art-card card-back"><span>THE BIG IDEA</span><i /></div>
            <div className="art-card card-front">
              <span className="card-overline">IN THIS VIDEO</span>
              <strong>Ideas worth<br />holding onto.</strong>
              <div className="card-bottom"><span>TRANSCRIPT READY</span><span className="card-check"><Check size={12} /></span></div>
            </div>
            <div className="art-bubble"><MessageCircle size={16} /><span>So what does that mean?</span></div>
          </div>
        </section>

        <section className="how-section" id="how-it-works">
          <div className="section-heading">
            <span className="eyebrow">A LITTLE LESS SCRUBBING, A LOT MORE GETTING IT</span>
            <h2>From play button to <em>aha moment.</em></h2>
          </div>
          <div className="steps">
            <article className="step-card">
              <span className="step-number">01</span>
              <div className="step-icon"><Youtube size={20} /></div>
              <h3>Bring a video</h3>
              <p>Any public YouTube video with English captions is a good place to start.</p>
            </article>
            <article className="step-card">
              <span className="step-number">02</span>
              <div className="step-icon"><Sparkles size={19} /></div>
              <h3>We do the homework</h3>
              <p>We turn its transcript into a searchable map of the ideas inside.</p>
            </article>
            <article className="step-card">
              <span className="step-number">03</span>
              <div className="step-icon"><MessageCircle size={19} /></div>
              <h3>Ask the good questions</h3>
              <p>Get answers grounded in what was actually said—not just a guess.</p>
            </article>
          </div>
        </section>

        <footer className="landing-footer">
          <span className="brand footer-brand"><span className="brand-mark"><Play size={12} fill="currentColor" /></span>frame<span className="brand-period">.</span></span>
          <span>Made for curious minds.</span>
          <span>Answers from the transcript, always.</span>
        </footer>
      </main>
    );
  }

  const videoUrl = `https://www.youtube.com/watch?v=${session.video_id}`;
  return (
    <main className="workspace">
      <header className="workspace-topbar">
        <a className="brand" href="/" onClick={(event) => { event.preventDefault(); startOver(); }}>
          <span className="brand-mark"><Play size={14} fill="currentColor" /></span>
          <span>frame<span className="brand-period">.</span></span>
        </a>
        <div className="workspace-title">
          <span className="live-indicator" />
          <span>VIDEO CHAT</span>
          <span className="title-divider">/</span>
          <span className="video-title">YouTube video · {session.video_id}</span>
        </div>
        <button className="new-video-button" onClick={startOver}><Plus size={15} /> New video</button>
      </header>

      <div className="workspace-grid">
        <aside className="video-panel">
          <div className="panel-label"><span>THE VIDEO</span><a href={videoUrl} target="_blank" rel="noreferrer" aria-label="Open on YouTube"><ExternalLink size={14} /></a></div>
          <div className="video-frame">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${session.video_id}`}
              title="YouTube video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          </div>
          <div className="video-info">
            <div className="video-info-icon"><Play size={15} fill="currentColor" /></div>
            <div><strong>English transcript indexed</strong><span>Ready for your questions</span></div>
            <Check className="info-check" size={16} />
          </div>
          <div className="transcript-stats">
            <div><span className="stat-label"><Clock3 size={13} /> TRANSCRIPT</span><strong>{session.transcript_length.toLocaleString()} <small>characters</small></strong></div>
            <div><span className="stat-label"><Sparkles size={13} /> SEARCHABLE</span><strong>{session.chunk_count} <small>passages</small></strong></div>
          </div>
          <div className="video-note"><Sparkles size={14} /><span>Answers are grounded in the words from this video.</span></div>
        </aside>

        <section className="chat-panel" aria-label="Chat about this video">
          <div className="chat-heading">
            <div><span className="eyebrow">YOUR VIDEO, DECODED</span><h1>Ask away<span>.</span></h1></div>
            <div className="ai-badge"><span className="ai-dot" /> TRANSCRIPT-AWARE</div>
          </div>

          <div className="messages" aria-live="polite">
            {messages.map((message, index) => (
              <article className={`message message-${message.role}`} key={`${index}-${message.role}`}>
                {message.role === "assistant" && <div className="assistant-avatar"><Sparkles size={15} /></div>}
                <div className="message-body">
                  <span className="message-author">{message.role === "assistant" ? "FRAME" : "YOU"}</span>
                  <p>{message.content}</p>
                  {message.sources && message.sources.length > 0 && (
                    <details className="source-details">
                      <summary><ArrowDownLeft size={13} /> From the transcript · {message.sources.length} passages</summary>
                      <div className="source-list">
                        {message.sources.map((source, sourceIndex) => <blockquote key={sourceIndex}>{source}</blockquote>)}
                      </div>
                    </details>
                  )}
                </div>
              </article>
            ))}
            {busy && (
              <article className="message message-assistant">
                <div className="assistant-avatar"><Sparkles size={15} /></div>
                <div className="message-body"><span className="message-author">FRAME</span><div className="typing-indicator"><i /><i /><i /></div></div>
              </article>
            )}
            {messages.length === 1 && !busy && (
              <div className="suggestions">
                <span className="suggestion-label">A FEW PLACES TO START</span>
                {suggestedQuestions.map((suggestion) => (
                  <button key={suggestion} onClick={() => void askQuestion(suggestion)}>{suggestion}<ArrowUp size={14} /></button>
                ))}
              </div>
            )}
            {error && <div className="error-banner chat-error" role="alert">{error}</div>}
            <div ref={messagesEndRef} />
          </div>

          <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void askQuestion(); }}>
            <textarea
              ref={inputRef}
              aria-label="Ask a question about this video"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={handleQuestionKeyDown}
              placeholder="Ask something about the video..."
              rows={1}
              disabled={busy}
            />
            <button type="submit" disabled={!question.trim() || busy} aria-label="Send question">
              {busy ? <LoaderCircle className="spin" size={17} /> : <ArrowUp size={18} />}
            </button>
            <div className="composer-hint">AI can make mistakes. Check the transcript passages.</div>
          </form>
        </section>
      </div>
      <button className="back-home" onClick={startOver}><ArrowLeft size={14} /> Back to videos</button>
    </main>
  );
}

export default App;
