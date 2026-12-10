#!/usr/bin/env node
/*
 * Проверка изолированного квеста «Код Независимости — 35».
 * Запуск: node scripts/validate.js
 *
 * Главное условие: ни одна страница не содержит ссылок на другие страницы.
 * Каждая станция существует по случайному адресу и знает только свои данные.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const errors = [];
const checks = [];

function check(condition, message) {
  checks.push(message);
  if (!condition) errors.push(message);
}

function read(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

function exists(relativePath) {
  return fs.existsSync(path.join(ROOT, relativePath));
}

function parseScript(relativePath) {
  const source = read(relativePath);
  try {
    new vm.Script(source, { filename: relativePath });
  } catch (error) {
    errors.push("Синтаксическая ошибка в " + relativePath + ": " + error.message);
  }
  return source;
}

function listPages(directory) {
  const base = path.join(ROOT, directory);
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const page = path.join(directory, entry.name, "index.html");
      return exists(page) ? { route: directory + "/" + entry.name + "/", page } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.page.localeCompare(b.page));
}

const expectedStations = [
  ["Слово мудрости", "Библиотека", "Қ"],
  ["Символы свободы", "Кабинет истории", "А"],
  ["Золото побед", "Спортивный зал", "З"],
  ["Великая степь", "Кабинет географии", "А"],
  ["Дастархан гостеприимства", "Столовая", "Қ"],
  ["Цифровой Казахстан", "Кабинет информатики", "С"],
  ["Мелодия степи", "Музыкальный кабинет или актовый зал", "Т"],
  ["Дорога к звёздам", "Кабинет физики", "А"],
  ["Сердце страны", "Фойе", "Н"],
  ["Точный расчёт", "Кабинет математики", "35"]
];

const expectedDescriptions = [
  "Ты на верном пути! Сканируй код, ответь на вопрос о наследии Абая и забери 1-ю букву шифра.",
  "Внимание к деталям — ключ к победе. Проверь, насколько хорошо ты знаешь символы Независимости, и получи 2-ю букву.",
  "Казахстан гордится своими атлетами. Вспомни громкие победы на мировой арене и забери 3-ю букву.",
  "Сможешь ли ты разгадать тайны природы Казахстана? Сканируй код и получи 4-ю букву.",
  "Настоящий казахстанец знает традиции своего народа. Пройди испытание и забери 5-ю букву.",
  "Время технологий и стартапов! Взломай цифровой код и получи 6-ю букву.",
  "Включи звук на телефоне (или надень наушники). Угадай великий кюй и забери 7-ю букву.",
  "Казахстан — космическая гавань планеты. Вспомни имена наших героев-космонавтов и получи 8-ю букву.",
  "Почти у цели! Проверь свою память по истории современной столицы и забери 9-ю букву.",
  "Последний рывок! Реши задачу про национальную валюту и получи финальное число шифра."
];

const expectedHints = [
  "Ищи следующий код там, где хранится память веков и история нашей страны.",
  "Отправляйся туда, где рождаются олимпийские чемпионы!",
  "Нас ждут бескрайние степи и горы: ищи место, где собраны все карты от Каспия до Алтая.",
  "Пора подкрепиться! Иди туда, где всегда пахнет свежими баурсаками.",
  "Переносимся в будущее: ищи кабинет, где говорят на языке нулей и единиц.",
  "Прислушайся... Следующая подсказка там, где звучат две струны домбры.",
  "Поднимаем взгляд вверх: ищи кабинет, откуда ближе всего к звездам и Байконуру.",
  "Спускайся к главным воротам нашей школы!",
  "Финишная прямая! Тебя ждет царство цифр и точных расчетов.",
  "Внимание! Собери все 9 букв и 1 число в единый пароль и введи его на финальном плакате у поста охраны / в актовом зале!"
];

const START_HINT = "Первая станция ждет тебя там, где живут слова великого Абая.";
check(exists("index.html"), "Стартовая страница index.html существует");
if (exists("index.html")) {
  const startSource = read("index.html");
  check(startSource.includes(START_HINT), "На стартовой странице есть подсказка к первой станции");
  check(!/href="[^"]*(?:\/s\/|\/f\/|station-|finish\/)/i.test(startSource), "Стартовая страница не ведёт к станциям напрямую");
  check(startSource.includes('name="robots"') && startSource.includes("noindex"), "Стартовая страница закрыта от индексации");
}
check(!exists("data/stations.js"), "Нет общего файла со всеми станциями");
check(!exists("assets/js/home.js"), "Нет скрипта главной страницы");

const stationPages = listPages("s");
const finalPages = listPages("f");
check(stationPages.length === 10, "Найдено 10 изолированных страниц станций");
check(finalPages.length === 1, "Найдена одна изолированная финальная страница");

const stationDataRegex = /<script[^>]*id="station-data"[^>]*>([\s\S]*?)<\/script>/;
const stations = [];
const routes = new Set();
let totalQuestions = 0;
const prompts = new Set();

stationPages.forEach(({ route, page }) => {
  check(/^s\/[0-9a-f]{12,32}\/$/.test(route), page + ": адрес станции случайный и непредсказуемый");
  check(!routes.has(route), page + ": адрес станции не повторяется");
  routes.add(route);
  const source = read(page);
  const match = source.match(stationDataRegex);
  check(Boolean(match), page + ": содержит JSON только своей станции");
  if (!match) return;
  let station;
  try {
    station = JSON.parse(match[1]);
    check(true, page + ": JSON станции корректен");
  } catch (error) {
    check(false, page + ": ошибка JSON — " + error.message);
    return;
  }
  station._route = route;
  station._page = page;
  stations.push(station);
});

stations.sort((a, b) => a.number - b.number);
check(stations.length === 10, "Все 10 JSON-блоков станций прочитаны");

stations.forEach((station, index) => {
  const expected = expectedStations[index] || ["", "", ""];
  const label = "Станция " + (index + 1);
  check(station.number === index + 1, label + ": номер корректен");
  check(station.slug === "station-" + (index + 1), label + ": slug корректен");
  check(station.title === expected[0], label + ": название «" + expected[0] + "»");
  check(station.location === expected[1], label + ": локация «" + expected[1] + "»");
  check(station.secret === expected[2], label + ": секрет «" + expected[2] + "»");
  check(station.intro === expectedDescriptions[index], label + ": описание взято из текстов для печати");
  const expectedQuestionCount = index === 6 ? 1 : 5;
  check(Array.isArray(station.questions) && station.questions.length === expectedQuestionCount, label + ": " + expectedQuestionCount + " вопрос(а)");

  if (Array.isArray(station.questions)) {
    totalQuestions += station.questions.length;
    station.questions.forEach((question, questionIndex) => {
      const qLabel = label + ", вопрос " + (questionIndex + 1);
      check(typeof question.question === "string" && question.question.trim().length > 10, qLabel + ": текст заполнен");
      check(!prompts.has(question.question), qLabel + ": вопрос не повторяется");
      prompts.add(question.question);
      check(Array.isArray(question.options) && question.options.length === 4, qLabel + ": 4 варианта");
      if (Array.isArray(question.options)) {
        check(new Set(question.options).size === 4, qLabel + ": варианты не повторяются");
        check(question.options.every((option) => typeof option === "string" && option.trim()), qLabel + ": варианты заполнены");
      }
      check(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < 4, qLabel + ": индекс ответа корректен");
    });
  }

  check(station.hint && station.hint.text === expectedHints[index], label + ": подсказка взята из текстов для печати");
  check(station.hint && !("nextLocation" in station.hint) && !("nextLabel" in station.hint), label + ": в подсказке нет прямого названия кабинета");
});

check(totalQuestions === 46, "Всего 46 вопросов: 9 станций по 5 и один аудиовопрос на станции 7");
check(stations.map((station) => station.secret).join("") === "ҚАЗАҚСТАН35", "Секреты образуют ҚАЗАҚСТАН35");

if (finalPages.length === 1) {
  check(/^f\/[0-9a-f]{12,32}\/$/.test(finalPages[0].route), "Адрес финальной страницы случайный");
  check(!routes.has(finalPages[0].route), "Адрес финала не совпадает с адресом станции");
  const finishSource = read(finalPages[0].page);
  check(finishSource.includes('id="finish-form"'), "Финальная страница содержит форму");
  check(finishSource.includes('id="finish-password"'), "Финальная страница содержит поле пароля");
  check(finishSource.includes('id="team-name"'), "Финальная страница содержит название команды");
  check(finishSource.includes('id="team-grade"'), "Финальная страница содержит класс");
  check(finishSource.includes('id="team-members"'), "Финальная страница содержит участников");
  check(/не закрывайте страницу/i.test(finishSource), "Финальная форма просит не закрывать страницу");
  check(!/toggle-password|password-toggle/.test(finishSource), "На финале нет переключателя показа пароля");
}

if (exists("assets/js/finish.js")) {
  const finishScript = read("assets/js/finish.js");
  check(finishScript.includes("Не закрывайте эту страницу"), "Экран финала просит не закрывать страницу");
  check(finishScript.includes("Покажите этот экран организаторам"), "Экран финала просит показать результат организаторам");
  check(!/НЕ отправлен|не отправлен организаторам|Результат отправлен/i.test(finishScript), "На финале нет сообщений о статусе отправки");
  check(!/toggle|password-toggle/i.test(finishScript), "На финале нет переключателя пароля");
}

const htmlPages = ["index.html", "404.html", ...stationPages.map((item) => item.page), ...finalPages.map((item) => item.page)];
htmlPages.forEach((page) => {
  check(exists(page), "Страница существует: " + page);
  if (!exists(page)) return;
  const source = read(page);
  check(source.includes('lang="ru"'), page + ": указан язык");
  check(source.includes('name="viewport"'), page + ": есть viewport");
  check(source.includes('name="robots"') && source.includes("noindex"), page + ": запрещена индексация");
  check(source.includes("assets/css/styles.css"), page + ": подключены стили");

  const anchors = [...source.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((match) => match[1]);
  check(
    anchors.every((href) => href.startsWith("#")),
    page + ": нет ссылок на другие страницы (только внутристраничный skip-link)"
  );
  check(!/href="[^"]*(?:index\.html|\/s\/|\/f\/|station-|finish\/)/i.test(source), page + ": нет скрытых переходов между страницами");
  check(!/localStorage|sessionStorage|data-progress|storage-note|finish-collected|header-progress/i.test(source), page + ": нет сохранения прогресса и счётчиков");
  check(!/toggle-password|password-toggle/i.test(source), page + ": нет переключателя показа пароля");

  const references = [...source.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((reference) => !/^(?:https?:|mailto:|tel:|#|data:)/i.test(reference));
  references.forEach((reference) => {
    const clean = reference.split("#")[0].split("?")[0];
    if (!clean) return;
    const target = path.resolve(path.dirname(path.join(ROOT, page)), clean);
    check(fs.existsSync(target), page + ": существует ресурс " + reference);
  });
});

if (exists("config/config.js")) {
  const configSandbox = { window: {} };
  vm.createContext(configSandbox);
  try {
    vm.runInContext(read("config/config.js"), configSandbox);
    const config = configSandbox.window.QUEST_CONFIG;
    check(config && typeof config === "object", "config/config.js задаёт window.QUEST_CONFIG");
    if (config) {
      check(/^https:\/\/[^/]+\//.test(config.siteUrl), "siteUrl — публичный https-адрес");
      check(!/localhost|127\.0\.0\.1|USERNAME/i.test(config.siteUrl), "siteUrl не содержит временный адрес");
      check(typeof config.googleAppsScriptUrl === "string", "Есть поле googleAppsScriptUrl");
      check(typeof config.station7AudioPath === "string", "Есть путь к аудио станции 7");
      check(!config.station7AudioPath.startsWith("/"), "Путь к аудио работает в подпапке GitHub Pages");
      check(exists(config.station7AudioPath), "Аудиофайл станции 7 существует");
      if (exists(config.station7AudioPath)) {
        const audio = fs.readFileSync(path.join(ROOT, config.station7AudioPath));
        check(audio.length > 1000000, "Аудиофайл станции 7 содержит полноценную запись");
        const isMp3 = audio.subarray(0, 3).toString() === "ID3" || (audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0);
        check(isMp3, "Аудио станции 7 — MP3");
      }
      check(config.station7AudioPath === "assets/audio/station-7-kui.mp3", "Станция 7 использует нейтральный путь к аудио");
      check(!config.station7AudioPath.toLowerCase().includes("adai"), "Имя аудиофайла не раскрывает название кюя");
      if (exists(config.station7AudioPath)) {
        const audioBytes = fs.readFileSync(path.join(ROOT, config.station7AudioPath));
        const kuyNeedle = Buffer.from("\u0410\u0434\u0430\u0439", "utf8");
        check(!audioBytes.includes(kuyNeedle) && !audioBytes.includes(Buffer.from("adai", "utf8")), "Метаданные аудио не раскрывают название кюя");
      }
    }
  } catch (error) {
    errors.push("Ошибка в config/config.js: " + error.message);
  }
} else {
  errors.push("Отсутствует config/config.js");
}

[
  "assets/js/core.js",
  "assets/js/station.js",
  "assets/js/finish.js",
  "scripts/google-apps-script.gs"
].forEach(parseScript);

const coreSource = exists("assets/js/core.js") ? read("assets/js/core.js") : "";
check(coreSource.includes('FINAL_PASSWORD = "Қазақстан35"'), "Финальный пароль корректен");
check(!/header-progress/.test(read("assets/css/styles.css")), "В стилях не осталось счётчика с часами");
["assets/js/core.js", "assets/js/station.js", "assets/js/finish.js"].forEach((file) => {
  const source = read(file);
  check(!/localStorage|sessionStorage|indexedDB/.test(source), file + ": не сохраняет данные на устройстве");
});
check(!coreSource.includes("Собрано") && !coreSource.includes("progress"), "В общем скрипте нет логики прогресса");

const kuyTitle = "\u0410\u0434\u0430\u0439";
const station7 = stations.find((station) => station.number === 7);
if (station7) {
  const page = read(station7._page);
  check(page.includes('id="quest-audio"'), "Станция 7 содержит аудиоплеер");
  check(station7.questions.length === 1 && station7.questions[0].question === "Какой кюй вы прослушали?", "Станция 7: один вопрос на узнавание кюя");
  check(station7.questions[0].options[station7.questions[0].correct] === kuyTitle, "Станция 7: правильный вариант — название кюя");
  check(page.split(kuyTitle).length - 1 === 1, "Название кюя упоминается только один раз — в варианте ответа");
}
const publicTexts = [
  "index.html",
  ...stationPages.map((item) => item.page),
  ...finalPages.map((item) => item.page),
  "404.html",
  "assets/js/core.js",
  "assets/js/station.js",
  "assets/js/finish.js",
  "config/config.js",
  "README.md"
];
check(
  publicTexts.every((file) => file === station7?._page || !read(file).includes(kuyTitle)),
  "Название кюя не упоминается в других публичных файлах"
);

check(exists("scripts/generate-qr.py"), "Генератор QR-кодов существует");
if (exists("scripts/generate-qr.py")) {
  const qrSource = read("scripts/generate-qr.py");
  check(qrSource.includes("localhost"), "QR-скрипт отсекает localhost");
  check(qrSource.includes("print-sheet.html"), "QR-скрипт создаёт лист для печати");
  check(qrSource.includes("load_station_pages"), "QR-скрипт находит изолированные страницы");
  check(qrSource.includes("ROUTE_PATTERN"), "QR-скрипт проверяет случайные адреса");
  check(qrSource.includes("Не публикуйте"), "QR-скрипт предупреждает о приватности кодов");
  check(qrSource.includes("start-poster.html"), "QR-скрипт создаёт стартовый плакат");
  check(qrSource.includes("start.png"), "QR-скрипт создаёт QR стартовой страницы");
}

check(exists("robots.txt") && read("robots.txt").includes("Disallow: /"), "robots.txt закрывает индексацию");
check(exists(".github/workflows/deploy.yml"), "Workflow GitHub Pages существует");
check(exists(".nojekyll"), "Файл .nojekyll существует");
check(exists("README.md"), "README.md существует");
check(exists("scripts/google-apps-script.gs"), "Обработчик Google Apps Script существует");
if (exists("scripts/google-apps-script.gs")) {
  const gasSource = read("scripts/google-apps-script.gs");
  check(!gasSource.includes("stationsCompleted"), "Google Sheets не ждёт сохранённый прогресс станций");
  check(!gasSource.includes("Собранные элементы"), "Google Sheets не содержит колонку собранных элементов");
}

if (exists("qr-codes/manifest.json")) {
  try {
    const manifest = JSON.parse(read("qr-codes/manifest.json"));
    check(manifest.count === 12, "QR-манифест содержит 12 кодов: старт, 10 станций, финал");
    check(manifest.private === true, "QR-манифест помечен как приватный");
    const expectedUrls = new Set([
      manifest.baseUrl,
      ...stations.map((station) => manifest.baseUrl + station._route),
      ...finalPages.map((item) => manifest.baseUrl + item.route)
    ]);
    check(exists("qr-codes/start.png") && exists("qr-codes/start.svg"), "Есть QR стартовой страницы");
    check(exists("qr-codes/start-poster.html"), "Есть стартовый плакат с QR");
    check(exists("qr-codes/start-poster-background.jpg"), "Есть фон стартового плаката");
    check(exists("assets/images/start-poster.jpg"), "Исходный макет стартового плаката сохранён в проекте");
    check(
      manifest.codes.every((code) => expectedUrls.has(code.url)),
      "QR-коды указывают на актуальные случайные страницы"
    );
  } catch (error) {
    errors.push("Ошибка в qr-codes/manifest.json: " + error.message);
  }
}

console.log("Проверено пунктов: " + checks.length);
if (errors.length) {
  console.error("\nНайдены ошибки (" + errors.length + "):");
  errors.forEach((error) => console.error("  ✗ " + error));
  process.exit(1);
}
console.log("✓ Все проверки пройдены.");
