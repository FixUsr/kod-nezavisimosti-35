/*
 * Логика одной станции. Страница ничего не сохраняет: после перезагрузки
 * или повторного сканирования QR-кода станция начинается с первого вопроса.
 */
(function () {
  "use strict";

  var App = window.QuestApp;
  var dataNode = document.getElementById("station-data");
  var station = null;
  var busy = false;
  var currentIndex = 0;
  var audioElement = null;

  try {
    station = dataNode ? JSON.parse(dataNode.textContent) : null;
  } catch (error) {
    station = null;
  }

  if (!station || !station.slug) {
    showFatalError("Не удалось загрузить данные станции. Отсканируйте QR-код ещё раз или сообщите организатору.");
    return;
  }

  var config = App.getConfig();
  var quizPanel = document.getElementById("quiz-panel");
  var successPanel = document.getElementById("success-panel");
  var audioCard = document.getElementById("audio-card");

  fillStationHeader();
  setupAudio();
  renderQuestion(0, false);

  window.addEventListener("pagehide", function () { stopAudio(true); });
  window.addEventListener("beforeunload", function () { stopAudio(true); });
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stopAudio(false);
  });

  function fillStationHeader() {
    document.title = "Станция " + station.number + " · " + station.title + " — Код Независимости 35";
    setText("[data-station-number]", String(station.number).padStart(2, "0"));
    setText("[data-station-title]", station.title);
    setText("[data-station-theme]", station.theme);
    setText("[data-station-intro]", station.intro);
    var seal = document.querySelector("[data-station-seal]");
    if (seal) seal.textContent = String(station.number).padStart(2, "0");
    var locationChip = document.querySelector("[data-station-location]");
    if (locationChip) locationChip.textContent = "Локация: " + station.location;
    var secretHint = document.querySelector("[data-secret-locked]");
    if (secretHint) secretHint.hidden = false;
    var questionCount = document.querySelector("[data-question-count]");
    if (questionCount) {
      var count = station.questions.length;
      var word = count % 10 === 1 && count % 100 !== 11
        ? "вопрос"
        : (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14)
          ? "вопроса"
          : "вопросов");
      questionCount.textContent = count + " " + word;
    }
  }

  function setText(selector, text) {
    var node = document.querySelector(selector);
    if (node) node.textContent = text;
  }

  function setupAudio() {
    if (station.slug !== "station-7" || !audioCard) return;

    audioCard.hidden = false;
    audioElement = document.getElementById("quest-audio");
    var audioStatus = document.getElementById("audio-status");
    var audioPath = config.station7AudioPath || "assets/audio/station-7-kui.mp3";
    var audioUrl = App.resolveAsset(audioPath);

    if (!audioElement) return;
    audioElement.src = audioUrl;
    audioElement.addEventListener("error", function () {
      if (audioStatus) {
        audioStatus.textContent = "Аудиофайл не загрузился. Проверьте путь к файлу в config/config.js.";
        audioStatus.hidden = false;
      }
    });
    audioElement.addEventListener("play", function () {
      if (audioStatus) {
        audioStatus.textContent = "Идёт воспроизведение. Название кюя нужно выбрать ниже.";
        audioStatus.hidden = false;
      }
    });
  }

  function stopAudio(clearSource) {
    if (audioElement) {
      try { audioElement.pause(); } catch (error) { /* no-op */ }
      if (clearSource) {
        try {
          audioElement.removeAttribute("src");
          audioElement.load();
        } catch (error) {
          // Некоторые мобильные браузеры не дают очистить источник — достаточно паузы.
        }
      }
    }
    if (navigator.mediaSession) {
      try { navigator.mediaSession.metadata = null; } catch (error) { /* no-op */ }
    }
  }

  function renderQuestion(index, shouldScroll) {
    if (index < 0 || index >= station.questions.length) {
      renderSuccess();
      return;
    }

    currentIndex = index;
    busy = false;
    quizPanel.hidden = false;
    quizPanel.innerHTML = "";

    var head = App.createElement("div", "quiz-head");
    var counter = App.createElement(
      "p",
      "quiz-counter",
      "Вопрос " + (index + 1) + " из " + station.questions.length
    );
    var dots = App.createElement("div", "quiz-dots");
    dots.setAttribute("aria-hidden", "true");
    station.questions.forEach(function (_, dotIndex) {
      var dot = App.createElement("span", "quiz-dot");
      if (dotIndex < index) dot.classList.add("is-done");
      if (dotIndex === index) dot.classList.add("is-current");
      dots.appendChild(dot);
    });
    head.appendChild(counter);
    head.appendChild(dots);

    var question = station.questions[index];
    var heading = App.createElement("h2", "question-title", question.question);
    heading.id = "question-title";

    var options = App.createElement("div", "answer-list");
    options.setAttribute("role", "group");
    options.setAttribute("aria-labelledby", "question-title");

    var feedback = App.createElement("p", "quiz-feedback");
    feedback.id = "quiz-feedback";
    feedback.setAttribute("aria-live", "polite");
    options.setAttribute("aria-describedby", "quiz-feedback");

    var letters = ["А", "Б", "В", "Г"];
    question.options.forEach(function (optionText, optionIndex) {
      var button = App.createElement("button", "answer-option");
      button.type = "button";
      button.setAttribute("data-option", String(optionIndex));
      var letter = App.createElement("span", "answer-letter", letters[optionIndex] || "•");
      letter.setAttribute("aria-hidden", "true");
      var text = App.createElement("span", "answer-text", optionText);
      button.appendChild(letter);
      button.appendChild(text);
      button.addEventListener("click", function () {
        handleAnswer(optionIndex, button, options, feedback);
      });
      options.appendChild(button);
    });

    var footer = App.createElement("div", "quiz-footer");
    footer.appendChild(App.createElement(
      "p",
      "quiz-tip",
      "Ошибиться можно — попробуйте снова. Правильный ответ не подсвечивается."
    ));

    quizPanel.appendChild(head);
    quizPanel.appendChild(heading);
    quizPanel.appendChild(options);
    quizPanel.appendChild(feedback);
    quizPanel.appendChild(footer);
    quizPanel.classList.add("is-entering");
    window.setTimeout(function () {
      quizPanel.classList.remove("is-entering");
    }, 30);

    var firstOption = options.querySelector(".answer-option");
    if (firstOption && index > 0) {
      firstOption.focus({ preventScroll: true });
    }
    if (shouldScroll) {
      window.setTimeout(function () {
        quizPanel.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "start"
        });
      }, 80);
    }
  }

  function handleAnswer(optionIndex, button, optionsContainer, feedback) {
    if (busy) return;
    var question = station.questions[currentIndex];
    if (!question) return;

    if (optionIndex !== question.correct) {
      busy = true;
      button.classList.add("is-wrong");
      button.setAttribute("aria-invalid", "true");
      feedback.className = "quiz-feedback is-error";
      feedback.textContent = "Пока неверно. Попробуйте другой вариант — правильный ответ мы не подсказываем.";
      window.setTimeout(function () {
        button.classList.remove("is-wrong");
        button.removeAttribute("aria-invalid");
        busy = false;
      }, 750);
      return;
    }

    busy = true;
    button.classList.add("is-correct");
    button.setAttribute("aria-pressed", "true");
    feedback.className = "quiz-feedback is-success";
    feedback.textContent = "Верно! Идём дальше.";
    optionsContainer.querySelectorAll("button").forEach(function (item) {
      item.disabled = true;
    });

    var nextIndex = currentIndex + 1;
    currentIndex = nextIndex;

    window.setTimeout(function () {
      if (nextIndex >= station.questions.length) {
        renderSuccess();
      } else {
        renderQuestion(nextIndex, true);
      }
    }, 820);
  }

  function renderSuccess() {
    stopAudio(false);
    var lockedBadge = document.querySelector("[data-secret-locked]");
    if (lockedBadge) lockedBadge.hidden = true;
    quizPanel.hidden = true;
    successPanel.hidden = false;
    successPanel.innerHTML = "";
    successPanel.classList.add("is-visible");

    var badge = App.createElement("p", "success-kicker", "Станция пройдена");
    var title = App.createElement("h2", "success-title", "Есть! Элемент кода открыт");

    var secretGrid = App.createElement("div", "success-grid");
    var secretCard = App.createElement("div", "secret-card");
    secretCard.appendChild(App.createElement("p", "card-label", "Секретный элемент"));
    var token = App.createElement("div", "secret-token", station.secret);
    token.setAttribute("aria-label", "Секретный элемент: " + station.secret);
    secretCard.appendChild(token);
    secretCard.appendChild(App.createElement(
      "p",
      "secret-caption",
      "Станция " + station.number + " · " + station.title
    ));

    var hintCard = App.createElement("div", "hint-card");
    hintCard.appendChild(App.createElement("p", "card-label card-label-gold", "Куда идти дальше?"));
    hintCard.appendChild(App.createElement("p", "hint-text", station.hint.text));

    secretGrid.appendChild(secretCard);
    secretGrid.appendChild(hintCard);

    successPanel.appendChild(badge);
    successPanel.appendChild(title);
    successPanel.appendChild(secretGrid);
    successPanel.setAttribute("tabindex", "-1");
    successPanel.focus({ preventScroll: true });

    window.setTimeout(function () {
      successPanel.classList.add("has-revealed");
      successPanel.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "start"
      });
    }, 120);
  }

  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function showFatalError(message) {
    var panel = document.getElementById("quiz-panel");
    if (!panel) return;
    panel.innerHTML = "";
    panel.appendChild(App.createElement("h2", "question-title", "Что-то пошло не так"));
    panel.appendChild(App.createElement("p", "fatal-message", message));
  }
})();
