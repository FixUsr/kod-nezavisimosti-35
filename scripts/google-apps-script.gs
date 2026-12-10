/**
 * GOOGLE APPS SCRIPT ДЛЯ ПРИЁМА РЕЗУЛЬТАТОВ КВЕСТА
 * «Код Независимости — 35»
 *
 * Как подключить — см. README.md, раздел «Отправка результатов в Google Sheets».
 *
 * Кратко:
 * 1. Создайте Google Таблицу и лист «Результаты».
 * 2. Расширения → Apps Script → вставьте этот код.
 * 3. Разверните как веб-приложение: «Запуск от имени: Я»,
 *    «Доступ: Все, у кого есть ссылка».
 * 4. Скопируйте URL вида https://script.google.com/macros/s/..../exec
 *    в config/config.js → googleAppsScriptUrl.
 */

var SHEET_NAME = "Результаты";
var QUEST_ID = "Код Независимости — 35";
var EXPECTED_PASSWORD = "Қазақстан35";
var TIME_ZONE = "Asia/Almaty";

var HEADERS = [
  "ID заявки",
  "Дата и время завершения (Алматы)",
  "Дата и время завершения (ISO)",
  "Команда",
  "Класс",
  "Участники",
  "Пароль",
  "Станций пройдено",
  "Собранные элементы",
  "Страница отправки",
  "Получено сервером (Алматы)",
  "Получено сервером (ISO)"
];

function doGet() {
  return jsonResponse({
    ok: true,
    service: "quest-results",
    quest: QUEST_ID,
    message: "Обработчик работает. Отправляйте результаты методом POST."
  });
}

function doPost(event) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);

    if (!event || !event.postData || !event.postData.contents) {
      throw new Error("Пустой запрос.");
    }

    var data = JSON.parse(event.postData.contents);
    validatePayload_(data);

    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    if (!spreadsheet) {
      throw new Error("Скрипт должен быть привязан к Google Таблице.");
    }

    var sheet = spreadsheet.getSheetByName(SHEET_NAME);
    if (!sheet) {
      sheet = spreadsheet.insertSheet(SHEET_NAME);
    }
    ensureHeader_(sheet);

    var submissionId = String(data.submissionId).trim();
    var existingId = findSubmissionRow_(sheet, submissionId);
    if (existingId > 0) {
      // Повторная отправка того же результата не создаёт дубль.
      return jsonResponse({ ok: true, duplicate: true, row: existingId });
    }

    var receivedAt = new Date();
    var completedAt = data.completedAt ? new Date(data.completedAt) : receivedAt;
    if (isNaN(completedAt.getTime())) {
      completedAt = receivedAt;
    }

    var collected = Array.isArray(data.collected)
      ? data.collected.map(function (item) { return String(item); }).join(", ")
      : "";

    sheet.appendRow([
      submissionId,
      data.completedAtLocal || formatDate_(completedAt),
      completedAt.toISOString(),
      cleanText_(data.team, 80),
      cleanText_(data.grade, 40),
      cleanText_(data.members, 500),
      EXPECTED_PASSWORD,
      Number(data.stationsCompleted) || 0,
      collected,
      cleanText_(data.pageUrl, 500),
      formatDate_(receivedAt),
      receivedAt.toISOString()
    ]);

    var row = sheet.getLastRow();
    styleDataRow_(sheet, row);
    return jsonResponse({ ok: true, row: row });
  } catch (error) {
    return jsonResponse({
      ok: false,
      error: error && error.message ? String(error.message) : "Неизвестная ошибка."
    });
  } finally {
    try {
      lock.releaseLock();
    } catch (ignored) {
      // Блокировка могла не успеть установиться.
    }
  }
}

function validatePayload_(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Некорректный формат данных.");
  }
  if (data.quest !== QUEST_ID) {
    throw new Error("Неизвестный квест.");
  }
  if (!data.submissionId || !String(data.submissionId).trim()) {
    throw new Error("Не указан ID заявки.");
  }
  if (!data.team || !String(data.team).trim()) {
    throw new Error("Не указано название команды.");
  }
  if (!data.grade || !String(data.grade).trim()) {
    throw new Error("Не указан класс.");
  }
  if (!data.members || !String(data.members).trim()) {
    throw new Error("Не указаны участники.");
  }
  if (data.password !== EXPECTED_PASSWORD) {
    throw new Error("Неверный финальный пароль.");
  }
}

function ensureHeader_(sheet) {
  var current = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  var matches = HEADERS.every(function (header, index) {
    return String(current[index] || "") === header;
  });
  if (matches) return;

  sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
  sheet.getRange(1, 1, 1, HEADERS.length)
    .setFontWeight("bold")
    .setBackground("#063a5b")
    .setFontColor("#ffffff")
    .setVerticalAlignment("middle");
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 220);
  sheet.setColumnWidth(2, 200);
  sheet.setColumnWidth(3, 220);
  sheet.setColumnWidth(4, 160);
  sheet.setColumnWidth(5, 90);
  sheet.setColumnWidth(6, 260);
  sheet.setColumnWidth(7, 140);
  sheet.setColumnWidth(8, 120);
  sheet.setColumnWidth(9, 180);
  sheet.setColumnWidth(10, 300);
  sheet.setColumnWidth(11, 200);
  sheet.setColumnWidth(12, 220);
  sheet.getRange(1, 1, sheet.getMaxRows(), HEADERS.length)
    .setVerticalAlignment("top")
    .setWrap(true);
}

function findSubmissionRow_(sheet, submissionId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < ids.length; i += 1) {
    if (String(ids[i][0]) === submissionId) return i + 2;
  }
  return 0;
}

function styleDataRow_(sheet, row) {
  // Лёгкое чередование фона помогает читать таблицу организатору.
  if (row % 2 === 0) {
    sheet.getRange(row, 1, 1, HEADERS.length).setBackground("#f2fbfe");
  }
}

function cleanText_(value, maxLength) {
  return String(value || "").trim().slice(0, maxLength);
}

function formatDate_(date) {
  return Utilities.formatDate(date, TIME_ZONE, "dd.MM.yyyy HH:mm:ss");
}

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}
