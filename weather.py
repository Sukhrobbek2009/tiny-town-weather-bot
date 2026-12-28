"""Loads the real weather from Open-Meteo. It never invents anything."""

import ssl
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import aiohttp
import certifi

from rules import CITIES, read_day

URL = "https://api.open-meteo.com/v1/forecast"
KEEP = timedelta(minutes=10)  # Use the same answer again for 10 minutes.


class WeatherError(Exception):
    """The weather service did not give a complete answer."""


def city_now(city):
    return datetime.now(ZoneInfo(CITIES[city]["zone"]))


class Weather:
    def __init__(self):
        self.saved = {}  # city -> (when we loaded it, the answer)

    async def get_day(self, city, day):
        """Return the hours of a day, or raise WeatherError."""
        now = city_now(city)
        if city in self.saved:
            loaded, answer = self.saved[city]
            wanted = (now.date(), now.date() + timedelta(days=1))
            if now - loaded < KEEP and now.date() == loaded.date() and day in wanted:
                return read_day(answer, day)
        try:
            answer = await self.load(city)
            # Check both days, so only a complete answer is ever saved.
            read_day(answer, now.date())
            read_day(answer, now.date() + timedelta(days=1))
            hours = read_day(answer, day)
        except (aiohttp.ClientError, TimeoutError, OSError, ValueError) as error:
            raise WeatherError(f"{city}: {type(error).__name__}: {error}") from error
        self.saved[city] = (now, answer)
        return hours

    async def load(self, city):
        params = {
            "latitude": CITIES[city]["lat"],
            "longitude": CITIES[city]["lon"],
            "timezone": "auto",
            "forecast_days": 2,
            "hourly": "temperature_2m,precipitation,weather_code,wind_speed_10m,cloud_cover,is_day",
        }
        connector = aiohttp.TCPConnector(ssl=ssl.create_default_context(cafile=certifi.where()))
        timeout = aiohttp.ClientTimeout(total=15)
        async with aiohttp.ClientSession(connector=connector, timeout=timeout) as session:
            async with session.get(URL, params=params) as response:
                response.raise_for_status()
                return await response.json()
