/*
 * Финальная страница: проверка пароля, данные команды и фиксация времени.
 * После проверки сразу показывается экран для организаторов.
 * Страница ничего не сохраняет; отправка в Apps Script идёт в фоне и не
 * влияет на то, что видит участник.
 */
(function () {
  "use strict";

  var App = window.QuestApp;
  var config = App.getConfig();
  var form = document.getElementById("finish-form");
  var formSection = document.getElementById("finish-form-section");
  var finishView = document.getElementById("finish-view");
  var formStatus = document.getElementById("form-status");
  var passwordInput = document.getElementById("finish-password");
  var submitButton = document.getElementById("submit-result");
  var submitting = false;

  if (form) {
    form.addEventListener("submit", handleSubmit);
    form.addEventListener("input", function () {
      if (passwordInput) passwordInput.removeAttribute("aria-invalid");
      if (formStatus && !formStatus.hidden && formStatus.classList.contains("is-error")) {
        formStatus.hidden = true;
        formStatus.textContent = "";
      }
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (!form.reportValidity()) return;

    if (!App.checkPassword(passwordInput.value)) {
      passwordInput.setAttribute("aria-invalid", "true");
      showFormStatus("error", "Пароль неверный. Проверьте порядок букв, казахские символы и попробуйте снова.");
      passwordInput.focus();
      return;
    }

    var team = document.getElementById("team-name").value.trim();
    var grade = document.getElementById("team-grade").value.trim();
    var members = document.getElementById("team-members").value.trim();

    if (!team || !grade || !members) {
      showFormStatus("error", "Заполните название команды, класс и имена участников.");
      return;
    }

    var completedAt = new Date().toISOString();
    var record = {
      submissionId: App.makeId(),
      team: team,
      grade: grade,
      members: members,
      completedAt: completedAt,
      completedAtLocal: App.formatAlmatyDate(completedAt)
    };

    submitting = true;
    submitButton.disabled = true;
    renderCompletion(record);

    // Отправка не блокирует экран: результат уже зафиксирован для организаторов.
    deliverResult(record);
  }

  function deliverResult(record) {
    var endpoint = String(config.googleAppsScriptUrl || "").trim();
    if (!endpoint) return;

    var endpointUrl;
    try {
      endpointUrl = new URL(endpoint);
      if (endpointUrl.protocol !== "https:") return;
    } catch (error) {
      return;
    }

    var payload = {
      submissionId: record.submissionId,
      quest: "Код Независимости — 35",
      team: record.team,
      grade: record.grade,
      members: record.members,
      password: App.FINAL_PASSWORD,
      completedAt: record.completedAt,
      completedAtLocal: record.completedAtLocal,
      pageUrl: window.location.href
    };

    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timeout = controller ? window.setTimeout(function () { controller.abort(); }, 20000) : null;

    fetch(endpointUrl.href, {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      cache: "no-store",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined
    }).catch(function () {
      // Экран с результатом уже показан организаторам, отправка необязательна.
    }).finally(function () {
      if (timeout) window.clearTimeout(timeout);
    });
  }

  function renderCompletion(record) {
    if (!finishView || !formSection) return;
    formSection.hidden = true;
    finishView.hidden = false;
    finishView.innerHTML = "";
    finishView.classList.add("is-visible");

    var kicker = App.createElement("p", "finish-kicker", "Квест завершён");
    var title = App.createElement("h2", "finish-title", "Финиш! Пароль верный");
    var intro = App.createElement(
      "p",
      "finish-intro",
      "Команда «" + record.team + "» прошла цифровой квест «Код Независимости — 35»."
    );

    var callout = App.createElement("div", "admin-callout");
    callout.setAttribute("role", "status");
    callout.appendChild(App.createElement("h3", "admin-callout-title", "Не закрывайте эту страницу"));
    callout.appendChild(App.createElement(
      "p",
      "admin-callout-text",
      "Покажите этот экран организаторам сейчас — они зафиксируют результат команды и время финиша."
    ));

    var timeCard = App.createElement("div", "time-card");
    timeCard.appendChild(App.createElement("span", "time-card-label", "Время завершения"));
    timeCard.appendChild(App.createElement("strong", "time-card-value", App.formatAlmatyDate(record.completedAt)));
    timeCard.appendChild(App.createElement("span", "time-card-note", "Зафиксировано на устройстве команды"));

    var details = App.createElement("dl", "team-summary");
    addSummaryRow(details, "Команда", record.team);
    addSummaryRow(details, "Класс", record.grade);
    addSummaryRow(details, "Участники", record.members);
    addSummaryRow(details, "Пароль", "Қазақстан35");
    addSummaryRow(
      details,
      "ID результата",
      String(record.submissionId || "—").slice(0, 8).toUpperCase()
    );

    finishView.appendChild(kicker);
    finishView.appendChild(title);
    finishView.appendChild(intro);
    finishView.appendChild(callout);
    finishView.appendChild(timeCard);
    finishView.appendChild(details);
    finishView.setAttribute("tabindex", "-1");
    finishView.focus({ preventScroll: true });

    window.setTimeout(function () {
      finishView.scrollIntoView({
        behavior: reducedMotion() ? "auto" : "smooth",
        block: "start"
      });
    }, 80);
  }

  function reducedMotion() {
    return Boolean(
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function addSummaryRow(list, label, value) {
    var row = App.createElement("div", "summary-row");
    row.appendChild(App.createElement("dt", "", label));
    row.appendChild(App.createElement("dd", "", value));
    list.appendChild(row);
  }

  function showFormStatus(kind, text) {
    if (!formStatus) return;
    formStatus.hidden = false;
    formStatus.className = "form-status is-" + kind;
    formStatus.textContent = text;
  }
})();
