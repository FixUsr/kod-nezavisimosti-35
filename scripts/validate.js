#!/usr/bin/env node
/*
 * Проверка целостности проекта перед публикацией.
 * Запуск: node scripts/validate.js
 * Внешние зависимости не нужны.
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
    return source;
  } catch (error) {
    errors.push("Синтаксическая ошибка в " + relativePath + ": " + error.message);
    return source;
  }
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

const sandbox = { window: {} };
vm.createContext(sandbox);
parseScript("data/stations.js");
try {
  vm.runInContext(read("data/stations.js"), sandbox);
} catch (error) {
  errors.push("Не удалось выполнить data/stations.js: " + error.message);
}

const stations = sandbox.window.QUEST_STATIONS;
check(Array.isArray(stations), "data/stations.js содержит массив станций");
check(Array.isArray(stations) && stations.length === 10, "Количество станций равно 10");

if (Array.isArray(stations)) {
  const prompts = new Set();
  let totalQuestions = 0;

  stations.forEach((station, index) => {
    const expected = expectedStations[index] || ["", "", ""];
    check(station.number === index + 1, "Номер станции " + (index + 1) + " корректен");
    check(station.slug === "station-" + (index + 1), "Slug станции " + (index + 1) + " корректен");
    check(station.title === expected[0], "Название станции " + (index + 1) + ": " + expected[0]);
    check(station.location === expected[1], "Локация станции " + (index + 1) + ": " + expected[1]);
    check(station.secret === expected[2], "Секретный элемент станции " + (index + 1) + ": " + expected[2]);
    check(typeof station.intro === "string" && station.intro.length > 50, "Вступление станции " + (index + 1) + " заполнено");
    check(Array.isArray(station.questions) && station.questions.length === 5, "На станции " + (index + 1) + " ровно 5 вопросов");

    if (Array.isArray(station.questions)) {
      totalQuestions += station.questions.length;
      station.questions.forEach((question, questionIndex) => {
        const label = "Станция " + (index + 1) + ", вопрос " + (questionIndex + 1);
        check(typeof question.question === "string" && question.question.trim().length > 10, label + ": текст вопроса заполнен");
        check(!prompts.has(question.question), label + ": вопрос не повторяется");
        prompts.add(question.question);
        check(Array.isArray(question.options) && question.options.length === 4, label + ": четыре варианта ответа");
        if (Array.isArray(question.options)) {
          check(new Set(question.options).size === 4, label + ": варианты не повторяются");
          check(question.options.every((option) => typeof option === "string" && option.trim().length > 0), label + ": все варианты заполнены");
        }
        check(Number.isInteger(question.correct) && question.correct >= 0 && question.correct < 4, label + ": индекс правильного ответа корректен");
      });
    }

    check(station.hint && typeof station.hint.text === "string" && station.hint.text.length > 20, "Подсказка станции " + (index + 1) + " заполнена");
    if (index < 9) {
      check(station.hint.nextSlug === "station-" + (index + 2), "Подсказка станции " + (index + 1) + " ведёт к станции " + (index + 2));
      check(station.hint.nextLocation === expectedStations[index + 1][1], "Локация в подсказке станции " + (index + 1) + " совпадает");
    } else {
      check(station.hint.nextSlug === "finish", "Подсказка станции 10 ведёт к финалу");
      check(station.hint.nextLocation === "Финальная страница", "Подсказка станции 10 указывает на финальную страницу");
    }
  });

  check(totalQuestions === 50, "Всего 50 вопросов");
  check(stations.map((station) => station.secret).join("") === "ҚАЗАҚСТАН35", "Секретные элементы образуют ҚАЗАҚСТАН35");
}

if (exists("config/config.js")) {
  const configSandbox = { window: {} };
  vm.createContext(configSandbox);
  try {
    vm.runInContext(read("config/config.js"), configSandbox);
    const config = configSandbox.window.QUEST_CONFIG;
    check(config && typeof config === "object", "config/config.js задаёт window.QUEST_CONFIG");
    if (config) {
      check(typeof config.siteUrl === "string", "В конфиге есть siteUrl");
      check(typeof config.googleAppsScriptUrl === "string", "В конфиге есть googleAppsScriptUrl");
      check(typeof config.station7AudioPath === "string" && config.station7AudioPath.length > 0, "В конфиге задан путь к аудио станции 7");
      check(!config.station7AudioPath.startsWith("/"), "Путь к аудио не начинается со слэша (совместимость с подпапкой GitHub Pages)");
      check(exists(config.station7AudioPath), "Аудиофайл станции 7 существует: " + config.station7AudioPath);
    }
  } catch (error) {
    errors.push("Ошибка в config/config.js: " + error.message);
  }
} else {
  errors.push("Отсутствует config/config.js");
}

[
  "assets/js/core.js",
  "assets/js/home.js",
  "assets/js/station.js",
  "assets/js/finish.js",
  "scripts/google-apps-script.gs"
].forEach(parseScript);

const coreSource = exists("assets/js/core.js") ? read("assets/js/core.js") : "";
check(coreSource.includes('FINAL_PASSWORD = "Қазақстан35"'), "Финальный пароль в core.js: Қазақстан35");

const pages = ["index.html"];
for (let i = 1; i <= 10; i += 1) pages.push("station-" + i + "/index.html");
pages.push("finish/index.html");

pages.forEach((page) => {
  check(exists(page), "Страница существует: " + page);
  if (!exists(page)) return;
  const source = read(page);
  check(source.includes('lang="ru"'), page + ": указан язык страницы");
  check(source.includes('name="viewport"'), page + ": есть viewport для телефонов");
  check(source.includes("assets/css/styles.css"), page + ": подключены стили");
  check(source.includes("assets/js/core.js"), page + ": подключён общий скрипт");

  const references = [...source.matchAll(/(?:href|src)="([^"]+)"/g)]
    .map((match) => match[1])
    .filter((reference) => !/^(?:https?:|mailto:|tel:|#|data:)/i.test(reference));

  references.forEach((reference) => {
    const clean = reference.split("#")[0].split("?")[0];
    if (!clean) return;
    const target = path.resolve(path.dirname(path.join(ROOT, page)), clean);
    check(fs.existsSync(target), page + ": существует ссылка " + reference);
  });
});

for (let i = 1; i <= 10; i += 1) {
  const page = "station-" + i + "/index.html";
  if (!exists(page)) continue;
  const source = read(page);
  check(source.includes('data-station="station-' + i + '"'), page + ": привязана станция " + i);
  check(source.includes('data-secret-locked'), page + ": секрет скрыт до прохождения");
  check(source.includes("station.js"), page + ": подключена логика станции");
}

check(exists("station-7/index.html") && read("station-7/index.html").includes("quest-audio"), "Станция 7 содержит аудиоплеер");
check(exists("assets/audio/station-7-placeholder.mp3"), "Тестовый MP3 станции 7 существует");
if (exists("assets/audio/station-7-placeholder.mp3")) {
  const audio = fs.readFileSync(path.join(ROOT, "assets/audio/station-7-placeholder.mp3"));
  check(audio.length > 10000, "Тестовый MP3 не пустой (более 10 КБ)");
  const isMp3 = audio.subarray(0, 3).toString() === "ID3" || (audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0);
  check(isMp3, "Аудиофайл станции 7 является MP3");
}

check(exists("scripts/generate-qr.py"), "Скрипт генерации QR-кодов существует");
if (exists("scripts/generate-qr.py")) {
  const qrSource = read("scripts/generate-qr.py");
  check(qrSource.includes("localhost"), "QR-скрипт отсекает localhost");
  check(qrSource.includes("print-sheet.html"), "QR-скрипт создаёт лист для печати");
  check(qrSource.includes("TARGET_PNG_SIZE"), "QR-скрипт создаёт PNG высокого разрешения");
  check(qrSource.includes("write_svg"), "QR-скрипт создаёт SVG");
}

check(exists(".github/workflows/deploy.yml"), "Workflow GitHub Pages существует");
check(exists(".nojekyll"), "Файл .nojekyll существует");
check(exists("README.md"), "README.md существует");
check(exists("scripts/google-apps-script.gs"), "Обработчик Google Apps Script существует");

if (exists("qr-codes/manifest.json")) {
  try {
    const manifest = JSON.parse(read("qr-codes/manifest.json"));
    check(/^https:\/\//.test(manifest.baseUrl), "QR-манифест использует https-адрес");
    check(!/localhost|127\.0\.0\.1|USERNAME|example\./i.test(manifest.baseUrl), "QR-манифест не содержит временный адрес");
    check(manifest.codes && manifest.codes.length === 11, "QR-манифест содержит 11 кодов");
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
