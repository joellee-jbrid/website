/* ---------- Fade in ---------- */

// Blocks below the first screen fade in once, as they arrive.
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("fade-in");
      observer.unobserve(entry.target);
    }
  });

  document.querySelectorAll("[data-fade]").forEach((block) => {
    if (block.getBoundingClientRect().top > window.innerHeight) observer.observe(block);
  });
}

/* ---------- Comparison table ---------- */

function setUpCompare() {
  const table = document.querySelector(".compare__table");
  const choices = document.querySelector(".compare__choices");
  const buttons = [...choices.querySelectorAll("button")];

  function show(option) {
    table.dataset.shown = option;
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.show === option)));
  }

  buttons.forEach((button) => button.addEventListener("click", () => show(button.dataset.show)));
  show("1");
  table.classList.add("is-paired");
  choices.hidden = false;

  if (!("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    table.classList.add("is-drawing");
    observer.disconnect();
  }, { rootMargin: "0px 0px -25% 0px" });
  observer.observe(table);
}

setUpCompare();

/* ---------- Package diagram ---------- */

// The page always scrolls normally. While the section is pinned, the scroll
// position only chooses which of five stages shows; styles.css does the rest.
function setUpPackage() {
  const LAST = 4; // stages are 0 to 4
  const SETTLE_ZONE = 32; // pixels either side of a change where the page does not rest
  const SETTLE_WAIT = 160; // milliseconds without scrolling before the page settles
  const FAST = 300; // passing a stage in fewer milliseconds than this is a fast scroll

  const section = document.getElementById("package");
  const stage = section.querySelector(".package__stage");
  const content = stage.querySelector(".wrap");
  const diagram = section.querySelector(".diagram");
  const note = section.querySelector(".package__note");
  const markers = [...section.querySelectorAll(".package__markers button")];
  const parts = [...section.querySelectorAll(".part")].map((element) => ({
    element,
    point: element.querySelector(".part__point"),
    title: element.querySelector(".part__title"),
    short: element.querySelector(".part__short"),
    full: element.querySelector(".part__full"),
  }));

  const wide = window.matchMedia("(min-width: 768px)");
  const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");

  let mode = "";
  let current = -1;
  let goal = null; // stage chosen with a click, until the page arrives there
  let queued = false;
  let touching = false;
  let timer = 0;
  let last = { y: window.scrollY, time: 0 };

  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

  /* ----- Sizes: worked out once, never while scrolling ----- */

  function setMode(next) {
    mode = next;
    current = -1;
    goal = null;
    section.classList.remove("is-ready");
    section.classList.toggle("is-scroll", mode === "scroll");
    section.classList.toggle("is-stack", mode === "stack");
    section.removeAttribute("style");
    section.removeAttribute("data-stage");
    parts.forEach((part) => part.element.classList.remove("is-active", "is-reached"));
  }

  // Returns false if the content does not fit the screen.
  function measure() {
    const set = (values) => {
      for (const [name, value] of Object.entries(values)) section.style.setProperty(`--${name}`, value);
    };
    const tallest = (key) => Math.max(...parts.map((part) => part[key].offsetHeight));

    const width = diagram.clientWidth;
    const edge = parseFloat(getComputedStyle(content).paddingLeft);
    const gap = clamp(width * 0.025, 12, 32);
    const part = (width - 2 * gap) / 3;
    const pad = clamp(part * 0.08, 14, 32);
    const text = part - 2 * pad;

    // The title is as large as the longest one allows.
    set({ title: 100 });
    const longest = Math.max(...parts.map((item) => item.title.offsetWidth)) / 100;
    const title = Math.min(44, text / longest);
    const titleEqual = clamp(18 / title, 0.74, 1);
    const titleSide = clamp(16 / title, 0.62, 1);
    const titleTop = pad + 8;
    set({ width, edge, part, pad, text, title, column: part + gap, "title-equal": titleEqual, "title-side": titleSide, "title-top": titleTop });

    const line = parts[0].title.offsetHeight;
    const shortTop = titleTop + line * titleEqual + 10;
    const fullTop = titleTop + line + 14;
    const panel = fullTop + tallest("full") + pad;
    const outlineTop = 40; // matches top: -2.5rem
    const outline = outlineTop + shortTop + tallest("short") + pad;
    const noteTop = outline - outlineTop + 24;
    const height = Math.max(panel, noteTop + note.offsetHeight);
    set({
      "short-top": shortTop,
      "full-top": fullTop,
      panel,
      outline,
      outset: Math.min(edge * 0.6, 36),
      "note-top": diagram.offsetTop + noteTop,
      "diagram-height": `${height}px`,
    });

    return title >= 18 && content.offsetHeight <= stage.offsetHeight - 32;
  }

  /* ----- Pinned stages ----- */

  const step = () => (section.offsetHeight - stage.offsetHeight) / (LAST + 1);
  const pinTop = () => parseFloat(getComputedStyle(stage).top);
  const offset = () => pinTop() - section.getBoundingClientRect().top;

  function show(next) {
    if (next === current) return;
    current = next;
    section.dataset.stage = next;
    parts.forEach((part, i) => {
      part.element.classList.toggle("is-active", next === i + 1);
      part.element.classList.toggle("is-reached", next >= i + 1);
      part.point.setAttribute("aria-expanded", String(next === i + 1));
    });
    markers.forEach((marker, i) => {
      if (i === next) marker.setAttribute("aria-current", "step");
      else marker.removeAttribute("aria-current");
    });
  }

  const stageHere = () => clamp(Math.floor(offset() / step()), 0, LAST);

  function follow() {
    const now = performance.now();
    const speed = Math.abs(window.scrollY - last.y) / Math.max(1, now - last.time);
    last = { y: window.scrollY, time: now };

    const here = stageHere();
    if (goal !== null) {
      if (here === goal) goal = null;
      return;
    }
    // In a fast scroll, wait: the right stage shows as soon as the page slows.
    if (speed < step() / FAST) show(here);
  }

  function goTo(next) {
    goal = next;
    show(next);
    const top = window.scrollY + section.getBoundingClientRect().top - pinTop() + step() * (next + 0.5);
    window.scrollTo({ top, behavior: "smooth" });
  }

  // Runs once scrolling has stopped. The stage itself is never halfway; this
  // moves the page just clear of the point where one stage changes to the next.
  function settle() {
    if (mode !== "scroll" || touching) return;
    goal = null;
    show(stageHere());
    const size = step();
    const change = Math.round(offset() / size);
    const past = offset() - change * size;
    if (change < 1 || change > LAST || Math.abs(past) >= SETTLE_ZONE) return;
    const to = past < 0 ? -SETTLE_ZONE - 1 : SETTLE_ZONE + 1;
    window.scrollBy({ top: to - past, behavior: "smooth" });
  }

  function waitToSettle() {
    clearTimeout(timer);
    timer = setTimeout(settle, SETTLE_WAIT);
  }

  /* ----- Vertical list ----- */

  function light() {
    const middle = window.innerHeight / 2;
    const line = diagram.getBoundingClientRect();
    section.style.setProperty("--fill", clamp((middle - line.top) / line.height, 0, 1));
    [...parts.map((part) => part.element), note].forEach((element) => {
      if (element.getBoundingClientRect().top < middle) element.classList.add("is-lit");
    });
  }

  /* ----- Events ----- */

  function draw() {
    queued = false;
    if (mode === "scroll") follow();
    if (mode === "stack") light();
  }

  function onScroll() {
    if (!mode) return;
    if (mode === "scroll") waitToSettle();
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  }

  function arrange() {
    if (stillness.matches) {
      setMode("");
      return;
    }
    setMode(wide.matches ? "scroll" : "stack");
    if (mode === "scroll" && !measure()) setMode("stack");
    if (mode === "stack") light();
    else show(stageHere());
    section.getBoundingClientRect(); // apply the sizes before transitions are allowed
    section.classList.add("is-ready");
  }

  parts.forEach((part, i) => {
    part.point.addEventListener("click", () => goTo(i + 1));
    part.title.addEventListener("click", () => mode === "scroll" && goTo(i + 1));
  });
  markers.forEach((marker, i) => marker.addEventListener("click", () => goTo(i)));

  // A visitor who scrolls during a jump takes over at once.
  const takeOver = () => { goal = null; };
  window.addEventListener("wheel", takeOver, { passive: true });
  window.addEventListener("touchstart", () => { touching = true; takeOver(); }, { passive: true });
  ["touchend", "touchcancel"].forEach((name) => window.addEventListener(name, (event) => {
    touching = event.touches.length > 0;
    waitToSettle();
  }, { passive: true }));

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", arrange);
  stillness.addEventListener("change", arrange);
  if (document.fonts) document.fonts.ready.then(arrange);
  arrange();

  // The section is now taller, so a link straight to a later section needs a fresh start.
  const target = window.location.hash.length > 1 && document.getElementById(window.location.hash.slice(1));
  if (target) target.scrollIntoView({ behavior: "instant" });
}

setUpPackage();
