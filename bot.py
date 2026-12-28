import asyncio
import logging
import os
from datetime import timedelta
from pathlib import Path

from aiogram import Bot, Dispatcher, F
from aiogram.exceptions import TelegramAPIError, TelegramBadRequest, TelegramUnauthorizedError
from aiogram.filters import CommandStart
from aiogram.types import CallbackQuery, KeyboardButton, Message, ReplyKeyboardMarkup, WebAppInfo
from aiogram.utils.token import TokenValidationError
from dotenv import load_dotenv

from mornings import Mornings
from rules import (
    check_webapp_url, forecast_text, is_choice, make_reply, minutes_after, next_message,
    read_choice,
)
from storage import Storage
from weather import Weather, WeatherError, city_now

DATABASE = Path(__file__).with_name("bot.db")
RETRY_SECONDS = 5 * 60

dp = Dispatcher()
waiting = {}  # (person, "Today" or "Tomorrow") -> the task that is getting the weather


def make_keyboard(webapp_url):
    # sendData only works when the page is opened from a reply keyboard button.
    open_page = KeyboardButton(text="🏘 Open my town", web_app=WebAppInfo(url=webapp_url))
    others = [KeyboardButton(text=text) for text in ("Today", "Tomorrow", "Stop")]
    return ReplyKeyboardMarkup(keyboard=[[open_page], others], resize_keyboard=True)


# Telegram only allows web_app buttons in private chats.
@dp.message(CommandStart(), F.chat.type == "private")
async def start(message: Message, webapp_url: str):
    await message.answer(
        "Hi! Press the button below to open the page. "
        "There you can choose a city and a time for my morning message.",
        reply_markup=make_keyboard(webapp_url))


# This runs when the page calls Telegram.WebApp.sendData.
@dp.message(F.web_app_data, F.chat.type == "private")
async def page_data(message: Message, storage: Storage, webapp_url: str):
    text = message.web_app_data.data
    if not is_choice(text):
        await message.answer(make_reply(text))
        return
    try:
        city, time = read_choice(text)
    except ValueError:
        await message.answer("I can't use this choice. Please close the page, open it again and choose there.")
        return

    user_id = message.from_user.id
    now = city_now(city)
    today = now.date().isoformat()
    old = storage.get(user_id)
    if not (old and old["active"] and old["city"] == city and old["time"] == time):
        # If the time has already passed today, start tomorrow.
        storage.save(user_id, city, time, today if minutes_after(now, time) >= 0 else None)
    first = next_message(now, time, storage.get(user_id)["done_day"])
    await message.answer(
        f"Saved! I will write to you every day at {time}, {city} time. The next message comes {first}.",
        reply_markup=make_keyboard(webapp_url))


@dp.message(F.text.in_({"Today", "Tomorrow"}), F.chat.type == "private")
async def ask_weather(message: Message, storage: Storage, weather: Weather):
    row = storage.get(message.from_user.id)
    if row is None:
        await message.answer("First open the page, choose a city and a time, and press the big button there. "
                             "If you don't see the page button, send /start.")
        return
    key = (message.from_user.id, message.text)
    if key in waiting:  # A double tap, or we are already waiting to try again.
        await message.answer("I am already getting this weather for you. One moment, please.")
        return
    waiting[key] = asyncio.create_task(answer_weather(message, row, weather))
    waiting[key].add_done_callback(lambda task: waiting.pop(key, None))


async def answer_weather(message, row, weather):
    city = row["city"]
    now = city_now(city)
    if message.text == "Today":
        day, start = now.date(), now.hour
    else:
        day, start = now.date() + timedelta(days=1), int(row["time"][:2])
    try:
        try:
            hours = await weather.get_day(city, day)
        except WeatherError as error:
            logging.warning("No weather, next try in 5 minutes: %s", error)
            await message.answer("The weather service does not answer. I will try again in 5 minutes.")
            await asyncio.sleep(RETRY_SECONDS)
            hours = await weather.get_day(city, day)
        await message.answer(forecast_text(city, day, hours, start, message.text + " in"))
    except WeatherError:
        await message.answer("The weather service still does not answer. Please press the button again later.")
    except TelegramAPIError as error:
        logging.warning("Telegram did not take an answer: %s", type(error).__name__)


@dp.message(F.text == "Stop", F.chat.type == "private")
async def stop(message: Message, storage: Storage):
    user_id = message.from_user.id
    for name in ("Today", "Tomorrow"):
        if (user_id, name) in waiting:
            waiting[(user_id, name)].cancel()
    if storage.stop(user_id):
        await message.answer("Stopped. I will not write in the morning. "
                             "To start again, open the page and press the big button.")
    else:
        await message.answer("Morning messages are already off.")


# Any other text in a private chat. Group chats are ignored.
@dp.message(F.text, F.chat.type == "private")
async def other_text(message: Message):
    await message.answer("Send /start to get the buttons.")


# A button under a message that this bot does not know, for example an old one.
@dp.callback_query()
async def old_button(query: CallbackQuery):
    try:
        await query.answer("This button is old. Send /start.")
    except TelegramBadRequest:
        pass  # The tap is too old for Telegram to accept an answer.


async def main():
    load_dotenv()
    token = (os.getenv("BOT_TOKEN") or "").strip()
    if not token:
        raise SystemExit("BOT_TOKEN is missing. Add it to your .env file.")
    try:
        webapp_url = check_webapp_url(os.getenv("WEBAPP_URL"))
    except ValueError as error:
        raise SystemExit(str(error))

    wrong_token = "BOT_TOKEN in .env is wrong. Copy it again from @BotFather."
    try:
        bot = Bot(token=token)
    except TokenValidationError:
        raise SystemExit(wrong_token) from None
    storage = Storage(DATABASE)
    weather = Weather()
    mornings = asyncio.create_task(Mornings(bot, storage, weather).run())
    try:
        # aiogram passes these values to every handler that asks for them.
        await dp.start_polling(bot, webapp_url=webapp_url, storage=storage, weather=weather)
    except TelegramUnauthorizedError:
        raise SystemExit(wrong_token) from None
    finally:
        mornings.cancel()
        for task in waiting.values():
            task.cancel()
        await asyncio.gather(mornings, *waiting.values(), return_exceptions=True)
        storage.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("Bot stopped.")
