"""Writes the morning messages, each in the time zone of the person's city."""

import asyncio
import logging
from datetime import timedelta

from aiogram.exceptions import TelegramAPIError, TelegramForbiddenError

from rules import forecast_text, morning_state
from weather import WeatherError, city_now

CHECK_SECONDS = 15
RETRY = timedelta(minutes=5)


class Mornings:
    def __init__(self, bot, storage, weather, now_in=city_now):
        self.bot = bot
        self.storage = storage
        self.weather = weather
        self.now_in = now_in
        self.retry_at = {}  # (person, city, time, day) -> when to try again

    async def run(self):
        while True:
            try:
                await self.check_everyone()
            except Exception:
                logging.exception("Morning check failed, the bot goes on")
            await asyncio.sleep(CHECK_SECONDS)

    async def check_everyone(self):
        no_answer = set()  # Do not ask again for a city that just failed.
        for row in self.storage.active():
            try:
                await self.check_one(row, no_answer)
            except Exception:
                logging.exception("Morning message failed for one person")

    async def check_one(self, row, no_answer):
        now = self.now_in(row["city"])
        today = now.date().isoformat()
        state = morning_state(now, row["time"], row["done_day"])
        key = (row["user_id"], row["city"], row["time"], today)

        if state == "late":
            tried = self.retry_at.pop(key, None)
            if tried and self.is_same(row):
                await self.send(row, "Sorry, I could not get the real weather this morning. "
                                     "I will write again tomorrow.")
            self.storage.mark_done(row, today)
            return
        if state != "due" or (key in self.retry_at and now < self.retry_at[key]):
            return

        try:
            if row["city"] in no_answer:
                raise WeatherError(row["city"])
            hours = await self.weather.get_day(row["city"], now.date())
        except WeatherError as error:
            logging.warning("No weather, next try in 5 minutes: %s", error)
            no_answer.add(row["city"])
            self.retry_at[key] = now + RETRY
            return

        # The person may have pressed Stop or changed the city while we waited.
        if not self.is_same(row):
            return
        text = forecast_text(row["city"], now.date(), hours, now.hour, "Good morning!")
        if await self.send(row, text):
            self.retry_at.pop(key, None)
            self.storage.mark_done(row, today)
        else:
            self.retry_at[key] = now + RETRY

    def is_same(self, row):
        current = self.storage.get(row["user_id"])
        return current is not None and tuple(current) == tuple(row)

    async def send(self, row, text):
        """Return False if Telegram did not take the message."""
        try:
            await self.bot.send_message(row["user_id"], text)
        except TelegramForbiddenError:
            self.storage.stop(row["user_id"])  # The person blocked the bot.
        except TelegramAPIError as error:
            logging.warning("Telegram did not take a morning message: %s", type(error).__name__)
            return False
        return True
