if (document.querySelector("[data-chapter]")) import("./home.js");
import("./pages.js");

const productButton = document.querySelector("[data-drop]");
if (productButton) {
  const dropdown = productButton.parentElement;
  const panel = document.getElementById(productButton.getAttribute("aria-controls"));
  const hoverMenu = matchMedia("(min-width: 861px) and (hover: hover)");
  let pinned = false;

  function setOpen(open) {
    productButton.setAttribute("aria-expanded", String(open));
    panel.hidden = !open;
  }

  function close() {
    pinned = false;
    setOpen(false);
  }

  productButton.addEventListener("click", () => {
    pinned = !pinned;
    setOpen(pinned);
  });
  dropdown.addEventListener("pointerenter", (event) => {
    if (hoverMenu.matches && event.pointerType === "mouse") setOpen(true);
  });
  dropdown.addEventListener("pointerleave", () => {
    if (!pinned && !panel.contains(document.activeElement)) setOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!dropdown.contains(event.target)) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || panel.hidden) return;
    if (panel.contains(document.activeElement)) productButton.focus();
    close();
  });
}

const repositoryLink = document.querySelector("[data-repo-api]");
const starCount = repositoryLink?.querySelector("[data-repo-stars]");
if (starCount) {
  const validCount = (stars) => Number.isSafeInteger(stars) && stars >= 0;
  const showCount = (stars, fromSnapshot = false) => {
    starCount.textContent = new Intl.NumberFormat("en", { notation: "compact" }).format(stars);
    const label = `${stars.toLocaleString("en")} ${stars === 1 ? "star" : "stars"}${fromSnapshot ? " at last site update" : ""}`;
    repositoryLink.setAttribute("aria-label", `Ditto on GitHub, ${label}`);
    repositoryLink.title = label;
  };
  const showSnapshot = () => {
    const stars = Number(repositoryLink.dataset.starsSnapshot);
    if (validCount(stars)) showCount(stars, true);
  };
  fetch(repositoryLink.dataset.repoApi, {
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout?.(4000),
  })
    .then((response) => (response.ok ? response.json() : null))
    .then((repo) => {
      const stars = repo?.stargazers_count;
      if (validCount(stars)) showCount(stars);
      else showSnapshot();
    })
    .catch(showSnapshot);
}

if (document.body.classList.contains("landing"))
  import("./pixel-bg.js").then(({ mountPixelBackground }) => mountPixelBackground());

// The footer's voxel cats load as the footer comes near.
const footerScene = document.querySelector("[data-footer-voxel]");
if (footerScene) {
  const near = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    near.disconnect();
    import("./voxel/footer.js").then(({ mountFooter }) => mountFooter(footerScene));
  }, { rootMargin: "600px 0px" });
  near.observe(footerScene);
}

const canvas = document.querySelector("[data-scene]");
if (canvas) import("./voxel/hero.js").then(({ mountHero }) => mountHero(canvas));

for (const list of document.querySelectorAll("[role=tablist]")) {
  const tabs = [...list.querySelectorAll("[role=tab]")];
  function selectTab(chosen) {
    for (const tab of tabs) {
      const selected = chosen === tab;
      tab.setAttribute("aria-selected", selected);
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden =
        !selected;
    }
  }
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      let next;
      if (direction) next = (index + direction + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      else return;
      event.preventDefault();
      selectTab(tabs[next]);
      tabs[next].focus();
    });
  });
}

const menu = document.querySelector("[data-menu]");
const sidebar = document.getElementById("docs-sidebar");
function closeMenu() {
  sidebar?.removeAttribute("data-open");
  menu?.setAttribute("aria-expanded", "false");
}
menu?.addEventListener("click", () => {
  const open = sidebar.toggleAttribute("data-open");
  menu.setAttribute("aria-expanded", open);
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && sidebar?.hasAttribute("data-open")) {
    closeMenu();
    menu.focus();
  }
});

