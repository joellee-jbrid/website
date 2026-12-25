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

function setUpPackage() {
  const section = document.getElementById("package");
  const stage = section.querySelector(".package__stage");
  const content = stage.querySelector(".wrap");
  const diagram = section.querySelector(".diagram");
  const outline = section.querySelector(".diagram__outline");
  const lead = section.querySelector(".diagram__lead");
  const fill = section.querySelector(".diagram__fill");
  const note = section.querySelector(".package__note");
  const parts = [...section.querySelectorAll(".part")].map((element) => ({
    element,
    frame: element.querySelector(".part__frame"),
    dot: element.querySelector(".part__dot"),
    point: element.querySelector(".part__point"),
    title: element.querySelector(".part__title"),
    short: element.querySelector(".part__short"),
    full: element.querySelector(".part__full"),
  }));
  const animated = [outline, lead, fill, note, ...parts.flatMap((part) => Object.values(part))];

  const wide = window.matchMedia("(min-width: 960px)");
  const stillness = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Where each of the five stages rests, as a share of the scroll distance.
  // Movement happens only between one rest and the next.
  const RESTS = [[0, 0.08], [0.2, 0.32], [0.43, 0.55], [0.66, 0.78], [0.9, 1]];
  const TITLE_EQUAL = 0.72; // title size when all parts are equal, relative to open
  const TITLE_SIDE = 0.56; // title size beside an open part

  let mode = "";
  let size = {};
  let states = [];
  let queued = false;

  const clamp = (value) => Math.min(1, Math.max(0, value));
  const mix = (a, b, t) => a + (b - a) * t;

  function setMode(next) {
    mode = next;
    section.classList.toggle("is-scroll", mode === "scroll");
    section.classList.toggle("is-stack", mode === "stack");
    animated.forEach((element) => element.removeAttribute("style"));
  }

  // Works out every size once, so scrolling only changes transforms and opacity.
  function measure() {
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = diagram.clientWidth;
    const gap = 2 * rem;
    const pad = Math.max(2 * rem, width * 0.032);
    const inset = 2.5 * rem;
    const top = 2.25 * rem;
    const shared = width - 2 * gap;
    const side = shared * 0.24;
    const open = shared - 2 * side;

    section.style.setProperty("--side-width", `${side}px`);
    section.style.setProperty("--open-width", `${open}px`);
    section.style.setProperty("--full-width", `${Math.min(open - 2 * pad, 34 * rem)}px`);

    const tallest = (key) => Math.max(...parts.map((part) => part[key].offsetHeight));
    const title = tallest("title");
    const fullTop = top + title + 0.875 * rem;
    const shortGap = 0.625 * rem;
    const panel = fullTop + tallest("full") + pad;
    const outlineBottom = top + title * TITLE_EQUAL + shortGap + tallest("short") + 2.5 * rem;
    const height = Math.max(panel, outlineBottom);

    section.style.setProperty("--panel-height", `${panel}px`);
    section.style.setProperty("--outline-height", `${outlineBottom + 3 * rem}px`);
    section.style.setProperty("--diagram-height", `${height}px`);

    const gutter = lead.offsetWidth;
    size = { width, gap, pad, top, title, fullTop, shortGap, gutter, noteShift: outlineBottom - height };

    const row = (widths, start) => {
      const lefts = [start];
      widths.slice(0, 2).forEach((w, i) => lefts.push(lefts[i] + w + gap));
      return lefts;
    };
    const opened = (i) => ({
      lefts: row([0, 1, 2].map((n) => (n === i ? open : side)), 0),
      open: [0, 1, 2].map((n) => Number(n === i)),
      scales: [0, 1, 2].map((n) => (n === i ? 1 : TITLE_SIDE)),
      complete: 0,
    });
    const equal = (w, start, complete) => ({
      lefts: row([w, w, w], start), open: [0, 0, 0], scales: Array(3).fill(TITLE_EQUAL), complete,
    });
    states = [
      equal(shared / 3, 0, 0),
      opened(0), opened(1), opened(2),
      equal((shared - 2 * inset) / 3, inset, 1),
    ];
    // The amber line ends at the point it has reached.
    states.forEach((state, i) => {
      state.fill = i === 0 ? 0 : i === 4 ? gutter + width : gutter + state.lefts[i - 1];
    });

    return content.offsetHeight + 2 * rem <= stage.clientHeight;
  }

  // 0 to 4: whole numbers are the five stages, fractions are the moves between them.
  function stageAt(progress) {
    for (let i = 0; i < 4; i += 1) {
      const from = RESTS[i][1];
      const to = RESTS[i + 1][0];
      if (progress <= from) return i;
      if (progress < to) {
        const t = (progress - from) / (to - from);
        return i + t * t * (3 - 2 * t);
      }
    }
    return 4;
  }

  const distance = () => section.offsetHeight - stage.offsetHeight;

  function drawScroll() {
    const progress = clamp((stage.getBoundingClientRect().top - section.getBoundingClientRect().top) / distance());
    const at = stageAt(progress);
    const from = states[Math.min(3, Math.floor(at))];
    const to = states[Math.min(3, Math.floor(at)) + 1];
    const t = at - Math.min(3, Math.floor(at));
    const { gutter, width, pad, top, title, fullTop, shortGap, noteShift } = size;

    const filled = mix(from.fill, to.fill, t);
    const complete = mix(from.complete, to.complete, t);
    fill.style.transform = `scaleX(${filled / (gutter + width)})`;
    // Once the file is complete, the line stays inside its outline.
    const clip = gutter * complete;
    fill.style.clipPath = `inset(-1px 0 -1px ${clip}px)`;
    lead.style.opacity = 0.4 * (1 - complete);
    const arrive = clamp((complete - 0.5) / 0.5);
    outline.style.opacity = arrive;
    note.style.opacity = arrive;
    note.style.transform = `translateY(${noteShift}px)`;

    parts.forEach((part, i) => {
      const left = mix(from.lefts[i], to.lefts[i], t);
      const open = mix(from.open[i], to.open[i], t);
      const scale = mix(from.scales[i], to.scales[i], t);
      const x = pad * open;
      const fullShown = clamp((open - 0.8) / 0.2);
      const shortShown = clamp(1 - open / 0.35);

      part.element.style.transform = `translateX(${left}px)`;
      part.frame.style.transform = `scale(${open})`;
      part.frame.style.opacity = clamp(open * 4);
      part.dot.style.setProperty("--reached", clamp((filled - gutter - left + 12) / 12));
      part.title.style.transform = `translate(${x}px, ${top}px) scale(${scale})`;
      part.short.style.transform = `translate(${x}px, ${top + title * scale + shortGap}px)`;
      part.short.style.opacity = shortShown;
      part.short.style.visibility = shortShown ? "visible" : "hidden";
      part.full.style.transform = `translate(${pad}px, ${fullTop + 8 * (1 - fullShown)}px)`;
      part.full.style.opacity = fullShown;
      part.full.style.visibility = fullShown ? "visible" : "hidden";
      setExpanded(part, open > 0.5);
    });
  }

  function drawStack() {
    const line = diagram.getBoundingClientRect();
    diagram.style.setProperty("--fill", clamp((window.innerHeight * 0.7 - line.top) / line.height));
    parts.forEach((part) => {
      if (part.element.getBoundingClientRect().top < window.innerHeight * 0.7) openStacked(part);
    });
  }

  function openStacked(part) {
    part.element.classList.add("is-open");
    setExpanded(part, true);
  }

  function setExpanded(part, expanded) {
    const value = String(expanded);
    if (part.point.getAttribute("aria-expanded") !== value) part.point.setAttribute("aria-expanded", value);
  }

  function draw() {
    queued = false;
    if (mode === "scroll") drawScroll();
    if (mode === "stack") drawStack();
  }

  function queueDraw() {
    if (queued || !mode) return;
    queued = true;
    requestAnimationFrame(draw);
  }

  function arrange() {
    if (stillness.matches) {
      setMode("");
      return;
    }
    if (wide.matches) {
      setMode("scroll");
      // A very short window, or very large text, gets the stacked version instead.
      if (!measure()) setMode("stack");
    } else {
      setMode("stack");
    }
    draw();
  }

  parts.forEach((part, i) => {
    part.point.addEventListener("click", () => {
      if (mode === "scroll") {
        const [start, end] = RESTS[i + 1];
        const header = parseFloat(getComputedStyle(stage).top);
        const sectionTop = section.getBoundingClientRect().top + window.scrollY - header;
        window.scrollTo({ top: sectionTop + distance() * ((start + end) / 2), behavior: "smooth" });
      } else {
        openStacked(part);
        part.title.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    });
  });

  window.addEventListener("scroll", queueDraw, { passive: true });
  window.addEventListener("resize", arrange);
  stillness.addEventListener("change", arrange);
  if (document.fonts) document.fonts.ready.then(arrange);
  arrange();

  // The section is now taller, so a link straight to a later section needs a fresh start.
  const target = window.location.hash.length > 1 && document.getElementById(window.location.hash.slice(1));
  if (target) target.scrollIntoView({ behavior: "instant" });
}

setUpPackage();
