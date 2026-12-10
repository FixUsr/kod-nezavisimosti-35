/*
 * Финальная страница: проверка пароля, данные команды, фиксация времени
 * и отправка результата в Google Apps Script Web App.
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
  var toggleButton = document.getElementById("toggle-password");
  var submitButton = document.getElementById("submit-result");
  var collectedChips = document.getElementById("finish-collected");
  var submitting = false;

  renderCollectedChips();

  if (toggleButton && passwordInput) {
    toggleButton.addEventListener("click", function () {
      var show = passwordInput.type === "password";
      passwordInput.type = show ? "text" : "password";
      toggleButton.textContent = show ? "Скрыть" : "Показать";
      toggleButton.setAttribute("aria-label", show ? "Скрыть пароль" : "Показать пароль");
      passwordInput.focus();
    });
  }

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

  var existingRecord = App.getFinishRecord();
  if (existingRecord && existingRecord.team && existingRecord.completedAt) {
    renderCompletion(existingRecord, false);
  }

  function renderCollectedChips() {
    if (!collectedChips) return;
    collectedChips.innerHTML = "";
    var progress = App.getProgress();
    var byNumber = {};
    Object.keys(progress.completed).forEach(function (slug) {
      var record = progress.completed[slug];
      byNumber[record.number] = record;
    });
    for (var number = 1; number <= App.TOTAL_STATIONS; number += 1) {
      var record = byNumber[number];
      var chip = App.createElement("span", "finish-chip" + (record ? " is-unlocked" : ""));
      chip.textContent = record ? record.secret : "?";
      chip.setAttribute(
        "title",
        record
          ? "Станция " + number + " · " + record.title + " — элемент получен"
          : "Станция " + number + " — ещё не пройдена"
      );
      collectedChips.appendChild(chip);
    }
    collectedChips.appendChild(App.createElement(
      "span",
      "finish-collected-count",
      "Собрано " + App.completedCount() + " из " + App.TOTAL_STATIONS
    ));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    if (!form.reportValidity()) return;

    var password = passwordInput.value;
    if (!App.checkPassword(password)) {
      passwordInput.setAttribute("aria-invalid", "true");
      showFormStatus(
        "error",
        "Пароль неверный. Проверьте порядок букв, казахские символы и попробуйте снова. Подсказки к ответу нет."
      );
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
      completedAtLocal: App.formatAlmatyDate(completedAt),
      delivery: {
        status: "pending",
        attemptedAt: completedAt,
        sentAt: null,
        error: null
      }
    };

    submitting = true;
    submitButton.disabled = true;
    submitButton.textContent = "Проверяем и отправляем…";
    showFormStatus("pending", "Пароль верный. Фиксируем время завершения и отправляем результат…");

    App.saveFinishRecord(record);
    var delivery = await deliverResult(record);
    record.delivery = delivery;
    App.saveFinishRecord(record);

    submitting = false;
    submitButton.disabled = false;
    submitButton.textContent = "Завершить квест";
    renderCompletion(record, true);
  }

  async function deliverResult(record) {
    var endpoint = String(config.googleAppsScriptUrl || "").trim();
    var attemptedAt = new Date().toISOString();

    if (!endpoint) {
      return {
        status: "not-configured",
        attemptedAt: attemptedAt,
        sentAt: null,
        error: "В config/config.js не указан адрес Google Apps Script."
      };
    }

    var endpointUrl;
    try {
      endpointUrl = new URL(endpoint);
      if (endpointUrl.protocol !== "https:") throw new Error("Адрес обработчика должен начинаться с https://");
    } catch (error) {
      return {
        status: "failed",
        attemptedAt: attemptedAt,
        sentAt: null,
        error: "Некорректный адрес обработчика в config/config.js."
      };
    }

    var collected = App.collectedElements();
    var payload = {
      submissionId: record.submissionId,
      quest: "Код Независимости — 35",
      team: record.team,
      grade: record.grade,
      members: record.members,
      password: App.FINAL_PASSWORD,
      completedAt: record.completedAt,
      completedAtLocal: record.completedAtLocal,
      stationsCompleted: collected.length,
      collected: collected.map(function (item) {
        return item.number + ":" + item.secret;
      }),
      pageUrl: window.location.href
    };

    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timeout = controller ? window.setTimeout(function () { controller.abort(); }, 20000) : null;

    try {
      var response = await fetch(endpointUrl.href, {
        method: "POST",
        mode: "cors",
        redirect: "follow",
        cache: "no-store",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        signal: controller ? controller.signal : undefined
      });

      var rawText = await response.text();
      if (!response.ok) {
        throw new Error("HTTP " + response.status);
      }

      var result = null;
      try {
        result = JSON.parse(rawText);
      } catch (error) {
        throw new Error("Обработчик вернул неожиданный ответ.");
      }

      if (!result || result.ok !== true) {
        throw new Error(result && result.error ? String(result.error) : "Обработчик не подтвердил запись.");
      }

      return {
        status: "sent",
        attemptedAt: attemptedAt,
        sentAt: new Date().toISOString(),
        error: null
      };
    } catch (error) {
      var reason = error && error.name === "AbortError"
        ? "истекло время ожидания"
        : (error && error.message ? error.message : "неизвестная ошибка сети");
      return {
        status: "failed",
        attemptedAt: attemptedAt,
        sentAt: null,
        error: "Не удалось получить подтверждение отправки: " + reason + "."
      };
    } finally {
      if (timeout) window.clearTimeout(timeout);
    }
  }

  function renderCompletion(record, shouldScroll) {
    if (!finishView || !formSection) return;
    formSection.hidden = true;
    finishView.hidden = false;
    finishView.innerHTML = "";
    finishView.classList.add("is-visible");

    var delivery = record.delivery || { status: "pending" };
    var sent = delivery.status === "sent";
    var notConfigured = delivery.status === "not-configured";

    var kicker = App.createElement(
      "p",
      "finish-kicker",
      sent ? "Результат у организаторов" : "Квест завершён"
    );
    var title = App.createElement("h2", "finish-title", "Финиш! Пароль верный");
    var intro = App.createElement(
      "p",
      "finish-intro",
      "Команда «" + record.team + "» прошла цифровой квест «Код Независимости — 35»."
    );

    var timeCard = App.createElement("div", "time-card");
    timeCard.appendChild(App.createElement("span", "time-card-label", "Время завершения"));
    timeCard.appendChild(App.createElement("strong", "time-card-value", App.formatAlmatyDate(record.completedAt)));
    timeCard.appendChild(App.createElement("span", "time-card-note", "Зафиксировано на устройстве команды"));

    var deliveryClass = sent
      ? "is-sent"
      : notConfigured
        ? "is-warning"
        : delivery.status === "pending"
          ? "is-pending"
          : "is-error";
    var deliveryBox = App.createElement("div", "delivery-box " + deliveryClass);
    deliveryBox.setAttribute("role", "status");
    var deliveryHeading = "Отправка не подтверждена";
    if (sent) {
      deliveryHeading = "Результат отправлен организаторам";
    } else if (notConfigured) {
      deliveryHeading = "Результат НЕ отправлен организаторам";
    } else if (delivery.status === "pending") {
      deliveryHeading = "Отправка ещё не завершена";
    }
    var deliveryTitle = App.createElement("h3", "delivery-title", deliveryHeading);
    var deliveryText = App.createElement("p", "delivery-text");
    if (sent) {
      deliveryText.textContent = "Google Apps Script подтвердил запись результата. Время завершения зафиксировано.";
    } else if (notConfigured) {
      deliveryText.textContent = "Пароль верный, но результат не отправлен организаторам: адрес отправки не настроен. Данные сохранены только на этом устройстве. Организатору нужно указать URL Google Apps Script в config/config.js.";
    } else if (delivery.status === "pending") {
      deliveryText.textContent = "Пароль верный. Отправка результата ещё не завершена — нажмите кнопку ниже, чтобы повторить.";
    } else {
      deliveryText.textContent = (delivery.error || "Не удалось получить подтверждение отправки.") +
        " Результат сохранён на этом устройстве. Проверьте интернет и попробуйте снова — повторная отправка не создаст дубль.";
    }
    deliveryBox.appendChild(deliveryTitle);
    deliveryBox.appendChild(deliveryText);

    var details = App.createElement("dl", "team-summary");
    addSummaryRow(details, "Команда", record.team);
    addSummaryRow(details, "Класс", record.grade);
    addSummaryRow(details, "Участники", record.members);
    addSummaryRow(details, "Пароль", "Қазақстан35");
    addSummaryRow(
      details,
      "Собрано станций",
      String(App.collectedElements().length) + " из " + String(App.TOTAL_STATIONS)
    );
    addSummaryRow(
      details,
      "ID результата",
      String(record.submissionId || "—").slice(0, 8).toUpperCase()
    );

    var actions = App.createElement("div", "finish-actions");
    var endpointConfigured = String(App.getConfig().googleAppsScriptUrl || "").trim() !== "";
    if (!sent && (!notConfigured || endpointConfigured)) {
      var retry = App.createElement("button", "button button-primary", "Повторить отправку");
      retry.type = "button";
      retry.addEventListener("click", function () {
        retry.disabled = true;
        retry.textContent = "Отправляем…";
        deliveryBox.className = "delivery-box is-pending";
        deliveryTitle.textContent = "Отправляем результат…";
        deliveryText.textContent = "Не закрывайте страницу.";
        deliverResult(record).then(function (result) {
          record.delivery = result;
          App.saveFinishRecord(record);
          renderCompletion(record, true);
        });
      });
      actions.appendChild(retry);
    }

    finishView.appendChild(kicker);
    finishView.appendChild(title);
    finishView.appendChild(intro);
    finishView.appendChild(timeCard);
    finishView.appendChild(deliveryBox);
    finishView.appendChild(details);
    if (actions.childNodes.length) finishView.appendChild(actions);
    finishView.appendChild(App.createElement(
      "p",
      "finish-note",
      "Прогресс и результат хранятся в localStorage этого браузера. Это удобно для прохождения, но не защищает данные от изменения на устройстве."
    ));
    finishView.setAttribute("tabindex", "-1");
    finishView.focus({ preventScroll: true });
    App.updateShell();

    if (shouldScroll) {
      window.setTimeout(function () {
        finishView.scrollIntoView({
          behavior: reducedMotion() ? "auto" : "smooth",
          block: "start"
        });
      }, 80);
    }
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
