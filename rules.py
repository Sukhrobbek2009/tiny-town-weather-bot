"""The app's rules. This file must not import aiogram, so it is easy to test."""

MAX_MESSAGE = 4096  # Telegram does not accept longer messages.


def check_webapp_url(url):
    """Return the page address, or raise ValueError if it is not https."""
    url = (url or "").strip()
    if not url.startswith("https://"):
        raise ValueError("WEBAPP_URL in .env must start with https://")
    return url


def make_reply(text):
    """Decide what the bot answers when the page sends some text."""
    if not text or not text.strip():
        return "The page sent an empty message. Please try again."
    return text[:MAX_MESSAGE]
