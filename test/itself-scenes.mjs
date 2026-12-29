// Pickup filming Pickup, which films the sample app. The mistake and its retake happen in the page being filmed.
export const address = "http://127.0.0.1:8090/";
const app = "#hands"; // the live picture
const on = (x, y) => ({ do: "click", at: app, where: [x / 1280, y / 720] });
const write = (text) => ({ do: "type", at: app, text });
const name = (text) => ({ do: "type", at: "#name", text });
const film = [{ do: "click", at: "#film button" }, { do: "see", text: "Filming the scene: done", within: 90 }];
export const ready = [{ do: "see", text: "Click through the scene", within: 5 }, { do: "ready", at: "body:not(.busy)", within: 240 }];

export const scenes = [
  { name: "Try a scene, then film it", steps: [
    on(548, 429), write("Sam"), on(890, 429), on(548, 520), write("A new laptop"), name("Open an account"), ...film,
  ] },
  { name: "Make a mistake", steps: [
    on(548, 415), write("5000"), on(916, 415), name("Make a deposit"), ...film,
    on(916, 520), name("Set the goal"), ...film,
  ] },
  { name: "Go back and fix it", steps: [
    { do: "click", at: "#strip li:nth-child(2) button" },
    { do: "click", at: "#redo" },
    { do: "see", text: "Going back to just before scene 2: done", within: 60 },
    on(548, 415), write("500"), on(916, 415), ...film,
  ] },
  { name: "Watch it", steps: [{ do: "click", at: "#watch" }, { do: "rest", seconds: 18 }] },
];
