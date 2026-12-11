import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.main import (
    EnglishTranscriptUnavailable,
    app,
    extract_video_id,
    load_english_transcript,
)


class ExtractVideoIdTests(unittest.TestCase):
    def test_extracts_ids_from_supported_youtube_urls(self):
        urls = [
            "https://www.youtube.com/watch?v=Gfr50f6ZBvo",
            "https://youtu.be/Gfr50f6ZBvo?t=12",
            "https://youtube.com/shorts/Gfr50f6ZBvo",
            "https://www.youtube-nocookie.com/embed/Gfr50f6ZBvo",
        ]
        for url in urls:
            with self.subTest(url=url):
                self.assertEqual(extract_video_id(url), "Gfr50f6ZBvo")

    def test_rejects_non_youtube_and_malformed_urls(self):
        for url in ["https://example.com/watch?v=Gfr50f6ZBvo", "https://youtu.be/nope"]:
            with self.subTest(url=url):
                with self.assertRaises(ValueError):
                    extract_video_id(url)


class TranscriptTests(unittest.TestCase):
    def test_translates_an_available_caption_track_to_english(self):
        class MissingTrack(Exception):
            pass

        class TranslatableTrack:
            is_translatable = True

            def translate(self, language):
                self.language = language
                return self

            def fetch(self):
                return [SimpleNamespace(text="English caption text")]

        track = TranslatableTrack()

        class Tracks:
            def find_transcript(self, languages):
                raise MissingTrack()

            def __iter__(self):
                return iter([track])

        with patch("app.main.NoTranscriptFound", MissingTrack):
            with patch("app.main.YouTubeTranscriptApi") as api_type:
                api_type.return_value.list.return_value = Tracks()
                self.assertEqual(
                    load_english_transcript("Gfr50f6ZBvo"),
                    "English caption text",
                )
        self.assertEqual(track.language, "en")

    def test_reports_when_english_and_translatable_tracks_are_missing(self):
        class MissingTrack(Exception):
            pass

        class NoTracks:
            def find_transcript(self, languages):
                raise MissingTrack()

            def __iter__(self):
                return iter([])

        with patch("app.main.NoTranscriptFound", MissingTrack):
            with patch("app.main.YouTubeTranscriptApi") as api_type:
                api_type.return_value.list.return_value = NoTracks()
                with self.assertRaises(EnglishTranscriptUnavailable):
                    load_english_transcript("Gfr50f6ZBvo")


class VideoEndpointTests(unittest.TestCase):
    def test_returns_clear_error_when_english_transcript_is_unavailable(self):
        client = TestClient(app)
        with patch("app.main.os.getenv", return_value="configured"):
            with patch(
                "app.main.load_english_transcript",
                side_effect=EnglishTranscriptUnavailable,
            ):
                response = client.post(
                    "/api/videos",
                    json={"url": "https://youtu.be/Gfr50f6ZBvo"},
                )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(
            response.json()["detail"],
            "English transcript is not available for this video.",
        )


if __name__ == "__main__":
    unittest.main()
