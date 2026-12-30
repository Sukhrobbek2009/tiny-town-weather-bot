"""Tests for the rules. They need no internet, no token and no Telegram."""

import json
import re
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path
from zoneinfo import available_timezones

import pytest

import rules

PROJECT = Path(__file__).parent.parent
DAY = date(2026, 12, 28)


# ---------- Helpers ----------

def choice(**changes):
    """The JSON the page sends, with some values changed."""
    return json.dumps({"number": 1, "city": "Tashkent", "time": "07:00", **changes})


def at(clock, day=28):
    hour, minute = map(int, clock.split(":"))
    return datetime(2026, 12, day, hour, minute)


def answer(**changes):
    """An Open-Meteo answer for two calm, clear days at 20 °C."""
    hourly = {
        "time": [f"2026-12-{28 + i // 24}T{i % 24:02d}:00" for i in range(48)],
        "temperature_2m": [20.0] * 48,
        "weather_code": [0] * 48,
        "wind_speed_10m": [3.0] * 48,
        "is_day": [1 if 7 <= i % 24 < 18 else 0 for i in range(48)],
    }
    hourly.update(changes)
    return {"hourly": hourly}


def with_values(start, values):
    """48 values: start everywhere, except the hours in the dictionary."""
    return [values.get(i, start) for i in range(48)]


def message(start=7, **changes):
    hours = rules.read_day(answer(**changes), DAY)
    return rules.forecast_text("Tashkent", DAY, hours, start, "Good morning!")


# ---------- Setup ----------

def test_rules_do_not_import_aiogram():
    code = "import sys, rules; sys.exit('aiogram' in sys.modules)"
    assert subprocess.run([sys.executable, "-c", code], cwd=PROJECT).returncode == 0


def test_good_page_address():
    assert rules.check_webapp_url(" https://name.github.io/town/ ") == "https://name.github.io/town/"


@pytest.mark.parametrize("url", [None, "", "http://name.github.io", "name.github.io", "https://", "https:///town"])
def test_bad_page_address(url):
    with pytest.raises(ValueError):
        rules.check_webapp_url(url)


# ---------- What the page sends ----------

def test_plain_text_comes_back():
    assert not rules.is_choice("Hello from Tiny Town!")
    assert rules.make_reply("Hello from Tiny Town!") == "Hello from Tiny Town!"


@pytest.mark.parametrize("text", [None, "", "   "])
def test_empty_text_gets_a_real_answer(text):
    assert not rules.is_choice(text)
    assert rules.make_reply(text).strip()


def test_long_text_is_cut():
    assert len(rules.make_reply("x" * 5000)) == rules.MAX_MESSAGE


@pytest.mark.parametrize("city", rules.CITIES)
@pytest.mark.parametrize("time", rules.TIMES)
def test_every_allowed_choice(city, time):
    text = choice(city=city, time=time)
    assert rules.is_choice(text)
    assert rules.read_choice(text) == (city, time)


@pytest.mark.parametrize("text", [
    "{", "{}", "[]", "null", '{"a":' * 700,
    choice(number=2), choice(number="1"), choice(number=True), choice(number=1.0), choice(number=None),
    choice(city="Atlantis"), choice(city="tashkent"), choice(city=["Tashkent"]), choice(city=None),
    choice(time="09:00"), choice(time="7:00"), choice(time={}), choice(time=None),
])
def test_wrong_choices_are_refused(text):
    with pytest.raises(ValueError):
        rules.read_choice(text)


# ---------- When to write ----------

@pytest.mark.parametrize("clock, done_day, state", [
    ("06:59", None, "wait"),
    ("07:00", None, "due"),
    ("07:00", "2026-12-27", "due"),
    ("07:00", "2026-12-28", "done"),
    ("09:00", None, "due"),
    ("09:01", None, "late"),
    ("23:59", None, "late"),
])
def test_morning_state(clock, done_day, state):
    assert rules.morning_state(at(clock), "07:00", done_day) == state


@pytest.mark.parametrize("clock, done_day, day", [
    ("06:00", None, "today"),
    ("07:03", "2026-12-27", "today"),  # still trying to get the weather
    ("07:03", "2026-12-28", "tomorrow"),
    ("12:00", "2026-12-27", "tomorrow"),
])
def test_next_message(clock, done_day, day):
    assert rules.next_message(at(clock), "07:00", done_day) == day


# ---------- Weather words and clothes ----------

@pytest.mark.parametrize("codes, words", [
    ([0], "clear"), ([1, 2], "some clouds"), ([3], "cloudy"), ([45, 48], "fog"),
    ([51, 57, 61, 67, 80, 82], "rain"), ([71, 77, 85, 86], "snow"), ([95, 96, 99], "storm"),
    ([4, 50, 70, 100], "weather unknown"),
])
def test_weather_words(codes, words):
    assert {rules.weather_words(code) for code in codes} == {words}


