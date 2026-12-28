import QRCode from "qrcode";
import { decode, MAX_CODE } from "./codec.ts";
import {
  FlowError,
  ManualLink,
  publicError,
  type GameMessage,
} from "./link.ts";

const copy: Record<string, string> = {
  "answer-before-offer": "This is an answer. Ask the host for an offer first.",
  "both-created":
    "Both players created offers. One player must reset and use Join as guest.",
  "code-used": "That code has already been used on this page.",
  "wrong-session": "That answer belongs to a different offer.",
  "truncated-code": "The code is incomplete. Copy it again in full.",
  "wrapped-code":
    "The pasted code had line breaks. They were removed. Submit the code again.",
  "invalid-code":
    "This is not a valid connection code. Copy it again as plain text.",
  "unsupported-version":
    "This code uses a different version of manual connection.",
  "code-too-large": "The code is too long.",
  "too-many-candidates":
    "This network generated too many connection candidates.",
  "gathering-timeout":
    "The browser did not finish preparing the code. Reset and try again.",
  "browser-rejected":
    "The browser could not use the code. Reset and try again.",
};

function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const setup = element<HTMLElement>("setup");
const slots = element<HTMLElement>("slots");
const status = element<HTMLOutputElement>("status");
const stun = element<HTMLInputElement>("stun");
const move = element<HTMLButtonElement>("move");
const start = element<HTMLButtonElement>("start");
const seenOffers = new Set<string>();
const links: ManualLink[] = [];
let mode: "idle" | "host" | "guest" = "idle";
let turn = -1;
let game = "waiting";
const acks = new Set<number>();

function render() {
  status.value = game;
  start.hidden = mode !== "host";
  start.disabled =
    game !== "waiting" ||
    links.length === 0 ||
    links.some((link) => !link.open);
  move.hidden = mode !== "guest";
  move.disabled = game !== "your-turn" || links.some((link) => !link.open);
  for (const [index, link] of links.entries()) {
    const canvas = element<HTMLElement>(`link-${index}`);
    if (canvas)
      canvas.textContent = link.open
        ? "Connected"
        : `ICE: ${link.peer.iceConnectionState}`;
  }
}

function receive(index: number, message: GameMessage) {
  if (mode === "guest") {
    if (message === "turn" && game === "waiting") game = "your-turn";
    if (message === "finish" && game === "played") {
      game = "finished";
      links[0].send("ack");
    }
  } else if (message === "move" && game === "playing" && index === turn) {
    turn++;
    if (turn < links.length) links[turn].send("turn");
    else for (const link of links) link.send("finish");
  } else if (message === "ack" && game === "playing" && turn === links.length) {
    acks.add(index);
    if (acks.size === links.length) game = "finished";
  }
  render();
}

function slot(
  index: number,
  label: string,
  submit: (text: string) => Promise<void>,
) {
  const template = element<HTMLTemplateElement>("slot");
  const section = template.content.firstElementChild!.cloneNode(
    true,
  ) as HTMLElement;
  section.id = `slot-${index}`;
  section.querySelector("h2")!.textContent = label;
  section.querySelector("[data-state]")!.id = `link-${index}`;
  section.querySelector("[data-instructions]")!.textContent =
    mode === "host" ? "Paste this guest's answer" : "Paste the host's offer";
  const input = section.querySelector(
    "textarea[data-input]",
  ) as HTMLTextAreaElement;
  input.maxLength = MAX_CODE * 2;
  const button = section.querySelector("button")!;
  const error = section.querySelector("output")!;
  button.textContent = mode === "host" ? "Apply answer" : "Create answer";
  button.addEventListener("click", async () => {
    button.disabled = true;
    error.value = "";
    delete error.dataset.error;
    try {
      await submit(input.value);
      input.value = "";
    } catch (failure) {
      const code = publicError(failure);
      if (code === "wrapped-code")
        input.value = input.value.replace(/[ \t\r\n]/g, "");
      error.value = copy[code] ?? copy["browser-rejected"];
      error.dataset.error = code;
    } finally {
      button.disabled = false;
      render();
    }
  });
  slots.append(section);
  return section;
}

async function showCode(section: HTMLElement, code: string) {
  const output = section.querySelector("[data-output]") as HTMLTextAreaElement;
  output.value = code;
  const card = section.querySelector("details")!;
  card.hidden = false;
  const qr = section.querySelector("canvas")!;
  try {
    const segments = [
      { data: new TextEncoder().encode(code), mode: "byte" },
    ] as const;
    const version = QRCode.create([...segments], {
      errorCorrectionLevel: "M",
    }).version;
    await QRCode.toCanvas(qr, [...segments], {
      version,
      errorCorrectionLevel: "M",
      margin: 4,
      scale: 5,
    });
    qr.hidden = false;
  } catch {
    qr.hidden = true;
  }
}

function select(next: "host" | "guest") {
  mode = next;
  setup.hidden = true;
  render();
}

element<HTMLButtonElement>("host").addEventListener("click", async () => {
  const count = Number(element<HTMLSelectElement>("guests").value);
  select("host");
  await Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const section = slot(index, `Guest ${index + 1}`, (input) =>
        links[index].apply(decode(input)),
      );
      const submit = section.querySelector("button")!;
      submit.disabled = true;
      try {
        const link = new ManualLink(stun.checked, "", render, (message) =>
          receive(index, message),
        );
        links[index] = link;
        await showCode(section, await link.create());
        submit.disabled = false;
      } catch (failure) {
        if (section.isConnected) links[index]?.close();
        const error = section.querySelector("output")!;
        const code = publicError(failure);
        error.value = copy[code] ?? copy["browser-rejected"];
        error.dataset.error = code;
      }
      render();
    }),
  );
});

element<HTMLButtonElement>("guest").addEventListener("click", () => {
  select("guest");
  const section = slot(0, "Host", async (input) => {
    const offer = decode(input);
    if (offer.description.type !== "offer")
      throw new FlowError("answer-before-offer");
    if (seenOffers.has(offer.session)) throw new FlowError("code-used");
    if (links.length) throw new FlowError("wrong-session");
    const link = new ManualLink(
      stun.checked,
      offer.session,
      render,
      (message) => receive(0, message),
    );
    links.push(link);
    try {
      const code = await link.create(offer.description);
      if (!section.isConnected) return;
      seenOffers.add(offer.session);
      await showCode(section, code);
    } catch (failure) {
      link.close();
      if (links[0] === link) links.pop();
      throw failure;
    }
  });
});

start.addEventListener("click", () => {
  if (game !== "waiting" || !links[0].send("turn")) return;
  game = "playing";
  turn = 0;
  render();
});

move.addEventListener("click", () => {
  if (game !== "your-turn" || !links[0].send("move")) return;
  game = "played";
  render();
});

element("reset").addEventListener("click", () => {
  for (const link of links.splice(0)) link.close();
  slots.replaceChildren();
  mode = "idle";
  game = "waiting";
  turn = -1;
  acks.clear();
  setup.hidden = false;
  render();
});

window.addEventListener("pagehide", () => {
  for (const link of links) link.close();
});
render();

declare global {
  interface Window {
    r08?: { links: ManualLink[]; game: () => string };
  }
}
// The benchmark loads this instrumentation on its local pages only.
if (new URL(location.href).searchParams.has("lab"))
  window.r08 = { links, game: () => game };
