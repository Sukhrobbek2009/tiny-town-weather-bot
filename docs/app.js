// The page: loads the weather, shows it and talks to Telegram.
// The 3D parts are in town.js and globe.js. The cities are in cities.json, and the bot reads the same file.

// ---------- Settings ----------
const VERSION = "?v=2";
const HOURLY = ["temperature_2m", "precipitation", "weather_code", "wind_speed_10m", "cloud_cover", "is_day",
  "relative_humidity_2m", "precipitation_probability", "wind_direction_10m", "uv_index"];
const NEEDED = HOURLY.slice(0, 6);  // without these we do not show a forecast
const DAILY = ["weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max", "sunrise", "sunset"];
const CHOICE_NUMBER = 1;            // bot.py checks this number to spot an old page
const KEEP = 30 * 60 * 1000;        // load again after 30 minutes
const MY_PLACES = 6;
const FIRST_PLACES = ["Tashkent", "Samarkand", "Istanbul", "London", "Tokyo"];
// These cities have real weather on the globe.
const WORLD = ["London", "New York City", "Tokyo", "Paris", "Dubai", "Tashkent", "Istanbul", "Sydney", "São Paulo", "Cairo",
  "Moscow", "Delhi", "Singapore", "Beijing", "Seoul", "Los Angeles", "Mexico City", "Lagos", "Nairobi", "Cape Town",
  "Buenos Aires", "Toronto", "Madrid", "Berlin", "Rome", "Stockholm", "Reykjavík", "Bangkok", "Jakarta", "Auckland",
  "Honolulu", "Anchorage", "Lima", "Bogotá", "Riyadh", "Karachi", "Almaty", "Novosibirsk", "Perth", "Dakar"];

const TITLES = {
  "clear": "Clear sky", "some clouds": "Partly cloudy", "cloudy": "Cloudy", "fog": "Fog",
  "rain": "Rain", "snow": "Snow", "storm": "Thunderstorm", "weather unknown": "Weather unknown",
};
const CLOTHES_ICONS = {
  "coat": "coat", "jacket": "jacket", "scarf": "scarf", "warm hat": "warm-hat", "cap": "cap", "boots": "boots", "umbrella": "umbrella",
};
// Sky colours: top, middle, horizon, and the page under the town.
const SKIES = {
  day: {
    "clear":       ["#1b66c4", "#4f9fe6", "#bfe3fb", "#0f3b70"],
    "some clouds": ["#2768b3", "#5f9fd6", "#c6e0f3", "#133c69"],
    "cloudy":      ["#456482", "#7891a8", "#c0cedb", "#21374e"],
    "fog":         ["#55687a", "#8797a4", "#c9d2d8", "#2a3946"],
    "rain":        ["#2f4a65", "#587590", "#9fb4c5", "#182b3e"],
    "snow":        ["#476a92", "#83a4c6", "#dbe8f3", "#223e5f"],
    "storm":       ["#252d3b", "#465363", "#7c8996", "#151c28"],
  },
  golden: {
    "clear":       ["#2c4186", "#a8617f", "#ffb87f", "#2a2150"],
    "some clouds": ["#33457f", "#9d6580", "#f7b58c", "#2a2449"],
  },
  night: {
    "clear":       ["#070d28", "#15265f", "#3a569b", "#090f28"],
    "some clouds": ["#0a122e", "#1b2c5f", "#435d97", "#0c132c"],
    "cloudy":      ["#111a2e", "#25344f", "#475a78", "#0f1727"],
    "fog":         ["#1a2330", "#354353", "#5f6f80", "#151d28"],
    "rain":        ["#0c1525", "#1d2f48", "#3d536d", "#0c1522"],
    "snow":        ["#152038", "#304669", "#6c86ac", "#131d33"],
    "storm":       ["#090d18", "#1c2436", "#3a4458", "#0a0e18"],
  },
};

// ---------- Weather rules ----------
// The bot has the same rules in rules.py. If you change one, change both.
function weatherWords(code) {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "some clouds";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95 && code <= 99) return "storm";
  return "weather unknown";
}

// How cold it feels, in °C. This is the official wind chill formula.
// Strong wind feels colder; in warm weather the wind changes nothing.
function feelsLike(temperature, wind) {
  if (!(wind >= 5)) return temperature;
  const w = Math.pow(wind, 0.16);
  return Math.min(temperature, 13.12 + 0.6215 * temperature - 11.37 * w + 0.3965 * temperature * w);
}

// Decides the clothes. weather has: temperature (°C), wind (km/h), words, isDay.
function dress(weather) {
  const clothes = [];
  if (!Number.isFinite(weather.temperature)) return clothes;
  const feels = feelsLike(weather.temperature, weather.wind);
  const wet = weather.words === "rain" || weather.words === "storm";
  const snowy = weather.words === "snow";
  const sunny = weather.isDay && (weather.words === "clear" || weather.words === "some clouds");

  if (feels < 10) clothes.push("coat");
  else if (feels < 18) clothes.push("jacket");
  if (feels < 10) clothes.push("scarf");
  if (feels < 3 || snowy) clothes.push("warm hat");
  else if (feels >= 20 && sunny) clothes.push("cap");
  if (feels < 0 || wet || snowy) clothes.push("boots");
  // From 45 km/h the wind would break an umbrella.
  if (wet && !(weather.wind >= 45)) clothes.push("umbrella");
  return clothes;
}

