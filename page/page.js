const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const long = (seconds) => `${seconds.toFixed(1)} s`;
const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "version";

let state = { scenes: [], later: [], endings: [] };
let shown; // what is on the big screen: undefined for the live app, or { scene } or { film }
let sending = false;
let offline = false;
let clientProblem = "";

function setProblem(text) {
  $("problem").textContent = text ?? "";
  $("problem").hidden = !text;
}

async function post(name, body = {}) {
  const answer = await fetch(`/api/${name}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  let data;
  try { data = await answer.json(); } catch { data = {}; }
  return { ok: answer.ok, data };
}

async function action(name, body = {}) {
  if (sending || state.busy || offline) return;
  sending = true;
  clientProblem = "";
  draw();
  try {
    const { ok, data } = await post(name, body);
    if (!ok) clientProblem = data.problem ?? "That did not work."; // what did work comes with the news
  } catch {
    clientProblem = "Pickup does not answer.";
  } finally {
    sending = false;
    draw();
  }
}

// What the person does on the live picture goes to the app in the order they did it.
let sent = Promise.resolve();
const touch = (event) => {
  if (state.busy || sending || offline) return;
  if (event.click || typeof event.text === "string" || (event.key && event.key !== "Tab")) {
    if (clientProblem || state.problem || !state.tried) {
      clientProblem = "";
      state = { ...state, problem: undefined, tried: true };
      draw();
    }
  }
  sent = sent.then(async () => {
    const { ok, data } = await post("touch", event);
    if (!ok && data.problem) { clientProblem = data.problem; draw(); }
  }).catch(() => { clientProblem = "Pickup does not answer."; draw(); });
};

const hands = $("hands");
hands.onclick = ({ clientX, clientY }) => {
  const box = $("live").getBoundingClientRect();
  if (!box.width || !box.height) return;
  const x = Math.min(1280, Math.max(0, ((clientX - box.x) / box.width) * 1280));
  const y = Math.min(720, Math.max(0, ((clientY - box.y) / box.height) * 720));
  touch({ click: [x, y] });
};
hands.onkeydown = (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.isComposing || !["Enter", "Escape", "Backspace"].includes(event.key)) return; // Tab still leaves the picture
  touch({ key: event.key });
  event.preventDefault();
};
const typed = () => { if (hands.value) touch({ text: hands.value }); hands.value = ""; };
hands.oninput = (event) => { if (!event.isComposing) typed(); };
hands.oncompositionend = typed;
let scrolled = 0;
hands.addEventListener("wheel", (event) => {
  event.preventDefault();
  if (!scrolled) setTimeout(() => { touch({ scroll: scrolled }); scrolled = 0; }, 80);
  scrolled += event.deltaY;
}, { passive: false });

const show = (what, { scrollStrip = false } = {}) => {
  shown = what;
  clientProblem = "";
  draw();
  if (scrollStrip) {
    const active = $("strip").querySelector('button[aria-pressed="true"], .now button');
    active?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
};

$("film").onsubmit = async (event) => {
  event.preventDefault();
  if (sending || state.busy || offline) return;
  await sent;
  await action("film", { name: $("name").value.trim() });
};
$("redo").onclick = () => {
  if (sending || state.busy || offline || shown?.scene === undefined) return;
  const scene = shown.scene + 1;
  show();
  action("redo", { scene });
};
$("undo").onclick = () => {
  if (sending || state.busy || offline) return;
  show();
  action("undo");
};
$("watch").onclick = () => { if (state.video) show({ film: state.video.file }); };
$("scene-live").onclick = () => show(undefined, { scrollStrip: true });
$("watching-live").onclick = () => show(undefined, { scrollStrip: true });

$("ways").onsubmit = (event) => {
  event.preventDefault();
  if (sending || state.busy || offline || shown?.scene === undefined) return;
  const { steps } = state.scenes[shown.scene];
  const typedSteps = steps.filter((step) => step.do === "type");
  const ways = [];
  for (const row of $("rows").children) {
    const values = [...row.querySelectorAll("input")].map(({ value }) => value);
    if (!values.some((value) => value.trim())) continue;
    const filled = values.map((value, i) => (value.trim() ? value : typedSteps[i].text));
    const changed = values.filter((value) => value.trim());
    const name = (changed.length ? changed : filled).join(", ");
    let cursor = 0;
    ways.push({
      name,
      steps: steps.map((step) => (step.do === "type" ? { ...step, text: filled[cursor++] } : step)),
    });
  }
  if (!ways.length) {
    clientProblem = "Type at least one version first.";
    draw();
    $("rows").querySelector("input")?.focus();
    return;
  }
  action("endings", { scene: shown.scene + 1, ways });
};

$("rows").addEventListener("input", () => {
  if (clientProblem === "Type at least one version first.") {
    clientProblem = "";
    draw();
  }
});

// Keyboard shortcuts: arrow navigation across the scene strip, Escape returns to live when watching.
$("strip").addEventListener("keydown", (event) => {
  const buttons = [...$("strip").querySelectorAll("button")];
  const index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  let next = -1;
  if (event.key === "ArrowRight") next = (index + 1) % buttons.length;
  else if (event.key === "ArrowLeft") next = (index - 1 + buttons.length) % buttons.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = buttons.length - 1;
  if (next >= 0) {
    event.preventDefault();
    buttons[next].focus();
    buttons[next].scrollIntoView({ block: "nearest", inline: "nearest" });
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !shown) return;
  if (event.target instanceof HTMLElement && event.target.matches("input, textarea, select")) return;
  show(undefined, { scrollStrip: true });
});

function targetName(at, label) {
  if (typeof label === "string") {
    const colon = label.indexOf(":");
    const tag = colon >= 0 ? label.slice(0, colon).trim().toLowerCase() : "";
    const text = (colon >= 0 ? label.slice(colon + 1) : label).trim().replace(/\s+/g, " ");
    if (text && text.length <= 40 && !["html", "body", "main", "section", "form", "div"].includes(tag)) return text;
  }
  if (!at) return "the page";
  if (at.startsWith("#") && !/[ >[\]:.]/.test(at)) return at.slice(1).replace(/[-_]+/g, " ");
  const attr = /\[(?:name|data-testid)="([^"]+)"\]/.exec(at);
  if (attr) return attr[1].replace(/[-_]+/g, " ");
  if (/^(?:html|body|main)\b/.test(at)) return "the page";
  return "this control";
}

const say = {
  click: (step, label) => `Click ${targetName(step.at, label)}`,
  type: (step, label) => `Type "${step.text}" in ${targetName(step.at, label)}`,
  press: ({ key }) => `Press ${key}`,
  see: ({ text }) => `Check that "${text}" appears`,
  ready: (step, label) => `Wait for ${targetName(step.at, label)}`,
  rest: ({ seconds }) => `Wait ${seconds} s`,
};

const describeStep = (step, label) => (say[step.do] ? say[step.do](step, label) : step.do);

function draw() {
  const { busy, last, scenes, later, stopped, redoing, replaying, video, endings, endingsOf, canUndo, tried } = state;
  if (shown?.scene >= scenes.length) shown = undefined;
  if (shown?.film && ![video, ...endings].some((each) => each?.file === shown.film)) shown = undefined;

  const locked = Boolean(busy) || sending || offline;
  document.body.classList.toggle("busy", Boolean(busy));
  document.body.classList.toggle("alert", offline || (!busy && Boolean(stopped)));

  $("status").textContent = offline
    ? "Pickup does not answer. Trying again..."
    : busy ? `${busy}...`
    : stopped ? `Stopped at scene ${stopped.scene}`
    : last ? `${last.what}: done in ${long(last.seconds)}`
    : "";

  const scene = scenes[shown?.scene];
  const file = scene?.file ?? shown?.film;
  const player = $("player");
  player.hidden = !file;
  $("app").hidden = Boolean(file);
  if (!file) {
    if (player.hasAttribute("src")) {
      player.pause();
      player.removeAttribute("src");
      player.removeAttribute("data-file");
      player.load();
    }
  } else if (player.dataset.file !== file) {
    player.dataset.file = file;
    player.src = `/films/${file}`;
    player.play().catch(() => {});
  }

  $("film").hidden = Boolean(shown);
  $("film-title").textContent = redoing && !replaying ? `Do scene ${scenes.length + 1} again` : `Scene ${scenes.length + 1}`;
  $("film-help").textContent = stopped
    ? (later.length ? "Do this scene by hand in your app, then film it. The later scenes will replay themselves." : "Do this scene by hand in your app, then film it.")
    : replaying ? "This scene is replaying itself, the way you did it the first time."
    : redoing ? (later.length
      ? "Your app is back to just before this scene. Do it the way you want it, then film it. The later scenes will replay themselves."
      : "Your app is back to just before this scene. Do it the way you want it, then film it.")
    : "Click through the scene in your app. Take your time: nothing is filmed yet. Pickup then goes back and films a clean take.";
  $("tried-note").hidden = Boolean(shown) || Boolean(busy) || replaying || !tried;
  $("name").placeholder = redoing ?? `Scene ${scenes.length + 1}`;

  $("scene").hidden = !scene;
  if (scene) {
    $("scene-meta").textContent = long(scene.seconds);
    if ($("scene").dataset.file !== scene.file) {
      $("scene").dataset.file = scene.file;
      $("scene-title").textContent = scene.name;
      $("steps").replaceChildren(...scene.steps.map((step, i) => make("li", { textContent: describeStep(step, scene.labels?.[i]) })));
      const typedFields = scene.steps
        .map((step, i) => ({ step, label: targetName(step.at, scene.labels?.[i]) }))
        .filter(({ step }) => step.do === "type");
      $("ways").hidden = !typedFields.length;
      $("no-ways").hidden = Boolean(typedFields.length);
      if (typedFields.length === 1) {
        $("ways-help").textContent = `Each version starts from the same moment, changing "${typedFields[0].label}".`;
      } else {
        $("ways-help").textContent = "Each version starts from the same moment, and all are filmed at the same time.";
      }
      $("rows").replaceChildren(...[1, 2, 3].map((n) => {
        const fields = typedFields.map(({ step: { text }, label }) => {
          const input = make("input", { placeholder: text, autocomplete: "off", spellcheck: false });
          input.setAttribute("aria-label", `Version ${n}, ${label}`);
          if (typedFields.length === 1) {
            return make("label", { className: "field-cell" }, make("span", { textContent: `Version ${n}` }), input);
          }
          return make("label", { className: "field-cell" }, make("span", { textContent: label }), input);
        });
        if (typedFields.length === 1) {
          return make("div", { className: "version-row" }, fields[0]);
        }
        return make("div", { className: "version-row" }, make("span", { className: "row-label", textContent: `Version ${n}` }), make("div", { className: "row-fields" }, ...fields));
      }));
    }
  }

  const watchingFilm = shown?.film;
  $("watching").hidden = !watchingFilm;
  if (watchingFilm) {
    const isWhole = video?.file === watchingFilm;
    const version = !isWhole ? endings.find((each) => each.file === watchingFilm) : undefined;
    $("watching-title").textContent = isWhole ? "Whole video" : (version?.name ?? "Version");
    const countLabel = scenes.length === 1 ? "1 scene" : `${scenes.length} scenes`;
    $("watching-meta").textContent = isWhole ? `${countLabel}, ${long(video.seconds)}` : (version ? long(version.seconds) : "");
    $("watching-help").textContent = isWhole
      ? "All filmed scenes joined into one video."
      : endingsOf ? `Version of ${endingsOf.name}, joined with the rest of the demo.` : "Version joined with the rest of the demo.";
    $("watching-save").href = `/films/${watchingFilm}`;
    $("watching-save").download = isWhole ? "demo.mp4" : `demo-${slug(version?.name ?? "version")}.mp4`;
    $("watching-save").textContent = isWhole ? "Download whole video" : "Download this version";
  }

  const stoppedMessage = stopped ? `Scene ${stopped.scene} could not replay itself at step ${stopped.step}: ${stopped.why}` : "";
  setProblem(clientProblem || state.problem || stoppedMessage);

  const card = (item, name, small, length, onclick, pressed) => {
    item.style.setProperty("--long", length);
    const button = make("button", { type: "button", onclick }, make("b", { textContent: name }), make("small", { textContent: small }));
    button.setAttribute("aria-pressed", String(Boolean(pressed)));
    item.append(button);
    return item;
  };
  const heldStrip = [...$("strip").querySelectorAll("button")].indexOf(document.activeElement);
  $("strip").replaceChildren(
    ...scenes.map(({ name, seconds }, i) => card(make("li"), name, long(seconds), seconds, () => show({ scene: i }, { scrollStrip: true }), shown?.scene === i)),
    card(make("li", { className: shown ? "" : "now" }), redoing ?? "Next scene", replaying ? "Replaying itself" : busy ? "Wait" : "Live", 4, () => show(undefined, { scrollStrip: true }), !shown),
    ...later.map((name) => make("li", { className: "later" }, make("div", {}, make("b", { textContent: name }), make("small", { textContent: "Will replay itself" })))),
  );
  if (heldStrip >= 0) $("strip").querySelectorAll("button")[heldStrip]?.focus();

  $("whole").hidden = !video;
  $("watch").hidden = !video;
  $("save").hidden = !video || shown?.film === video.file; // the panel offers it then
  if (video) {
    $("watch").textContent = `Watch the whole video (${long(video.seconds)})`;
    $("watch").setAttribute("aria-pressed", String(shown?.film === video.file));
    $("save").href = `/films/${video.file}`;
  }

  $("versions-box").hidden = !endings.length;
  if (endings.length) {
    $("versions-heading").textContent = endingsOf ? `Versions of ${endingsOf.name}` : "Other versions";
  }
  const heldVersion = [...$("versions").querySelectorAll("button")].indexOf(document.activeElement);
  $("versions").replaceChildren(...endings.map(({ name, file: film, seconds, stopped: why }) => {
    if (!film) return make("li", {}, make("span", { textContent: `${name}: stopped in scene ${why.scene}. ${why.why}` }));
    const button = make("button", { type: "button", textContent: `${name} (${long(seconds)})`, onclick: () => show({ film }) });
    button.setAttribute("aria-pressed", String(shown?.film === film));
    return make("li", {}, button);
  }));
  if (heldVersion >= 0) $("versions").querySelectorAll("button")[heldVersion]?.focus();

  $("undo-box").hidden = !canUndo;
  $("undo").hidden = !canUndo;
  if (canUndo) {
    $("undo-help").textContent = redoing || stopped
      ? "Cancel this retake and put the previous take back."
      : "You can still restore the previous take.";
  }

  for (const selector of ["#film button", "#redo", "#ways button", "#undo"]) {
    const button = document.querySelector(selector);
    if (button) button.disabled = locked;
  }
}

async function watch() {
  for (let name; ; ) {
    try {
      if ($("app").hidden || document.hidden) {
        await new Promise((later) => setTimeout(later, 200));
        continue;
      }
      const answer = await fetch(`/live${name ? `?after=${name}` : ""}`);
      if (!answer.ok) throw new Error();
      const next = answer.headers.get("picture");
      if (next && next !== name) {
        const url = URL.createObjectURL(await answer.blob());
        try {
          const probe = new Image();
          probe.src = url;
          await probe.decode();
          const old = $("live").src;
          $("live").src = url;
          $("app").classList.add("ready");
          if (old.startsWith("blob:")) URL.revokeObjectURL(old);
        } catch (error) {
          URL.revokeObjectURL(url);
          throw error;
        }
        name = next;
      }
    } catch {
      await new Promise((later) => setTimeout(later, 1000));
    }
  }
}
watch();

const news = new EventSource("/events");
news.onopen = () => {
  if (offline) { offline = false; draw(); }
};
news.onmessage = ({ data }) => {
  const before = state;
  offline = false;
  state = JSON.parse(data);
  if (state.scenes.length > before.scenes.length) $("name").value = "";
  draw();
  if (state.endings.length && !before.endings.length) $("versions-box").scrollIntoView({ block: "nearest" });
};
news.onerror = () => {
  offline = true;
  draw();
};
draw();
