import { matchesSite, parseSite, STARTING_SITES } from "./visits.js";

const list = document.querySelector("#sites");
const blockStatus = document.querySelector("#block");
const form = document.querySelector("form");
const input = document.querySelector("#site");
const error = document.querySelector("#error");
const pattern = (host) => `*://*.${host}/*`;
const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
let sites = [];
let busy = true;

function showError(message = "") {
  error.textContent = message;
  error.hidden = !message;
}

function showSites() {
  list.replaceChildren(
    ...sites.map((site) => {
      const row = document.createElement("li");
      const label = document.createElement("span");
      const remove = document.createElement("button");
      label.textContent = site;
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", `Remove ${site}`);
      remove.addEventListener("click", () => {
        void edit(async () => {
          if (!STARTING_SITES.includes(site)) {
            const removed = await chrome.permissions.remove({ origins: [pattern(site)] });
            if (!removed) {
              const { origins } = await chrome.permissions.getAll();
              if (origins?.includes(pattern(site)))
                return showError("Chrome could not remove permission for that site.");
            }
          }
          await save(sites.filter((entry) => entry !== site));
        });
      });
      row.append(label, remove);
      return row;
    }),
  );
}

function showBlock(block) {
  blockStatus.textContent =
    block && block.end > Date.now()
      ? `${block.title} · Ends at ${time.format(block.end)}`
      : "No Talon block running.";
}

async function save(next) {
  await chrome.storage.local.set({ sites: next });
  sites = next;
  showSites();
}

async function edit(change) {
  if (busy) return;
  busy = true;
  showError();
  try {
    await change();
  } catch {
    showError("Chrome could not update the site list. Try again.");
  } finally {
    busy = false;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  void edit(async () => {
    const site = parseSite(input.value);
    if (!site) return showError("Enter a site name or an HTTP or HTTPS address.");
    if (matchesSite(`https://${site}`, sites))
      return showError("That site is already on the list.");
    if (!STARTING_SITES.includes(site)) {
      const granted = await chrome.permissions.request({ origins: [pattern(site)] });
      if (!granted) return showError("Allow access in Chrome to add this site.");
    }
    await save([...sites, site]);
    form.reset();
    input.focus();
  });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.tracking) showBlock(changes.tracking.newValue?.block);
  if (changes.sites) {
    sites = changes.sites.newValue ?? STARTING_SITES;
    showSites();
  }
});

try {
  const saved = await chrome.storage.local.get(["sites", "tracking"]);
  sites = saved.sites ?? STARTING_SITES;
  showSites();
  showBlock(saved.tracking?.block);
  busy = false;
} catch {
  blockStatus.textContent = "Talon status is unavailable.";
  showError("Chrome could not open the site list.");
}
