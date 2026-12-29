const $ = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const long = (seconds) => `${seconds.toFixed(1)} s`;

let state = { scenes: [], later: [], endings: [] };
let shown; // what is on the big screen: undefined for the live app, or { scene } or { film }

async function call(name, body = {}) {
  const answer = await fetch(`/api/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!answer.ok) problem((await answer.json()).problem);
}

function problem(text) { $("problem").textContent = text ?? ""; $("problem").hidden = !text; }

// What the person does on the live picture goes to the app in the order they did it.
let sent = Promise.resolve();
const touch = (event) => { if (!state.busy) sent = sent.then(() => call("touch", event)).catch(() => problem("Pickup does not answer.")); };
const hands = $("hands");
hands.onclick = ({ clientX, clientY }) => {
  const box = $("live").getBoundingClientRect();
  touch({ click: [((clientX - box.x) / box.width) * 1280, ((clientY - box.y) / box.height) * 720] });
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

const show = (what) => { shown = what; draw(); };

$("film").onsubmit = async (event) => {
  event.preventDefault();
  await sent;
  await call("film", { name: $("name").value.trim() });
};
$("redo").onclick = () => { const scene = shown.scene + 1; show(); call("redo", { scene }); };
$("undo").onclick = () => { show(); call("undo"); };
$("watch").onclick = () => show({ film: state.video.file });
$("ways").onsubmit = (event) => {
  event.preventDefault();
  const { steps } = state.scenes[shown.scene];
  const ways = [...$("rows").children].map((row) => {
    const typed = [...row.querySelectorAll("input")].map(({ value }) => value);
    return { name: typed.join(", "), steps: steps.map((step) => (step.do === "type" ? { ...step, text: typed.shift() } : step)) };
  }).filter(({ name }) => name.replace(/[, ]/g, ""));
  if (ways.length) call("endings", { scene: shown.scene + 1, ways });
};

const say = {
  click: ({ at }) => `Click ${at}`,
  type: ({ at, text }) => `Type “${text}” in ${at}`,
  press: ({ key }) => `Press ${key}`,
  see: ({ text }) => `Check that “${text}” appears`,
};

function draw() {
  const { busy, last, scenes, later, stopped, redoing, replaying, video, endings, canUndo } = state;
  if (shown?.scene >= scenes.length) shown = undefined;
  if (shown?.film && ![video, ...endings].some((each) => each?.file === shown.film)) shown = undefined;
  document.body.classList.toggle("busy", Boolean(busy));
  $("status").textContent = busy ? `${busy}…` : last ? `${last.what}: done in ${long(last.seconds)}` : "";

  const scene = scenes[shown?.scene];
  const file = scene?.file ?? shown?.film;
  $("player").hidden = !file;
  $("app").hidden = Boolean(file);
  if (!file) { $("player").pause(); $("player").removeAttribute("src"); }
  else if (!$("player").src.endsWith(`/films/${file}`)) { $("player").src = `/films/${file}`; $("player").play().catch(() => {}); }

  $("film").hidden = Boolean(shown);
  $("film-title").textContent = redoing && !replaying ? `Do scene ${scenes.length + 1} again` : `Scene ${scenes.length + 1}`;
  $("film-help").textContent = stopped ? `This scene could not replay itself. Step ${stopped.step}: ${stopped.why} Do it by hand, then film it.`
    : replaying ? "This scene is replaying itself, the way you did it the first time."
    : redoing ? "Your app is back to just before this scene. Do it the way you want it, then film it. The later scenes will replay themselves."
    : "Click through the scene in your app. Take your time: nothing is filmed yet. Pickup then goes back and films a clean take.";
  $("name").placeholder = redoing ?? `Scene ${scenes.length + 1}`;

  $("scene").hidden = !scene;
  if (scene && $("scene").dataset.file !== scene.file) {
    $("scene").dataset.file = scene.file;
    $("scene-title").textContent = scene.name;
    $("steps").replaceChildren(...scene.steps.map((step) => make("li", { textContent: say[step.do](step) })));
    const typed = scene.steps.filter((step) => step.do === "type");
    $("ways").hidden = !typed.length;
    $("no-ways").hidden = Boolean(typed.length);
    $("rows").replaceChildren(...[1, 2, 3].map((n) => make("div", {}, ...typed.map(({ text, at }) => {
      const input = make("input", { placeholder: text, autocomplete: "off", spellcheck: false });
      input.setAttribute("aria-label", `Version ${n}, ${at}`);
      return input;
    }))));
  }

  const card = (item, name, small, long, onclick, pressed) => {
    item.style.setProperty("--long", long);
    const button = make("button", { onclick }, make("b", { textContent: name }), make("small", { textContent: small }));
    button.setAttribute("aria-pressed", pressed);
    item.append(button);
    return item;
  };
  const held = [...$("strip").querySelectorAll("button")].indexOf(document.activeElement);
  $("strip").replaceChildren(
    ...scenes.map(({ name, seconds }, i) => card(make("li"), name, long(seconds), seconds, () => show({ scene: i }), shown?.scene === i)),
    card(make("li", { className: shown ? "" : "now" }), redoing ?? "Next scene", replaying ? "Replaying itself" : busy ? "Wait" : "Live", 4, () => show(), !shown),
    ...later.map((name) => make("li", { className: "later" }, make("div", {}, make("b", { textContent: name }), make("small", { textContent: "Will replay itself" })))),
  );
  if (held >= 0) $("strip").querySelectorAll("button")[held]?.focus();

  $("watch").hidden = $("save").hidden = !video;
  if (video) { $("watch").textContent = `Watch the whole video (${long(video.seconds)})`; $("save").href = `/films/${video.file}`; }
  $("versions").replaceChildren(...endings.map(({ name, file: film, seconds, stopped: why }) => make("li", {}, film
    ? make("button", { textContent: `${name} (${long(seconds)})`, onclick: () => show({ film }) })
    : make("span", { textContent: `${name}: stopped in scene ${why.scene}. ${why.why}` }))));
  $("undo").hidden = !canUndo;
  for (const button of document.querySelectorAll("aside button")) button.disabled = Boolean(busy);
}

async function watch() {
  for (let name; ; ) {
    try {
      if ($("app").hidden || document.hidden) { await new Promise((later) => setTimeout(later, 200)); continue; }
      const answer = await fetch(`/live${name ? `?after=${name}` : ""}`);
      const next = answer.headers.get("picture");
      if (next !== name) {
        const old = $("live").src;
        $("live").src = URL.createObjectURL(await answer.blob());
        await $("live").decode();
        URL.revokeObjectURL(old);
      }
      name = next;
    } catch {
      await new Promise((later) => setTimeout(later, 1000));
    }
  }
}
watch();

const news = new EventSource("/events");
news.onmessage = ({ data }) => {
  const before = state;
  state = JSON.parse(data);
  problem(state.problem);
  if (state.scenes.length > before.scenes.length) $("name").value = "";
  draw();
};
news.onerror = () => { $("status").textContent = "Pickup does not answer. Trying again…"; };
draw();
