"""The app's rules. This file must not import aiogram, so it is easy to test."""

import json
import math
from urllib.parse import urlsplit

MAX_MESSAGE = 4096  # Telegram does not accept longer messages.
CHOICE_NUMBER = 1   # The number the page sends, so the bot can spot an old page.
LATE_MINUTES = 120  # After this many minutes it is too late for a morning message.
EVENING = 21        # Clothes are chosen for the hours until 21:00.

# The bot accepts only these cities and times. The page has the same ones.
CITIES = {
    "Tashkent": {"lat": 41.30, "lon": 69.24, "zone": "Asia/Tashkent"},
    "Samarkand": {"lat": 39.65, "lon": 66.96, "zone": "Asia/Samarkand"},
    "Nukus": {"lat": 42.46, "lon": 59.60, "zone": "Asia/Samarkand"},
    "Istanbul": {"lat": 41.01, "lon": 28.98, "zone": "Europe/Istanbul"},
    "London": {"lat": 51.51, "lon": -0.13, "zone": "Europe/London"},
    "Tokyo": {"lat": 35.68, "lon": 139.69, "zone": "Asia/Tokyo"},
}
TIMES = ("06:30", "07:00", "07:30", "08:00")


def check_webapp_url(url):
    """Return the page address, or raise ValueError if it is not https."""
    url = (url or "").strip()
    if not url.startswith("https://"):
        raise ValueError("WEBAPP_URL in .env must start with https://")
    if not urlsplit(url).hostname:
        raise ValueError("WEBAPP_URL in .env has no website name after https://")
    return url


# ---------- What the page sends ----------

def make_reply(text):
    """Decide what the bot answers when the page sends some text."""
    if not text or not text.strip():
        return "The page sent an empty message. Please try again."
    return text[:MAX_MESSAGE]


def is_choice(text):
    """True if the page sent JSON with a choice, not a plain text."""
    return (text or "").lstrip().startswith("{")


def read_choice(text):
    """Return (city, time), or raise ValueError if anything is not allowed."""
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        raise ValueError("not JSON") from None
    if not isinstance(data, dict):
        raise ValueError("not a choice")
    number, city, time = data.get("number"), data.get("city"), data.get("time")
    if type(number) is not int or number != CHOICE_NUMBER:
        raise ValueError("wrong number")
    if not isinstance(city, str) or city not in CITIES:
        raise ValueError("unknown city")
    if not isinstance(time, str) or time not in TIMES:
        raise ValueError("unknown time")
    return city, time


# ---------- When to write ----------

def minutes_after(now, time):
    """Minutes from the chosen time until now. Below 0 means it is still early."""
    hour, minute = time.split(":")
    return now.hour * 60 + now.minute - int(hour) * 60 - int(minute)


def morning_state(now, time, done_day):
    """Return "wait", "due", "late" or "done". now is the local time in the city."""
    if done_day == now.date().isoformat():
        return "done"
    minutes = minutes_after(now, time)
    if minutes < 0:
        return "wait"
    return "due" if minutes <= LATE_MINUTES else "late"


def next_message(now, time, done_day):
    """Return "today" or "tomorrow": when the next morning message comes."""
    return "today" if morning_state(now, time, done_day) in ("wait", "due") else "tomorrow"


# ---------- Weather and clothes: the same rules as docs/index.html ----------

def round_half_up(value):
    """Round like the page does. Python's own round() turns 2.5 into 2."""
    return math.floor(value + 0.5)


def weather_words(code):
    if code == 0:
        return "clear"
    if code in (1, 2):
        return "some clouds"
    if code == 3:
        return "cloudy"
    if code in (45, 48):
        return "fog"
    if 51 <= code <= 67 or 80 <= code <= 82:
        return "rain"
    if 71 <= code <= 77 or code in (85, 86):
        return "snow"
    if 95 <= code <= 99:
        return "storm"
    return "weather unknown"


def feels_like(temperature, wind):
    if wind < 5:
        return temperature
    w = wind ** 0.16
    return min(temperature, 13.12 + 0.6215 * temperature - 11.37 * w + 0.3965 * temperature * w)