@pytest.mark.parametrize("temperature, wind, words, is_day, clothes", [
    (22, 0, "clear", True, ["cap"]),
    (22, 0, "clear", False, []),
    (22, 0, "cloudy", True, []),
    (18, 0, "cloudy", True, []),
    (17.9, 0, "cloudy", True, ["jacket"]),
    (10, 0, "cloudy", True, ["jacket"]),
    (9.9, 0, "cloudy", True, ["coat", "scarf"]),
    (2.9, 0, "cloudy", True, ["coat", "scarf", "warm hat"]),
    (-0.1, 0, "cloudy", True, ["coat", "scarf", "warm hat", "boots"]),
    (5, 0, "snow", True, ["coat", "scarf", "warm hat", "boots"]),
    (20, 0, "rain", True, ["boots", "umbrella"]),
    (20, 0, "storm", True, ["boots", "umbrella"]),
])
def test_dress(temperature, wind, words, is_day, clothes):
    assert rules.dress(temperature, wind, words, is_day) == clothes


def test_strong_wind_feels_colder():
    assert rules.feels_like(5, 40) < rules.feels_like(5, 10) < 5
    assert "jacket" in rules.dress(11, 0, "cloudy", True)
    assert "coat" in rules.dress(11, 45, "cloudy", True)


@pytest.mark.parametrize("words", ["rain", "storm"])
def test_no_umbrella_from_45(words):
    assert "umbrella" in rules.dress(20, 44, words, True)
    assert "umbrella" not in rules.dress(20, 45, words, True)


def test_never_two_coats_or_two_hats():
    cold = {"temperature": -5, "wind": 0, "words": "clear", "is_day": True}
    mild = {**cold, "temperature": 15}
    warm = {**cold, "temperature": 25}
    assert rules.dress_for_hours([warm, mild, cold]) == ["coat", "scarf", "warm hat", "boots"]


# ---------- Reading the forecast ----------

def test_read_day_takes_only_that_day():
    data = answer(temperature_2m=[1.0] * 24 + [9.0] * 24)
    assert {h["temperature"] for h in rules.read_day(data, DAY)} == {1.0}
    assert {h["temperature"] for h in rules.read_day(data, date(2026, 12, 29))} == {9.0}


@pytest.mark.parametrize("data", [
    None, [], {}, {"error": True}, {"hourly": None}, {"hourly": {}},
    answer(temperature_2m=[None] * 48),
    answer(temperature_2m=[float("nan")] * 48),
    answer(temperature_2m=["20"] * 48),
    answer(weather_code=[50] * 48),
    answer(wind_speed_10m=[3.0] * 5),
    answer(time=[None] * 48),
])
def test_incomplete_weather_is_never_used(data):
    with pytest.raises(ValueError):
        rules.read_day(data, DAY)


def test_missing_day_is_refused():
    with pytest.raises(ValueError):
        rules.read_day(answer(), date(2026, 12, 30))


# ---------- The message ----------

def test_lowest_and_highest_of_the_whole_day():
    text = message(temperature_2m=with_values(10.0, {3: -4.6, 14: 12.5, 30: 40.0}))
    assert "Lowest -5°C, highest 13°C." in text


def test_wet_times_are_joined():
    text = message(weather_code=with_values(3, {3: 61, 14: 61, 15: 80, 18: 61, 20: 71, 23: 95}))
    assert "Rain: 14:00–16:00, 18:00–19:00\n" in text
    assert "Snow: 20:00–21:00\n" in text
    assert "Storm: 23:00–24:00\n" in text


def test_dry_day():
    text = message()
    assert "No rain or snow expected after 07:00." in text
    assert "umbrella" not in text


def test_umbrella_and_strong_wind():
    rain = with_values(3, {14: 61, 16: 61})
    assert "Too windy for an umbrella around 14:00!" in message(weather_code=rain, wind_speed_10m=[50.0] * 48)
    mixed = message(weather_code=rain, wind_speed_10m=with_values(3.0, {16: 50.0}))
    assert "umbrella." in mixed and "Keep the umbrella closed around 16:00" in mixed


def test_late_evening_still_has_clothes():
    assert "Take for 23:00–24:00: nothing extra" in message(start=23)


# ---------- The page and the bot must agree ----------

def test_page_has_the_same_times_and_number():
    page = (PROJECT / "docs" / "index.html").read_text(encoding="utf-8")
    code = (PROJECT / "docs" / "app.js").read_text(encoding="utf-8")
    assert tuple(re.findall(r'data-time="([\d:]+)"', page)) == rules.TIMES
    assert f"const CHOICE_NUMBER = {rules.CHOICE_NUMBER};" in code


def test_every_city_can_be_used():
    rows = json.loads(rules.CITIES_FILE.read_text(encoding="utf-8"))
    names = [row[0] for row in rows["cities"]]
    assert len(names) == len(set(names)) > 900
    zones = available_timezones()
    for name, country, lat, lon, zone in rows["cities"]:
        assert country in rows["countries"] and zone in zones, name
        assert -90 <= lat <= 90 and -180 <= lon <= 180, name


def test_old_cities_keep_their_names():
    # People who chose these cities before must still get their messages.
    assert {"Tashkent", "Samarkand", "Nukus", "Istanbul", "London", "Tokyo"} <= set(rules.CITIES)


def test_cities_on_the_globe_exist():
    code = (PROJECT / "docs" / "app.js").read_text(encoding="utf-8")
    for name in ("WORLD", "FIRST_PLACES"):
        listed = re.findall(r'"([^"]+)"', re.search(rf"const {name} = \[(.*?)\]", code, re.S)[1])
        assert listed and set(listed) <= set(rules.CITIES)
