/*
 * Общие утилиты квеста «Код Независимости — 35».
 * Страницы ничего не сохраняют: каждое открытие QR-кода начинает станцию заново.
 */
(function () {
  "use strict";

  var FINAL_PASSWORD = "Қазақстан35";

  var DEFAULT_CONFIG = {
    siteUrl: "",
    googleAppsScriptUrl: "",
    station7AudioPath: "assets/audio/station-7-kui.mp3"
  };

  function getConfig() {
    return Object.assign({}, DEFAULT_CONFIG, window.QUEST_CONFIG || {});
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

  function initShell() {
    document.documentElement.classList.add("js");
    document.querySelectorAll("[data-current-year]").forEach(function (node) {
      node.textContent = String(new Date().getFullYear());
    });
  }

  window.QuestApp = {
    FINAL_PASSWORD: FINAL_PASSWORD,
    getConfig: getConfig,
    siteRoot: siteRoot,
    resolveAsset: resolveAsset,
    normalizePassword: normalizePassword,
    checkPassword: checkPassword,
    formatAlmatyDate: formatAlmatyDate,
    makeId: makeId,
    createElement: createElement,
    initShell: initShell
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initShell);
  } else {
    initShell();
  }
})();