// ---------- Small helpers ----------
const $ = (id) => document.getElementById(id);
const two = (number) => String(number).padStart(2, "0");
const limit = (value, low, high) => Math.min(high, Math.max(low, value));
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const app = window.Telegram?.WebApp;  // missing if Telegram's script could not load
const can = (version) => Boolean(app?.isVersionAtLeast?.(version));

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function picture(name, size) {
  const image = make("img");
  image.src = `icons/${name}.webp`;
  image.alt = "";
  image.width = image.height = size;
  return image;
}
function iconName(words, isDay) {
  if (words === "clear") return isDay ? "clear-day" : "clear-night";
  if (words === "some clouds") return isDay ? "partly-day" : "partly-night";
  return words === "weather unknown" ? "thermometer" : words;
}
const flag = (country) => String.fromCodePoint(...[...country].map((letter) => 127397 + letter.charCodeAt(0)));
// "Xi’an", "xian" and "São Paulo", "sao paulo" must find each other.
const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f'’‘ʻʼ`.-]/g, "").toLowerCase()
  .replace(/ı/g, "i").replace(/ł/g, "l").replace(/ø/g, "o").replace(/đ/g, "d").replace(/ß/g, "ss").trim();

// Saved on this phone only. Some browsers do not allow it, so the page must work without it.
function remember(name, value) {
  try { localStorage.setItem("town." + name, JSON.stringify(value)); } catch { /* not saved */ }
}
function recall(name) {
  try { return JSON.parse(localStorage.getItem("town." + name)); } catch { return null; }
}
function tick() {
  if (can("6.1")) app.HapticFeedback?.selectionChanged();
}

// ---------- State ----------
let cities = [];          // { id, name, country, countryName, lat, lon, zone, find }
let byId = new Map();
let city = null;
let mine = [];            // names of my places
let day = 0;              // 0 = today
let hour = 12;
let units = recall("units") === "F" ? "F" : "C";
let messageTime = "07:00";
let town = null;          // the 3D town, when it is ready
let globe = null;
const forecasts = new Map();  // city name -> { hourly, daily, loadedAt, sample }
const live = new Map();       // city name -> { temperature, words, isDay, loadedAt }
const loading = new Set();

