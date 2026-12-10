/*
 * Общая логика проекта «Код Независимости — 35».
 * Без фреймворков и внешних зависимостей.
 */
(function () {
  "use strict";

  var STORAGE_KEY = "kod-nezavisimosti-35:progress:v1";
  var FINAL_PASSWORD = "Қазақстан35";
  var MEMORY_STORAGE = null;
  var memoryOnly = false;

  var DEFAULT_CONFIG = {
    siteUrl: "",
    googleAppsScriptUrl: "",
    station7AudioPath: "assets/audio/station-7-placeholder.mp3"
  };

  function getConfig() {
    return Object.assign({}, DEFAULT_CONFIG, window.QUEST_CONFIG || {});
  }

  function getStations() {
    return Array.isArray(window.QUEST_STATIONS) ? window.QUEST_STATIONS : [];
  }

  function getStation(slug) {
    return getStations().find(function (station) {
      return station.slug === slug;
    }) || null;
  }

  function siteRoot() {
    var rootAttribute = document.body && document.body.getAttribute("data-root");
    return new URL(rootAttribute || "./", document.baseURI);
  }

  function resolveAsset(path) {
    if (!path) return "";
    if (/^(https?:)?\/\//i.test(path) || /^data:/i.test(path) || /^blob:/i.test(path)) {
      return path;
    }
    return new URL(path.replace(/^\.\//, ""), siteRoot()).href;
  }

  function linkTo(path) {
    return new URL(path, siteRoot()).href;
  }

  function emptyProgress() {
    return {
      version: 1,
      completed: {},
      stationState: {},
      finish: null,
      updatedAt: new Date().toISOString()
    };
  }

  function readRaw() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      return raw || null;
    } catch (error) {
      memoryOnly = true;
      return MEMORY_STORAGE;
    }
  }

  function writeRaw(value) {
    MEMORY_STORAGE = value;
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
      return true;
    } catch (error) {
      memoryOnly = true;
      return false;
    }
  }

  function sanitizeProgress(value) {
    var progress = emptyProgress();
    if (!value || typeof value !== "object") return progress;

    var stations = getStations();
    var known = {};
    stations.forEach(function (station) {
      known[station.slug] = station;
    });

    if (value.completed && typeof value.completed === "object") {
      Object.keys(value.completed).forEach(function (slug) {
        var station = known[slug];
        var record = value.completed[slug];
        if (!station || !record || typeof record !== "object") return;
        progress.completed[slug] = {
          // Секрет всегда берём из данных квеста, а не из изменяемого хранилища.
          secret: station.secret,
          completedAt: typeof record.completedAt === "string"
            ? record.completedAt
            : new Date().toISOString()
        };
      });
    }

    if (value.stationState && typeof value.stationState === "object") {
      Object.keys(value.stationState).forEach(function (slug) {
        var state = value.stationState[slug];
        if (!known[slug] || !state || typeof state !== "object") return;
        var current = Number.isInteger(state.current) ? state.current : 0;
        var correct = Number.isInteger(state.correct) ? state.correct : 0;
        progress.stationState[slug] = {
          current: Math.max(0, Math.min(5, current)),
          correct: Math.max(0, Math.min(5, correct))
        };
      });
    }

    if (value.finish && typeof value.finish === "object") {
      progress.finish = value.finish;
    }

    progress.updatedAt = typeof value.updatedAt === "string"
      ? value.updatedAt
      : new Date().toISOString();
    return progress;
  }

  function getProgress() {
    var raw = readRaw();
    if (!raw) return emptyProgress();
    try {
      return sanitizeProgress(JSON.parse(raw));
    } catch (error) {
      return emptyProgress();
    }
  }

  function saveProgress(progress) {
    progress.updatedAt = new Date().toISOString();
    return writeRaw(JSON.stringify(progress));
  }

  function completeStation(slug) {
    var station = getStation(slug);
    if (!station) return getProgress();

    var progress = getProgress();
    progress.completed[slug] = {
      secret: station.secret,
      completedAt: new Date().toISOString()
    };
    progress.stationState[slug] = { current: 5, correct: 5 };
    saveProgress(progress);
    return progress;
  }

  function saveStationState(slug, current, correct) {
    var progress = getProgress();
    progress.stationState[slug] = {
      current: Math.max(0, Math.min(5, current)),
      correct: Math.max(0, Math.min(5, correct))
    };
    saveProgress(progress);
  }

  function isCompleted(slug) {
    return Boolean(getProgress().completed[slug]);
  }

  function completedCount() {
    return Object.keys(getProgress().completed).length;
  }

  function collectedElements() {
    var progress = getProgress();
    return getStations()
      .filter(function (station) { return Boolean(progress.completed[station.slug]); })
      .map(function (station) {
        return {
          slug: station.slug,
          number: station.number,
          secret: station.secret,
          title: station.title
        };
      });
  }

  function saveFinishRecord(record) {
    var progress = getProgress();
    progress.finish = record;
    saveProgress(progress);
  }

  function getFinishRecord() {
    return getProgress().finish;
  }

  function normalizePassword(value) {
    return String(value || "").normalize("NFC").trim();
  }

  function checkPassword(value) {
    return normalizePassword(value) === FINAL_PASSWORD.normalize("NFC");
  }

  function formatAlmatyDate(value) {
    var date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return "—";
    try {
      return new Intl.DateTimeFormat("ru-RU", {
        timeZone: "Asia/Almaty",
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      }).format(date) + " (Алматы)";
    } catch (error) {
      return date.toLocaleString("ru-RU");
    }
  }

  function formatAlmatyDateShort(value) {
    var date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return "—";
    try {
      return new Intl.DateTimeFormat("ru-RU", {
        timeZone: "Asia/Almaty",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      }).format(date);
    } catch (error) {
      return date.toLocaleString("ru-RU");
    }
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "sub-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  }

  function createElement(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (typeof text === "string") element.textContent = text;
    return element;
  }

  function updateShell() {
    var count = completedCount();
    document.querySelectorAll("[data-progress-count]").forEach(function (node) {
      node.textContent = String(count);
    });
    document.querySelectorAll("[data-progress-aria]").forEach(function (node) {
      node.setAttribute("aria-label", "Пройдено станций: " + count + " из " + getStations().length);
    });
    document.querySelectorAll("[data-current-year]").forEach(function (node) {
      node.textContent = String(new Date().getFullYear());
    });
    if (memoryOnly) {
      var warning = document.querySelector("[data-storage-warning]");
      if (warning) warning.hidden = false;
    }
  }

  function initShell() {
    document.documentElement.classList.add("js");
    updateShell();
  }

  window.QuestApp = {
    FINAL_PASSWORD: FINAL_PASSWORD,
    STORAGE_KEY: STORAGE_KEY,
    getConfig: getConfig,
    getStations: getStations,
    getStation: getStation,
    siteRoot: siteRoot,
    resolveAsset: resolveAsset,
    linkTo: linkTo,
    getProgress: getProgress,
    saveProgress: saveProgress,
    completeStation: completeStation,
    saveStationState: saveStationState,
    isCompleted: isCompleted,
    completedCount: completedCount,
    collectedElements: collectedElements,
    saveFinishRecord: saveFinishRecord,
    getFinishRecord: getFinishRecord,
    normalizePassword: normalizePassword,
    checkPassword: checkPassword,
    formatAlmatyDate: formatAlmatyDate,
    formatAlmatyDateShort: formatAlmatyDateShort,
    makeId: makeId,
    createElement: createElement,
    updateShell: updateShell,
    initShell: initShell,
    isMemoryOnly: function () { return memoryOnly; }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initShell);
  } else {
    initShell();
  }
  window.addEventListener("pageshow", updateShell);
})();
