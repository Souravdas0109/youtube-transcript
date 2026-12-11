import logging
import os
import re
from dataclasses import dataclass
from urllib.parse import parse_qs, urlparse
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from youtube_transcript_api import (
    NoTranscriptFound,
    NotTranslatable,
    TranscriptsDisabled,
    TranslationLanguageNotAvailable,
    YouTubeTranscriptApi,
)
from langchain_community.vectorstores import FAISS
from langchain_core.documents import Document
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import PromptTemplate
from langchain_core.runnables import (
    Runnable,
    RunnableLambda,
    RunnableParallel,
    RunnablePassthrough,
)
from langchain_openai import ChatOpenAI, OpenAIEmbeddings
from langchain_text_splitters import RecursiveCharacterTextSplitter

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

VIDEO_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{11}$")
PROMPT = PromptTemplate(
    template=(
        "You are a helpful assistant answering questions about a YouTube video. "
        "Answer only from the provided transcript context. If the context does not "
        "contain the answer, say you don't know based on this transcript.\n\n"
        "Transcript context:\n{context}\n\nQuestion: {question}"
    ),
    input_variables=["context", "question"],
)


class VideoRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)


class ChatRequest(BaseModel):
    session_id: str
    question: str = Field(min_length=1, max_length=2000)


class EnglishTranscriptUnavailable(Exception):
    pass


@dataclass
class VideoSession:
    video_id: str
    chain: Runnable


sessions: dict[str, VideoSession] = {}
app = FastAPI(title="YouTube Transcript RAG", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def extract_video_id(url: str) -> str:
    parsed = urlparse(url.strip())
    host = parsed.hostname.lower() if parsed.hostname else ""
    allowed_hosts = {
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtu.be",
        "www.youtube-nocookie.com",
    }
    if parsed.scheme not in {"http", "https"} or host not in allowed_hosts:
        raise ValueError("Enter a valid YouTube video URL.")

    video_id = ""
    if host == "youtu.be":
        video_id = parsed.path.strip("/").split("/")[0]
    elif parsed.path == "/watch":
        video_id = parse_qs(parsed.query).get("v", [""])[0]
    else:
        match = re.match(r"^/(?:embed|shorts|live)/([^/?]+)", parsed.path)
        if match:
            video_id = match.group(1)

    if not VIDEO_ID_PATTERN.fullmatch(video_id):
        raise ValueError("That URL doesn't contain a valid YouTube video ID.")
    return video_id


def load_english_transcript(video_id: str) -> str:
    api = YouTubeTranscriptApi()
    try:
        transcript_list = api.list(video_id)
    except TranscriptsDisabled as exc:
        raise EnglishTranscriptUnavailable from exc

    try:
        english_transcript = transcript_list.find_transcript(["en"])
        chunks = english_transcript.fetch()
    except NoTranscriptFound:
        chunks = None

    if chunks is None:
        for transcript in transcript_list:
            if transcript.is_translatable:
                try:
                    chunks = transcript.translate("en").fetch()
                    break
                except (
                    NoTranscriptFound,
                    NotTranslatable,
                    TranslationLanguageNotAvailable,
                ):
                    continue

    if not chunks:
        raise EnglishTranscriptUnavailable

    text = " ".join(chunk.text for chunk in chunks).strip()
    if not text:
        raise EnglishTranscriptUnavailable
    return text


def format_documents(documents: list[Document]) -> str:
    return "\n\n".join(document.page_content for document in documents)


@app.get("/api/health")
def health() -> dict[str, str | bool]:
    return {"status": "ok", "openai_configured": bool(os.getenv("OPENAI_API_KEY"))}


@app.post("/api/videos")
def create_video_session(request: VideoRequest) -> dict[str, str | int]:
    try:
        video_id = extract_video_id(request.url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    if not os.getenv("OPENAI_API_KEY"):
        raise HTTPException(
            status_code=503,
            detail="The server is missing OPENAI_API_KEY. Add it to backend/.env and restart.",
        )

    try:
        transcript = load_english_transcript(video_id)
    except EnglishTranscriptUnavailable as exc:
        raise HTTPException(
            status_code=422,
            detail="English transcript is not available for this video.",
        ) from exc
    except Exception as exc:
        logger.exception("Could not retrieve transcript for video %s", video_id)
        raise HTTPException(
            status_code=502,
            detail="Couldn't load this video's captions. Check that the video is public and try again.",
        ) from exc

    splitter = RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)
    documents = splitter.create_documents([transcript])
    try:
        embeddings = OpenAIEmbeddings(model="text-embedding-3-small")
        vector_store = FAISS.from_documents(documents, embeddings)
        retriever = vector_store.as_retriever(
            search_type="similarity", search_kwargs={"k": 4}
        )
        llm = ChatOpenAI(model="gpt-4o-mini", temperature=0.2)
        retrieval_chain = RunnableParallel(
            {
                "context": retriever | RunnableLambda(format_documents),
                "question": RunnablePassthrough(),
            }
        )
        answer_chain = retrieval_chain | RunnableParallel(
            {
                "answer": PROMPT | llm | StrOutputParser(),
                "context": RunnableLambda(lambda value: value["context"]),
            }
        )
    except Exception as exc:
        logger.exception("Could not prepare RAG index for video %s", video_id)
        raise HTTPException(
            status_code=502,
            detail="Couldn't prepare this video for questions. Check the OpenAI API key and try again.",
        ) from exc

    session_id = str(uuid4())
    sessions[session_id] = VideoSession(video_id=video_id, chain=answer_chain)
    return {
        "session_id": session_id,
        "video_id": video_id,
        "chunk_count": len(documents),
        "transcript_length": len(transcript),
    }


@app.post("/api/chat")
def chat(request: ChatRequest) -> dict[str, str | list[str]]:
    session = sessions.get(request.session_id)
    if session is None:
        raise HTTPException(
            status_code=404,
            detail="This video session has expired. Add the video again to start a new chat.",
        )

    try:
        result = session.chain.invoke(request.question.strip())
    except Exception as exc:
        logger.exception("Chat request failed for video %s", session.video_id)
        raise HTTPException(
            status_code=502,
            detail="Couldn't generate an answer right now. Check the OpenAI API key and try again.",
        ) from exc

    sources = [
        source.strip()
        for source in result["context"].split("\n\n")
        if source.strip()
    ]
    return {"answer": result["answer"], "sources": sources}