// The date and hour it is now in a city, such as "2026-12-27T14:00".
function nowIn(place) {
  try {
    const parts = {};
    const format = new Intl.DateTimeFormat("en-US", {
      timeZone: place.zone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
    });
    for (const part of format.formatToParts(new Date())) parts[part.type] = part.value;
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:00`;
  } catch {
    // An old phone may not know a new time zone. Then use the clock from the forecast.
    const offset = forecasts.get(place.id)?.offset ?? Math.round(place.lon / 15) * 3600;
    return new Date(Date.now() + offset * 1000).toISOString().slice(0, 13) + ":00";
  }
}

// ---------- Units ----------
const degrees = (value) => units === "F" ? value * 9 / 5 + 32 : value;
// "|| 0" turns a rounded -0 into a plain 0.
const rounded = (value) => Number.isFinite(value) ? String(Math.round(value) || 0) : "–";
const showDegrees = (value) => rounded(degrees(value)) + "°";
const speed = (value) => units === "F" ? value / 1.609 : value;

// ---------- Loading ----------
async function getJson(url, seconds = 10) {
  const stopper = new AbortController();
  const timer = setTimeout(() => stopper.abort(), seconds * 1000);
  try {
    const response = await fetch(url, { signal: stopper.signal });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}
const API = "https://api.open-meteo.com/v1/forecast?";

async function loadReal(place) {
  const answer = await getJson(API + new URLSearchParams({
    latitude: place.lat, longitude: place.lon, timezone: "auto", forecast_days: "7",
    hourly: HOURLY.join(","), daily: DAILY.join(","),
  }));
  const length = answer.hourly?.time?.length;
  const complete = length >= 47 && HOURLY.every((name) => answer.hourly[name]?.length === length) &&
    NEEDED.every((name) => answer.hourly[name].slice(0, 47).every(Number.isFinite)) &&
    answer.daily?.time?.length >= 2 && DAILY.every((name) => answer.daily[name]?.length === answer.daily.time.length);
  if (!complete) throw new Error("The weather answer is incomplete");
  return { hourly: answer.hourly, daily: answer.daily, offset: answer.utc_offset_seconds, sample: false };
}

// Invented weather, used only when the real weather cannot be loaded.
function sampleWeather(place) {
  const codes = [0, 2, 3, 45, 61, 71, 95, 3];
  const number = cities.indexOf(place);
  const start = new Date(nowIn(place).slice(0, 10) + "T00:00:00Z");
  const hourly = { time: [] }, daily = { time: [] };
  for (const name of HOURLY) hourly[name] = [];
  for (const name of DAILY) daily[name] = [];
  const middle = 28 - Math.abs(place.lat) * 0.45;
  for (let i = 0; i < 7 * 24; i++) {
    const clock = i % 24;
    let code = codes[(Math.floor(i / 6) + number) % codes.length];
    const temperature = middle + 4 * Math.cos((clock - 15) * Math.PI / 12);
    if (code === 71 && temperature > 2) code = 61;  // too warm for snow
    if ((code === 61 || code === 95) && temperature <= 0) code = 71;  // too cold for rain
    const isDay = clock >= 7 && clock < 18;
    const values = [temperature, code >= 51 ? 1 : 0, code, 8 + (i + number * 3) % 10,
      code === 0 ? 5 : code === 2 ? 40 : 95, isDay ? 1 : 0, 60, code >= 51 ? 80 : 5, (number * 40) % 360, isDay ? 3 : 0];
    HOURLY.forEach((name, n) => hourly[name].push(values[n]));
    hourly.time.push(new Date(+start + i * 3600000).toISOString().slice(0, 16));
    if (clock === 23) {
      const date = hourly.time[i].slice(0, 10);
      daily.time.push(date);
      const days = [codes[(Math.floor((i - 12) / 6) + number) % codes.length], middle + 4, middle - 4, 80, date + "T07:00", date + "T18:00"];
      DAILY.forEach((name, n) => daily[name].push(days[n]));
    }
  }
  return { hourly, daily, sample: true };
}

async function load(place) {
  if (loading.has(place.id)) return;  // a double tap must not load twice
  loading.add(place.id);
  const old = forecasts.get(place.id);
  if (place === city) show();
  let next;
  try {
    next = await loadReal(place);
  } catch (error) {
    console.warn("Real weather not loaded:", error);
    // Keep real weather if it is still about today. If not, show the sample.
    const stillGood = old && !old.sample && old.daily.time[0] === nowIn(place).slice(0, 10);
    next = stillGood ? old : sampleWeather(place);
  }
  next.loadedAt = Date.now();
  forecasts.set(place.id, next);
  loading.delete(place.id);
  if (place !== city) return;
  if (!old || old.daily.time[0] !== next.daily.time[0]) goToNow();  // first time, or a new day
  show();
}

// The page can stay open for hours, even past midnight.
function refreshIfOld() {
  if (document.hidden || !city) return;
  const forecast = forecasts.get(city.id);
  if (!forecast || Date.now() - forecast.loadedAt > KEEP) load(city);
}

// The weather right now for many cities in one request. Returns true if it worked.
async function loadLive(names) {
  const places = names.map((name) => byId.get(name)).filter((place) =>
    place && !(Date.now() - live.get(place.id)?.loadedAt < KEEP));
  if (!places.length) return true;
  try {
    const answer = await getJson(API + new URLSearchParams({
      latitude: places.map((place) => place.lat).join(","),
      longitude: places.map((place) => place.lon).join(","),
      current: "temperature_2m,weather_code,is_day",
    }));
    const list = Array.isArray(answer) ? answer : [answer];
    if (list.length !== places.length) throw new Error("The answer is incomplete");
    places.forEach((place, i) => {
      const now = list[i].current;
      if (!Number.isFinite(now?.temperature_2m)) return;
      live.set(place.id, {
        temperature: now.temperature_2m, words: weatherWords(now.weather_code), isDay: now.is_day === 1, loadedAt: Date.now() });
    });
    return true;
  } catch (error) {
    console.warn("Weather now not loaded:", error);
    return false;  // the places are then shown without a temperature
  }
}

// ---------- Reading the forecast ----------
// The numbers of the hours of one day. A day has 23 or 25 hours when the clocks change.
function hoursOf(forecast, number) {
  const date = forecast.daily.time[number];
  const result = [];
  forecast.hourly.time.forEach((time, i) => { if (time.startsWith(date)) result.push(i); });
  return result;
}
function hourIndex(forecast) {
  const list = hoursOf(forecast, day);
  return list.find((i) => Number(forecast.hourly.time[i].slice(11, 13)) === hour) ?? list[list.length - 1];
}
function goToNow() {
  const now = nowIn(city);
  const dates = forecasts.get(city.id)?.daily.time ?? [];
  day = Math.max(0, dates.indexOf(now.slice(0, 10)));
  hour = Number(now.slice(11, 13));
}
const clockHours = (time) => Number(time.slice(11, 13)) + Number(time.slice(14, 16)) / 60;

// Where the sun is: path goes from 0 (rises) to 1 (sets); at night it is the path of the moon.
function sunState(daily, number, isDay) {
  const rise = daily.sunrise[number], set = daily.sunset[number];
  const start = rise ? clockHours(rise) : 0, end = set ? clockHours(set) : 0;
  if (!rise || !set || end - start < 0.5 || end - start > 23.5) {  // polar day or night
    return { rise: null, path: hour / 23, golden: false };
  }
  if (isDay) {
    return { rise, set, length: end - start, path: limit((hour - start) / (end - start), 0.04, 0.96),
      golden: hour - start < 1 || end - hour < 1.2 };
  }
  const night = 24 - (end - start);
  const since = hour >= end ? hour - end : hour + 24 - end;
  return { rise, set, length: end - start, path: limit(since / night, 0.04, 0.96), golden: false };
}

// ---------- Showing everything ----------
let shownTemperature = null;
let counting = 0;
// The big number runs to its new value.
function countTo(value) {
  cancelAnimationFrame(counting);
  const from = shownTemperature;
  shownTemperature = value;
  if (calm || from === null || !Number.isFinite(value) || document.hidden) {
    $("temperature").textContent = showDegrees(value);
    return;
  }
  const start = performance.now();
  (function step(now) {
    const part = limit((now - start) / 450, 0, 1);
    $("temperature").textContent = showDegrees(from + (value - from) * (1 - (1 - part) ** 3));
    if (part < 1) counting = requestAnimationFrame(step);
  })(start);
}

function dayName(date, number, long) {
  if (number === 0) return "Today";
  if (number === 1) return "Tomorrow";
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: long ? "long" : "short", day: "numeric", timeZone: "UTC" });
}

function setSky(words, isDay, golden) {
  const known = SKIES.day[words] ? words : "cloudy";
  const colors = (isDay && golden && SKIES.golden[known]) || SKIES[isDay ? "day" : "night"][known];
  ["--top", "--mid", "--low", "--deep"].forEach((name, i) => document.documentElement.style.setProperty(name, colors[i]));
  document.querySelector('meta[name="theme-color"]').content = colors[0];
  if (can("6.1") && !$("world").open) {
    app.setHeaderColor(colors[0]);
    app.setBackgroundColor(colors[3]);
  }
  if (can("7.10")) app.setBottomBarColor(colors[3]);
  return colors[2];
}

let shownIcon = "";
let shownClothes = "";
function show() {
  const forecast = forecasts.get(city.id);
  $("flag").textContent = flag(city.country);
  $("city").textContent = city.name;
  $("country").textContent = city.countryName;
  document.querySelectorAll("#units span").forEach((item) => item.classList.toggle("on", item.dataset.unit === units));
  $("units").setAttribute("aria-label", `Units: °${units}. Change units`);
  document.querySelectorAll("[data-time]").forEach((button) =>
    button.setAttribute("aria-pressed", button.dataset.time === messageTime));
  $("messageText").textContent = app?.initData
    ? `Every day in the chat: the forecast for ${city.name} and what to take. Choose a time, then press the button below.`
    : `The forecast for ${city.name} and what to take. To turn it on, open this page from the bot in Telegram.`;
  app?.MainButton?.setText(`Write to me at ${messageTime} about ${city.name}`.slice(0, 64));

  const isLoading = loading.has(city.id);
  document.body.classList.toggle("loading", !forecast);
  $("retry").disabled = isLoading;
  $("retry").textContent = isLoading ? "Loading…" : "Try again";
  $("sample").hidden = !forecast?.sample;
  if (!forecast) {  // never show the numbers of another city
    shownTemperature = null;
    cancelAnimationFrame(counting);
    $("temperature").textContent = "–";
    $("words").textContent = "Loading the weather…";
    $("range").textContent = $("moment").textContent = "\u00a0";
    for (const id of ["wind", "chance", "humidity", "uv", "sunrise", "sunset", "daylight"]) $(id).textContent = "–";
    for (const id of ["windText", "amount"]) $(id).textContent = "\u00a0";
    $("uvWord").textContent = "";
    $("hour").disabled = true;
    $("wearNote").hidden = true;
    $("backToNow").hidden = true;
    $("wear").replaceChildren();
    $("hours").replaceChildren();
    $("days").replaceChildren();
    shownClothes = builtHours = builtDays = "";
    return;
  }

  const { hourly, daily } = forecast;
  const index = hourIndex(forecast);
  const value = (name) => hourly[name][index];
  const temperature = value("temperature_2m");
  const wind = value("wind_speed_10m");
  const isDay = Number.isFinite(value("is_day")) ? value("is_day") === 1 : hour >= 7 && hour < 19;
  const words = weatherWords(value("weather_code"));
  const state = sunState(daily, day, isDay);
  const weather = {
    temperature, words, isDay, wind: Number.isFinite(wind) ? Math.round(wind) : 0, precipitation: value("precipitation"),
    golden: state.golden, path: state.path, tropical: Math.abs(city.lat) < 25,
  };
  const clothes = dress(weather);
  const isNow = hourly.time[index] === nowIn(city);

  // The sky and the town
  weather.horizon = setSky(words, isDay, state.golden);
  if (town) {
    town.update(weather, clothes);
    $("town").setAttribute("aria-label", `3D town in ${city.name}, ${isDay ? "day" : "night"}, ${words}`);
  }

  // The weather
  const momentText = `${dayName(daily.time[day], day, true)}, ${two(hour)}:00`;
  $("moment").textContent = (isNow ? `Now, ${two(hour)}:00` : momentText) + (forecast.sample ? " · sample weather" : "");
  if (temperature !== shownTemperature) countTo(temperature);
  else $("temperature").textContent = showDegrees(temperature);
  $("words").textContent = TITLES[words];
  $("range").textContent = `Feels like ${showDegrees(feelsLike(temperature, weather.wind))}  ·  ` +
    `${showDegrees(daily.temperature_2m_min[day])} to ${showDegrees(daily.temperature_2m_max[day])}`;
  const icon = iconName(words, isDay);
  if (icon !== shownIcon) {
    shownIcon = icon;
    $("icon").src = `icons/${icon}.webp`;
    $("icon").classList.remove("swap");
    void $("icon").offsetWidth;  // starts the animation again
    $("icon").classList.add("swap");
  }

  showClothes(weather, clothes);
  showHours(forecast, index);
  showDays(forecast);
  showDetails(hourly, index, weather, state);
  $("backToNow").hidden = isNow;
  $("hour").disabled = false;
  $("hour").value = hour;
  $("hour").setAttribute("aria-valuetext", momentText);
}
$("icon").addEventListener("animationend", () => $("icon").classList.remove("swap"));

function showClothes(weather, clothes) {
  const wet = weather.words === "rain" || weather.words === "storm";
  let note = "";
  if (!Number.isFinite(weather.temperature)) note = "No clothes advice: the temperature is missing.";
  else if (wet && weather.wind >= 45) note = "Too windy for an umbrella!";
  $("wearNote").textContent = note;
  $("wearNote").hidden = !note;
  const key = Number.isFinite(weather.temperature) ? "ok " + clothes.join() : "";
  if (key === shownClothes) return;
  shownClothes = key;
  const items = clothes.map((name) => [CLOTHES_ICONS[name], name]);
  if (key && !clothes.includes("coat") && !clothes.includes("jacket")) items.unshift(["tshirt", "T-shirt"]);
  $("wear").replaceChildren(...(key ? items : []).map(([image, name], i) => {
    const item = make("li");
    item.style.animationDelay = i * 45 + "ms";
    item.append(picture(image, 56), make("span", "", name[0].toUpperCase() + name.slice(1)));
    return item;
  }));
}

// ---------- Hours ----------
const WIDE = 56, TALL = 74;
let builtHours = "";
let hourPlaces = [];
function showHours(forecast, index) {
  const { hourly } = forecast;
  const list = hoursOf(forecast, day);
  const now = nowIn(city);
  const key = [city.id, forecast.loadedAt, day, units, now].join();
  const isNew = key !== builtHours;
  if (isNew) {
    builtHours = key;
    const values = list.map((i) => hourly.temperature_2m[i]);
    const known = values.filter(Number.isFinite);
    const low = Math.min(...known), high = Math.max(...known);
    const width = list.length * WIDE;
    hourPlaces = values.map((value, n) => [n * WIDE + WIDE / 2,
      TALL - 14 - (Number.isFinite(value) ? (value - low) / Math.max(high - low, 4) : 0) * 32]);
    // A smooth line: the middle of two hours is a turning point.
    const line = hourPlaces.map(([x, y], n) => {
      if (!n) return `M${x} ${y}`;
      const [px, py] = hourPlaces[n - 1], half = (px + x) / 2;
      return `C${half} ${py} ${half} ${y} ${x} ${y}`;
    }).join("");
    const inner = make("div", "inner");
    inner.innerHTML = `<svg width="${width}" height="${TALL}" aria-hidden="true">
      <defs><linearGradient id="warm" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffd35c" stop-opacity=".3"/><stop offset="1" stop-color="#ffd35c" stop-opacity="0"/></linearGradient></defs>
      <path class="fill" d="${line}L${width - WIDE / 2} ${TALL}L${WIDE / 2} ${TALL}Z"/><path class="line" d="${line}"/><circle r="5"/></svg>`;
    list.forEach((i, n) => {
      const clock = hourly.time[i].slice(11, 13);
      const words = weatherWords(hourly.weather_code[i]);
      const button = make("button", hourly.time[i] < now ? "past" : "");
      button.type = "button";
      button.dataset.hour = Number(clock);
      const degreesText = make("span", "degrees", showDegrees(hourly.temperature_2m[i]));
      degreesText.style.top = 76 + hourPlaces[n][1] - 27 + "px";
      const chance = hourly.precipitation_probability[i];
      const image = picture(iconName(words, hourly.is_day[i] === 1), 32);
      button.append(make("span", "clock", hourly.time[i] === now ? "Now" : clock + ":00"), image, degreesText,
        make("span", "wet", chance >= 10 ? chance + "%" : ""));
      button.setAttribute("aria-label", `${clock}:00, ${showDegrees(hourly.temperature_2m[i])}, ${TITLES[words]}` +
        (chance >= 10 ? `, ${chance}% chance of rain or snow` : ""));
      inner.append(button);
    });
    $("hours").replaceChildren(inner);
    // The slider shows the night and the day.
    const colors = list.map((i) => hourly.is_day[i] === 1 ? "#6db8f2" : "#34508a");
    $("hour").style.setProperty("--day", `linear-gradient(90deg, ${colors.join(", ")})`);
  }
  const chosen = list.indexOf(index);
  $("hours").querySelectorAll("button").forEach((button, n) => button.setAttribute("aria-pressed", n === chosen));
  const spot = $("hours").querySelector("circle");
  spot.setAttribute("cx", hourPlaces[chosen][0]);
  spot.setAttribute("cy", hourPlaces[chosen][1]);
  const box = $("hours");
  box.scrollTo({ left: hourPlaces[chosen][0] + 12 - box.clientWidth / 2, behavior: isNew || calm ? "auto" : "smooth" });
}
$("hours").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  hour = Number(button.dataset.hour);
  tick();
  show();
});
$("hour").addEventListener("input", () => {
  hour = Number($("hour").value);
  tick();
  show();
});
$("backToNow").addEventListener("click", () => { goToNow(); tick(); show(); });

// ---------- Days ----------
let builtDays = "";
// Cold is blue and hot is red, the same for every city.
function warmth(value) {
  const stops = [[-20, 262], [-5, 222], [5, 198], [14, 150], [21, 52], [29, 30], [38, 2]];
  let [before, hue] = stops[0];
  for (const [degree, next] of stops) {
    if (value <= degree) { hue += (next - hue) * limit((value - before) / (degree - before || 1), 0, 1); break; }
    before = degree;
    hue = next;
  }
  return `hsl(${Math.round(hue)} 88% 66%)`;
}
function showDays(forecast) {
  const { daily } = forecast;
  const key = [city.id, forecast.loadedAt, units].join();
  if (key !== builtDays) {
    builtDays = key;
    const low = Math.min(...daily.temperature_2m_min.filter(Number.isFinite));
    const high = Math.max(...daily.temperature_2m_max.filter(Number.isFinite));
    const all = Math.max(high - low, 1);
    $("days").replaceChildren(...daily.time.map((date, number) => {
      const min = daily.temperature_2m_min[number], max = daily.temperature_2m_max[number];
      const words = weatherWords(daily.weather_code[number]);
      const chance = daily.precipitation_probability_max[number];
      const button = make("button");
      button.type = "button";
      const bar = make("span", "bar7"), part = make("i");
      part.style.left = (min - low) / all * 100 + "%";
      part.style.right = (high - max) / all * 100 + "%";
      part.style.background = `linear-gradient(90deg, ${warmth(min)}, ${warmth(max)})`;
      bar.append(part);
      button.append(make("span", "", dayName(date, number)), picture(iconName(words, true), 32),
        make("span", "wet", chance >= 10 ? chance + "%" : ""), make("span", "low", showDegrees(min)), bar, make("span", "high", showDegrees(max)));
      button.setAttribute("aria-label", `${dayName(date, number, true)}: ${TITLES[words]}, ${showDegrees(min)} to ${showDegrees(max)}` +
        (chance >= 10 ? `, ${chance}% chance of rain or snow` : ""));
      button.addEventListener("click", () => {
        if (day !== number) { day = number; if (number) hour = 12; else goToNow(); }
        tick();
        show();
      });
      return button;
    }));
  }
  [...$("days").children].forEach((button, number) => button.setAttribute("aria-pressed", number === day));
}

// ---------- Details ----------
const DIRECTIONS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
let needle = 0;
function showDetails(hourly, index, weather, state) {
  const from = hourly.wind_direction_10m[index];
  $("wind").textContent = rounded(speed(hourly.wind_speed_10m[index]));
  $("windUnit").textContent = units === "F" ? "mph" : "km/h";
  $("windText").textContent = Number.isFinite(from) ? "From the " + DIRECTIONS[Math.round(from / 45) % 8] : "\u00a0";
  if (Number.isFinite(from)) {
    needle += ((from + 180 - needle) % 360 + 540) % 360 - 180;  // the short way round
    $("needle").style.transform = `rotate(${needle}deg)`;
  }
  $("chance").textContent = rounded(hourly.precipitation_probability[index]);
  const amount = weather.precipitation;
  $("amount").textContent = !Number.isFinite(amount) ? "\u00a0" : amount > 0
    ? (units === "F" ? (amount / 25.4).toFixed(2) + " in" : amount.toFixed(1) + " mm") + " this hour" : "Dry this hour";
  const humidity = hourly.relative_humidity_2m[index];
  $("humidity").textContent = rounded(humidity);
  $("humidityBar").style.width = (Number.isFinite(humidity) ? humidity : 0) + "%";
  const uv = hourly.uv_index[index];
  $("uv").textContent = rounded(uv);
  const level = Math.round(uv);
  $("uvWord").textContent = !Number.isFinite(uv) ? "" : level < 3 ? "low" : level < 6 ? "medium" : level < 8 ? "high" : level < 11 ? "very high" : "extreme";
  $("uvBar").style.left = limit((Number.isFinite(uv) ? uv : 0) / 12 * 100, 4, 96) + "%";

  $("sunrise").textContent = state.rise ? state.rise.slice(11, 16) : "–";
  $("sunset").textContent = state.rise ? state.set.slice(11, 16) : "–";
  const minutes = Math.round((state.length || 0) * 60);
  $("daylight").textContent = state.rise ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : weather.isDay ? "All day" : "None";
  const up = weather.isDay && state.rise;
  const part = up ? state.path : 0;
  const line = $("arcDone");
  line.style.strokeDasharray = up ? `${part * 100} 200` : "0 200";
  const spot = line.getPointAtLength(line.getTotalLength() * part);
  $("arcSun").setAttribute("cx", spot.x);
  $("arcSun").setAttribute("cy", spot.y);
  $("arcSun").style.opacity = up ? 1 : 0;
}

// ---------- My places ----------
function showMine() {
  const boxes = mine.map((name) => {
    const place = byId.get(name);
    const now = live.get(name);
    const box = make("div"), button = make("button", "go");
    button.type = "button";
    button.setAttribute("aria-pressed", place === city);
    const names = make("span", "names");
    names.append(make("strong", "", place.name), make("small", "", `${flag(place.country)} ${TITLES[now?.words] ?? place.countryName}`));
    button.append(names);
    if (now) {
      const side = make("span", "live", showDegrees(now.temperature));
      side.prepend(picture(iconName(now.words, now.isDay), 28));
      button.append(side);
    }
    button.addEventListener("click", () => { choose(place); window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" }); });
    box.append(button);
    return box;
  });
  const last = make("div"), more = make("button", "go add");
  more.type = "button";
  more.append(picture("globe", 32), "Find a city");
  more.addEventListener("click", openWorld);
  last.append(more);
  $("mine").replaceChildren(...boxes, last);
}
async function refreshMine() {
  await loadLive(mine);
  showMine();
}

function choose(place) {
  city = place;
  // A new city goes first. A city that is already in the list keeps its place.
  if (!mine.includes(place.id)) mine = [place.id, ...mine].slice(0, MY_PLACES - 1);
  remember("mine", mine);
  remember("city", place.id);
  goToNow();
  tick();
  show();
  refreshIfOld();
  showMine();
  refreshMine();
}

// ---------- The world ----------
const world = $("world");
let peeked = null;
let globeTried = false;

function openWorld() {
  if (world.open) return;
  world.showModal();
  document.body.style.overflow = "hidden";
  $("search").value = "";
  $("peek").hidden = true;
  $("worldScroll").scrollTop = 0;
  $("closeWorld").focus();  // not the search box, because the keyboard would cover the globe
  showList();
  town?.setPaused(true);
  app?.MainButton?.hide();
  if (can("6.1")) {
    app.BackButton.show();
    app.setHeaderColor("#071531");
    app.setBackgroundColor("#071531");
  }
  openGlobe();
  loadLive(WORLD).then(() => { if (world.open) { showList(); showLabels(); } });
}
world.addEventListener("close", () => {
  document.body.style.overflow = "";
  globe?.setActive(false);
  town?.setPaused(false);
  app?.MainButton?.show();
  if (can("6.1")) app.BackButton.hide();
  show();
});
$("openWorld").addEventListener("click", openWorld);
$("closeWorld").addEventListener("click", () => world.close());

async function openGlobe() {
  if (!globe && !globeTried) {
    globeTried = true;
    try {
      const [{ createGlobe }, land] = await Promise.all([import("./globe.js" + VERSION), getJson("land.json" + VERSION)]);
      globe = createGlobe($("globe"), cities, land, (number) => peek(cities[number]));
      $("globeText").hidden = true;
    } catch (error) {
      console.warn("Globe not opened:", error);
      $("globeText").textContent = "The globe can't open on this device. Search or choose a city from the list.";
    }
  }
  if (!globe || !world.open) return;
  globe.setActive($("search").value.trim() === "");
  globe.flyTo(cities.indexOf(city));
  showLabels();
}
function showLabels() {
  globe?.setLabels(WORLD.filter((name) => live.has(name)).map((name) => {
    const now = live.get(name);
    const element = make("button", "label off");
    element.type = "button";
    element.append(picture(iconName(now.words, now.isDay), 22), showDegrees(now.temperature));
    element.setAttribute("aria-label", `${byId.get(name).name}, ${showDegrees(now.temperature)}`);
    return { number: cities.indexOf(byId.get(name)), element };
  }));
}

// A tap on the globe first shows which city it is.
function peek(place) {
  peeked = place;
  $("peekFlag").textContent = flag(place.country);
  $("peekCity").textContent = place.name;
  const showText = () => {
    const now = live.get(place.id);
    $("peekCountry").textContent = place.countryName + (now ? ` · ${showDegrees(now.temperature)}, ${TITLES[now.words].toLowerCase()}` : "");
  };
  showText();
  $("peek").hidden = false;
  globe?.flyTo(cities.indexOf(place));
  tick();
  loadLive([place.id]).then(() => { if (peeked === place) showText(); });
}
$("peekOpen").addEventListener("click", () => pick(peeked));

function pick(place) {
  world.close();
  choose(place);
  window.scrollTo({ top: 0 });
}

function showList() {
  const text = plain($("search").value);
  let found;
  if (text) {
    const score = (place) => place.find.startsWith(text) ? 0 : place.find.includes(" " + text) ? 1 :
      place.findCountry.startsWith(text) ? 2 : place.find.includes(text) || place.findCountry.includes(text) ? 3 : 9;
    found = cities.map((place) => [score(place), place]).filter(([points]) => points < 9)
      .sort((a, b) => a[0] - b[0]).slice(0, 40).map(([, place]) => place);
  } else {
    found = WORLD.map((name) => byId.get(name)).filter(Boolean);
  }
  $("globeBox").hidden = Boolean(text);
  $("listTitle").hidden = Boolean(text);
  $("nothing").hidden = found.length > 0;
  $("list").replaceChildren(...found.map((place) => {
    const item = make("li"), button = make("button");
    button.type = "button";
    const names = make("span", "names");
    names.append(make("strong", "", place.name), make("small", "", place.countryName));
    button.append(make("span", "flag", flag(place.country)), names);
    const now = live.get(place.id);
    if (now) {
      const image = picture(iconName(now.words, now.isDay), 32);
      image.alt = TITLES[now.words];
      button.append(image, make("b", "", showDegrees(now.temperature)));
    }
    button.addEventListener("click", () => pick(place));
    item.append(button);
    return item;
  }));
}
$("search").addEventListener("input", () => {
  showList();
  $("worldScroll").scrollTop = 0;
  if (globe) globe.setActive($("search").value.trim() === "");
});
$("search").addEventListener("keydown", (event) => {
  if (event.key === "Enter") $("search").blur();  // closes the keyboard on a phone
});

// ---------- Buttons ----------
$("units").addEventListener("click", () => {
  units = units === "C" ? "F" : "C";
  remember("units", units);
  tick();
  show();
  showMine();
});
document.querySelectorAll("[data-time]").forEach((button) => button.addEventListener("click", () => {
  messageTime = button.dataset.time;
  remember("time", messageTime);
  tick();
  show();
}));
$("retry").addEventListener("click", () => load(city));
document.addEventListener("visibilitychange", refreshIfOld);
setInterval(refreshIfOld, 60 * 1000);
window.addEventListener("online", () => { if (city && forecasts.get(city.id)?.sample) load(city); });

// ---------- Telegram ----------
// Sends the choice to the bot and closes the page. A double tap must not send twice.
let sending = false;
function sendChoice() {
  if (!app || sending || !city) return;
  sending = true;
  setTimeout(() => { sending = false; }, 2000);
  app.sendData(JSON.stringify({ number: CHOICE_NUMBER, city: city.id, time: messageTime }));
}
function startTelegram() {
  if (!app) return;
  app.ready();
  app.expand?.();
  if (can("7.7")) app.disableVerticalSwipes();  // turning the globe must not close the page
  app.MainButton?.setParams({ color: "#ffd35c", text_color: "#2b2000" });
  app.MainButton?.onClick(sendChoice);
  if (can("6.1")) app.BackButton.onClick(() => world.close());
}

// ---------- 3D town ----------
async function openTown() {
  try {
    const { createTown } = await import("./town.js" + VERSION);
    town = createTown($("town"));
    $("townText").hidden = true;
    show();
    if (world.open) town.setPaused(true);
  } catch (error) {
    console.warn("3D town not opened:", error);
    town = null;
    $("townText").hidden = false;
    $("townText").textContent = "The 3D town can't open on this device. The weather and clothes still work.";
  }
}

// ---------- Start ----------
async function start() {
  startTelegram();
  try {
    const data = await getJson("cities.json" + VERSION, 20);
    cities = data.cities.map(([id, country, lat, lon, zone]) => {
      const countryName = data.countries[country];
      const name = id.endsWith(", " + countryName) ? id.slice(0, -countryName.length - 2) : id;
      return { id, name, country, countryName, lat, lon, zone, find: plain(name), findCountry: plain(countryName) };
    });
  } catch (error) {
    console.warn("Cities not loaded:", error);
    $("city").textContent = "No connection";
    $("townText").textContent = "The page could not load. Check your internet and open it again.";
    return;
  }
  byId = new Map(cities.map((place) => [place.id, place]));

  const times = [...document.querySelectorAll("[data-time]")].map((button) => button.dataset.time);
  if (times.includes(recall("time"))) messageTime = recall("time");
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // First visit: start with a big city in the time zone of the phone.
  city = byId.get(recall("city")) ?? cities.find((place) => place.zone === zone) ?? cities[0];
  const saved = recall("mine");
  mine = (Array.isArray(saved) ? saved : [city.id, ...FIRST_PLACES.filter((name) => name !== city.id)])
    .filter((name) => byId.has(name)).slice(0, MY_PLACES - 1);
  goToNow();
  show();
  showMine();
  app?.MainButton?.show();
  load(city);
  refreshMine();
  openTown();
}
start();
