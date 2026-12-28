// The demo that the tests film. Scene 2 has the mistake: 5000 where 500 was meant.
export const scenes = [
  { name: "Open an account", steps: [
    { do: "open", url: "http://127.0.0.1:8080/" },
    { do: "type", at: "#name", text: "Sam" },
    { do: "click", at: "#open" },
    { do: "type", at: "#goal", text: "A new laptop" }, // left unsent: only the browser knows it until scene 3
  ] },
  { name: "Make a deposit", steps: [
    { do: "type", at: "#amount", text: "5000" },
    { do: "click", at: "#deposit" },
  ] },
  { name: "Set the goal", steps: [
    { do: "click", at: "#set-goal" },
    { do: "see", text: "You are saving for: A new laptop" },
  ] },
];

export const deposit = (amount) => ({ ...scenes[1], steps: scenes[1].steps.map((step) => (step.do === "type" ? { ...step, text: String(amount) } : step)) });
