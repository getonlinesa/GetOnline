// Highlight today's line on the trading hours board, using South African time.
(function () {
  var name = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Africa/Johannesburg" }).format(new Date());
  var day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(name);

  document.querySelectorAll(".hours [data-days]").forEach(function (row) {
    if (row.getAttribute("data-days").split(" ").indexOf(String(day)) !== -1) {
      row.classList.add("today");
      row.setAttribute("aria-current", "date");
    }
  });
})();