const dialog = document.querySelector(".search-dialog");
if (dialog) {
  const field = dialog.querySelector("input");
  const results = dialog.querySelector("[data-results]");
  const { catalog, docsRoot } = document.body.dataset;
  let load;
  async function showResults() {
    const query = field.value.trim().toLowerCase();
    try {
      load ??= fetch(catalog)
        .then((response) => {
          if (!response.ok) throw new Error("Search index unavailable");
          return response.json();
        })
        .catch((error) => {
          load = undefined;
          throw error;
        });
      const pages = await load;
      if (query !== field.value.trim().toLowerCase()) return;
      const words = query.split(/\s+/).filter(Boolean);
      const hits = pages
        .flatMap((page) => {
          const label = (page.title + " " + page.name).toLowerCase();
          const candidates = [
            {
              title: page.name,
              subtitle: page.description,
              url: page.path,
              score: 0,
              haystack: label + " " + page.description + " " + page.text,
            },
            ...page.sections.map(([id, title]) => ({
              title,
              subtitle: page.name,
              url: page.path + "#" + id,
              score: 0,
              haystack: title,
            })),
          ];
          return candidates.filter((item, i) => {
            if (!words.length) return i === 0;
            const haystack = item.haystack.toLowerCase();
            if (!words.every((word) => haystack.includes(word))) return false;
            item.score =
              (i === 0 && label.includes(query) ? 4 : 0) +
              (item.title.toLowerCase().includes(query) ? 3 : 0);
            return true;
          });
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 8);
      results.replaceChildren(
        ...hits.map(({ title, subtitle, url }) => {
          const a = document.createElement("a");
          a.href = docsRoot + url;
          a.textContent = title;
          const sub = document.createElement("small");
          sub.textContent = subtitle;
          a.append(sub);
          a.addEventListener("click", () => dialog.close());
          return a;
        }),
      );
      if (!hits.length) results.textContent = "No results found.";
    } catch {
      results.textContent =
        "Search is unavailable. Use the documentation menu to find a guide.";
    }
  }
  function openSearch() {
    if (dialog.open) return;
    dialog.showModal();
    field.focus();
    void showResults();
  }
  document
    .querySelectorAll("[data-search]")
    .forEach((button) => button.addEventListener("click", openSearch));
  dialog
    .querySelector("[data-close]")
    .addEventListener("click", () => dialog.close());
  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openSearch();
    }
  });
  field.addEventListener("input", showResults);
  dialog.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    const links = [...results.querySelectorAll("a")];
    if (!links.length) return;
    const current = links.indexOf(document.activeElement);
    const next =
      event.key === "ArrowDown"
        ? (current + 1) % links.length
        : current <= 0
          ? links.length - 1
          : current - 1;
    event.preventDefault();
    links[next].focus();
  });
  field.addEventListener("keydown", (event) => {
    if (event.key === "Enter") results.querySelector("a")?.click();
  });
}

const copy = document.querySelector("[data-copy-page]");
copy?.addEventListener("click", async () => {
  copy.disabled = true;
  try {
    const response = await fetch(copy.dataset.copyPage);
    if (!response.ok) throw new Error("Markdown unavailable");
    await navigator.clipboard.writeText(await response.text());
    copy.textContent = "Copied";
  } catch {
    copy.textContent = "Copy unavailable";
  } finally {
    window.setTimeout(() => {
      copy.disabled = false;
      copy.textContent = "Copy page";
    }, 1500);
  }
});

const toc = [...document.querySelectorAll(".toc nav a")];
if (toc.length) {
  const headingOffset = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) + 8;
  const sections = toc.map((link) =>
    document.getElementById(link.hash.slice(1)),
  );
  function currentSection() {
    let active = 0;
    sections.forEach((section, index) => {
      if (section && section.getBoundingClientRect().top <= headingOffset) active = index;
    });
    toc.forEach((link, index) => {
      if (index === active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  document.addEventListener("scroll", currentSection, { passive: true });
  currentSection();
}