def dress(temperature, wind, words, is_day):
    """Decide the clothes for one hour. If you change this, change the page too."""
    clothes = []
    feels = feels_like(temperature, wind)
    wet = words in ("rain", "storm")
    snowy = words == "snow"
    sunny = is_day and words in ("clear", "some clouds")

    if feels < 10:
        clothes.append("coat")
    elif feels < 18:
        clothes.append("jacket")
    if feels < 10:
        clothes.append("scarf")
    if feels < 3 or snowy:
        clothes.append("warm hat")
    elif feels >= 20 and sunny:
        clothes.append("cap")
    if feels < 0 or wet or snowy:
        clothes.append("boots")
    if wet and wind < 45:
        clothes.append("umbrella")
    return clothes


def dress_for_hours(hours):
    """Join the clothes of many hours: the warmest coat and hat win."""
    needed = set()
    for hour in hours:
        needed.update(dress(hour["temperature"], hour["wind"], hour["words"], hour["is_day"]))
    if "coat" in needed:
        needed.discard("jacket")
    if "warm hat" in needed:
        needed.discard("cap")
    order = ("coat", "jacket", "scarf", "warm hat", "cap", "boots", "umbrella")
    return [name for name in order if name in needed]


# ---------- Reading the forecast ----------

def read_day(answer, day):
    """Return the hours of one day from an Open-Meteo answer.

    Raises ValueError if anything is missing, so the bot never guesses weather.
    """
    names = ("temperature_2m", "weather_code", "wind_speed_10m", "is_day")
    try:
        hourly = answer["hourly"]
        rows = list(zip(hourly["time"], *(hourly[name] for name in names), strict=True))
        rows = [row for row in rows if row[0].startswith(day.isoformat() + "T")]
        hours = []
        for time, *values in rows:
            if any(type(value) not in (int, float) or not math.isfinite(value) for value in values):
                raise ValueError("a value is missing")
            temperature, code, wind, is_day = values
            words = weather_words(code)
            if words == "weather unknown":
                raise ValueError("unknown weather code")
            hours.append({
                "hour": int(time[11:13]), "temperature": temperature, "words": words,
                "wind": round_half_up(wind), "is_day": is_day == 1,
            })
    except (KeyError, TypeError, AttributeError) as error:
        raise ValueError("the answer has the wrong shape") from error
    if len(hours) < 23:  # A day has 23 hours when the clocks change.
        raise ValueError("hours are missing")
    return hours


# ---------- The message ----------

def clock(hour):
    return f"{hour:02d}:00"


def wet_times(hours):
    """Return lines such as "Rain: 14:00–17:00, 20:00–21:00"."""
    lines = []
    for words in ("rain", "snow", "storm"):
        spans = []
        for hour in (h["hour"] for h in hours if h["words"] == words):
            if spans and spans[-1][1] == hour:
                spans[-1][1] = hour + 1
            else:
                spans.append([hour, hour + 1])
        if spans:
            times = ", ".join(f"{clock(start)}–{clock(end)}" for start, end in spans)
            lines.append(f"{words.capitalize()}: {times}")
    return lines


def forecast_text(city, day, hours, start, title):
    """Write the message. start is the first hour that still matters."""
    temperatures = [round_half_up(h["temperature"]) for h in hours]
    ahead = [h for h in hours if h["hour"] >= start]
    end = EVENING if start < EVENING else 24
    outside = [h for h in ahead if h["hour"] < end]
    clothes = dress_for_hours(outside)
    windy = [h for h in outside if h["words"] in ("rain", "storm") and h["wind"] >= 45]

    lines = [
        f"{title} {city}, {day:%A} {day.day} {day:%B}",
        f"Lowest {min(temperatures)}°C, highest {max(temperatures)}°C.",
        *(wet_times(ahead) or [f"No rain or snow expected after {clock(start)}."]),
        f"Take for {clock(start)}–{clock(end)}: "
        + (", ".join(clothes) if clothes else "nothing extra, a T-shirt and trousers are enough") + ".",
    ]
    if windy:
        when = clock(windy[0]["hour"])
        if "umbrella" in clothes:
            lines.append(f"Keep the umbrella closed around {when}, the wind is too strong!")
        else:
            lines.append(f"Too windy for an umbrella around {when}!")
    lines.append("Weather data by Open-Meteo.com")
    return "\n".join(lines)
