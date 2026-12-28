import asyncio
import logging
import os

from aiogram import Bot, Dispatcher, F
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import CommandStart
from aiogram.types import CallbackQuery, KeyboardButton, Message, ReplyKeyboardMarkup, WebAppInfo
from dotenv import load_dotenv

from rules import check_webapp_url, make_reply

dp = Dispatcher()


# Telegram only allows web_app buttons in private chats.
@dp.message(CommandStart(), F.chat.type == "private")
async def start(message: Message, webapp_url: str):
    # sendData only works when the page is opened from a reply keyboard button.
    button = KeyboardButton(text="🏘 Open my town", web_app=WebAppInfo(url=webapp_url))
    keyboard = ReplyKeyboardMarkup(keyboard=[[button]], resize_keyboard=True)
    await message.answer("Hi! Press the button below to open the page.", reply_markup=keyboard)


# This runs when the page calls Telegram.WebApp.sendData.
@dp.message(F.web_app_data, F.chat.type == "private")
async def page_data(message: Message):
    await message.answer(make_reply(message.web_app_data.data))


# Any other text in a private chat. Group chats are ignored.
@dp.message(F.text, F.chat.type == "private")
async def other_text(message: Message):
    await message.answer("Send /start to get the button that opens the page.")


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

    bot = Bot(token=token)
    # aiogram passes webapp_url to every handler that asks for it.
    await dp.start_polling(bot, webapp_url=webapp_url)


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("Bot stopped.")
