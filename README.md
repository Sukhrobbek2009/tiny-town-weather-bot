# Tiny Town Weather

A Telegram bot with a Mini App. The page shows a small 3D town with the real
weather of a city and a person dressed for it. Every morning the bot writes the
forecast and what to take.

## What it can do

- Weather for Tashkent, Samarkand, Nukus, Istanbul, London and Tokyo, today and tomorrow
- A morning message at 06:30, 07:00, 07:30 or 08:00, in the time zone of the city
- **Today**, **Tomorrow** and **Stop** buttons in the chat

If the weather service does not answer, the bot tries again after 5 minutes. It
never sends invented weather. The page can show sample weather, but says so clearly.

## Run the bot

You need Python 3.11 or newer. These commands are for macOS and Linux.

1. In Telegram, open **@BotFather**, send `/newbot` and copy the token.
2. Open a terminal in the project folder and install the packages:

   ```bash
   python3 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```

3. Create your settings file, open it in a text editor and fill in both values:

   ```bash
   cp .env.example .env
   ```

4. Start the bot:

   ```bash
   .venv/bin/python bot.py
   ```

5. Send `/start` to your bot in Telegram. Open the page, choose a city and a time,
   and press the main button.

Stop the bot with `Ctrl+C`. It writes only while it is running. Run only one copy
at a time with the same token.

## Put the page online

1. Push the project to GitHub.
2. Open **Settings → Pages**. Choose **Deploy from a branch**, then **main** and **/docs**.
3. Put the page address in `.env` as `WEBAPP_URL`, then restart the bot.

To see the page on your computer, run this and open <http://localhost:8000>:

```bash
python3 -m http.server 8000 --directory docs
```

## Run the tests

```bash
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest
```

The tests cover `rules.py`. They need no token and no internet.

## Files

| File | What it does |
|---|---|
| `bot.py` | Commands and buttons |
| `mornings.py` | Morning messages |
| `rules.py` | All rules, without aiogram |
| `weather.py` | Loads the weather |
| `storage.py` | Saves choices in `bot.db` |
| `docs/index.html` | The page |
| `docs/town.js` | The 3D town |
| `tests/test_rules.py` | Tests for the rules |

The clothes rules are in both `rules.py` and `docs/index.html`. If you change one,
change the other too.

## Data

`bot.db` stores each person's Telegram ID, city, time, whether messages are on, and
the last day that was handled. `.env` and `bot.db` must stay private.

## Thanks

Weather data by [Open-Meteo](https://open-meteo.com/). 3D by
[Three.js](https://threejs.org/) (MIT license, see `docs/lib/three-LICENSE.txt`).
