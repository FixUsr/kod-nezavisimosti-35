/*
 * Главная страница: прогресс, собранные элементы и карта станций.
 */
(function () {
  "use strict";

  var App = window.QuestApp;
  var stations = App.getStations();
  var progress = App.getProgress();
  var count = Object.keys(progress.completed).length;

  renderProgress();
  renderStations();
  renderHeroAction();

  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    progress = App.getProgress();
    count = Object.keys(progress.completed).length;
    renderProgress();
    renderStations();
    renderHeroAction();
    App.updateShell();
  });

  function renderProgress() {
    var grid = document.getElementById("letters-grid");
    var dashboardCount = document.querySelector("[data-dashboard-count]");
    var dashboardBar = document.querySelector("[data-dashboard-bar]");
    var dashboardText = document.querySelector("[data-dashboard-text]");
    var progressTrack = document.getElementById("progress-track");

    if (dashboardCount) dashboardCount.textContent = String(count);
    if (dashboardBar) {
      dashboardBar.style.width = Math.round((count / stations.length) * 100) + "%";
    }
    if (progressTrack) {
      progressTrack.setAttribute("aria-valuenow", String(count));
    }
    if (dashboardText) {
      dashboardText.textContent = count + " из " + stations.length + " станций";
    }
    if (!grid) return;

    grid.innerHTML = "";
    stations.forEach(function (station) {
      var complete = Boolean(progress.completed[station.slug]);
      var tile = App.createElement("div", "letter-tile" + (complete ? " is-unlocked" : ""));
      tile.setAttribute(
        "aria-label",
        complete
          ? "Станция " + station.number + " пройдена, элемент " + station.secret
          : "Станция " + station.number + " ещё не пройдена"
      );

      var index = App.createElement("span", "letter-index", String(station.number).padStart(2, "0"));
      var value = App.createElement("span", "letter-value", complete ? station.secret : "?");
      var label = App.createElement("span", "letter-label", complete ? station.title : "Закрыто");
      if (station.slug === "station-10") tile.classList.add("is-final");

      tile.appendChild(index);
      tile.appendChild(value);
      tile.appendChild(label);
      grid.appendChild(tile);
    });

    var cta = document.getElementById("progress-cta");
    if (!cta) return;
    cta.innerHTML = "";

    if (count >= stations.length) {
      var finish = App.createElement("a", "button button-primary button-wide", "Собрать пароль и завершить квест");
      finish.href = App.linkTo("finish/index.html");
      cta.appendChild(finish);
      cta.appendChild(App.createElement(
        "p",
        "cta-note",
        "Все элементы на месте: ҚАЗАҚСТАН и 35. Введите пароль на финальной странице."
      ));
      return;
    }

    var nextStation = stations.find(function (station) {
      return !progress.completed[station.slug];
    }) || stations[0];
    var continueLink = App.createElement(
      "a",
      "button button-primary button-wide",
      count ? "Продолжить со станции " + nextStation.number : "Начать квест"
    );
    continueLink.href = App.linkTo(nextStation.slug + "/index.html");
    cta.appendChild(continueLink);
    cta.appendChild(App.createElement(
      "p",
      "cta-note",
      count
        ? "Можно продолжить с любой станции — порядок не ограничен."
        : "Откройте станцию 1 или отсканируйте QR-код на любой локации."
    ));
  }

  function renderStations() {
    var grid = document.getElementById("station-grid");
    if (!grid) return;
    grid.innerHTML = "";

    stations.forEach(function (station) {
      var complete = Boolean(progress.completed[station.slug]);
      var card = App.createElement("a", "station-card" + (complete ? " is-complete" : ""));
      card.href = App.linkTo(station.slug + "/index.html");

      var top = App.createElement("div", "station-card-top");
      var number = App.createElement("span", "station-card-number", String(station.number).padStart(2, "0"));
      var status = App.createElement("span", "status-pill" + (complete ? " is-complete" : ""), complete ? "Пройдена" : "Впереди");
      top.appendChild(number);
      top.appendChild(status);

      var title = App.createElement("h3", "station-card-title", station.title);
      var meta = App.createElement("p", "station-card-theme", station.theme);
      var location = App.createElement("p", "station-card-location");
      var pin = App.createElement("span", "location-pin", "●");
      pin.setAttribute("aria-hidden", "true");
      location.appendChild(pin);
      location.appendChild(document.createTextNode(station.location));

      var bottom = App.createElement("div", "station-card-bottom");
      var secret = App.createElement("span", "station-card-secret");
      if (complete) {
        secret.classList.add("is-unlocked");
        secret.appendChild(document.createTextNode("Элемент: "));
        var strong = App.createElement("strong", "", station.secret);
        secret.appendChild(strong);
      } else {
        secret.textContent = "Элемент скрыт";
      }
      var arrow = App.createElement("span", "station-card-arrow", "→");
      arrow.setAttribute("aria-hidden", "true");
      bottom.appendChild(secret);
      bottom.appendChild(arrow);

      card.appendChild(top);
      card.appendChild(title);
      card.appendChild(meta);
      card.appendChild(location);
      card.appendChild(bottom);
      grid.appendChild(card);
    });
  }

  function renderHeroAction() {
    var action = document.getElementById("hero-cta");
    if (!action) return;
    if (count >= stations.length) {
      action.textContent = "Ввести финальный пароль";
      action.href = App.linkTo("finish/index.html");
      return;
    }
    var nextStation = stations.find(function (station) {
      return !progress.completed[station.slug];
    }) || stations[0];
    action.textContent = count ? "Продолжить квест" : "Начать квест";
    action.href = App.linkTo(nextStation.slug + "/index.html");
  }
})();
