// Shared navbar behaviour for every page with <header id="navbar"><nav>…</nav></header>.
// On narrow screens (phones, small tablets) the buttons fold into a ☰ menu
// instead of running off the edge of the screen. Wide screens are unchanged.
(function () {
  const BREAKPOINT = 860; // px - below this the full button row doesn't fit

  const css = `
    #navbarMenuToggle { display: none; }
    @media (max-width: ${BREAKPOINT}px) {
      #navbar { flex-wrap: wrap; row-gap: 0.75rem; padding-left: 1rem; padding-right: 1rem; }
      #navbarMenuToggle {
        display: inline-flex; align-items: center; justify-content: center;
        width: 2.5rem; height: 2.5rem; border-radius: 0.75rem;
        border: 1px solid currentColor; border-color: rgba(127, 127, 127, 0.45);
        background: transparent; color: inherit; cursor: pointer;
      }
      #navbar > nav { display: none; width: 100%; flex-direction: column; align-items: stretch; gap: 0.5rem; }
      #navbar.nav-open > nav { display: flex; }
      #navbar > nav > * { margin: 0 !important; width: 100%; justify-content: flex-start; padding: 0.5rem 0.75rem !important; }
      #navbar > nav select { flex: 1; }
    }
  `;

  const ICON_MENU = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
  const ICON_CLOSE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function setup() {
    const header = document.getElementById("navbar");
    const nav = header && header.querySelector("nav");
    if (!nav || document.getElementById("navbarMenuToggle")) return;

    const style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);

    if (!nav.id) nav.id = "navbarMenu";
    const toggle = document.createElement("button");
    toggle.id = "navbarMenuToggle";
    toggle.type = "button";
    toggle.setAttribute("aria-controls", nav.id);

    function setOpen(open) {
      header.classList.toggle("nav-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      toggle.innerHTML = open ? ICON_CLOSE : ICON_MENU;
    }

    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      setOpen(!header.classList.contains("nav-open"));
    });
    // Close when tapping outside the navbar or pressing Escape.
    document.addEventListener("click", (event) => {
      if (!header.contains(event.target)) setOpen(false);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setOpen(false);
    });

    header.insertBefore(toggle, nav);
    setOpen(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setup);
  } else {
    setup();
  }
})();
