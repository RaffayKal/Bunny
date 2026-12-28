(function () {
  try {
    if (localStorage.getItem("bunny_theme") === "dark") {
      document.documentElement.classList.add("dark", "admin-dark");
      document.documentElement.style.colorScheme = "dark";
    }
  } catch (e) {}
})();
