// ==UserScript==
// @name         Google Images Direct
// @namespace    https://greasyfork.org/userscripts
// @version      1.0.0
// @description  Add a button to open the selected Google Images preview's direct image URL.
// @match        https://google.com/search*
// @match        https://www.google.com/search*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  "use strict";

  const BUTTON_ID = "google-images-direct-open-original";
  const BUTTON_LABEL = "Open original image";
  const BUTTON_BACKGROUND = "#1a73e8";
  const BUTTON_HOVER_BACKGROUND = "#1558b0";
  const BUTTON_SHADOW = "0 4px 14px rgba(26, 115, 232, 0.35)";
  const BUTTON_HOVER_SHADOW = "0 6px 18px rgba(26, 115, 232, 0.45)";
  const MIN_PREVIEW_WIDTH = 120;
  const MIN_PREVIEW_HEIGHT = 100;
  let observer;
  let updateTimer;

  function isImageSearch() {
    const params = new URLSearchParams(window.location.search);
    return params.get("udm") === "2" || params.get("tbm") === "isch";
  }

  function isGoogleImageHost(hostname) {
    const host = hostname.toLowerCase();
    return [
      "google.com",
      "gstatic.com",
      "googleusercontent.com",
      "googleapis.com",
      "ggpht.com",
    ].some((domain) => host === domain || host.endsWith(`.${domain}`));
  }

  function getDirectImageUrl(image) {
    const candidates = [
      image.getAttribute("data-iurl"),
      image.getAttribute("data-original"),
      image.dataset?.iurl,
      image.dataset?.original,
      image.getAttribute("data-src"),
      image.currentSrc,
      image.src,
      image.getAttribute("src"),
    ];

    for (const candidate of candidates) {
      if (typeof candidate !== "string" || candidate.trim() === "") continue;

      try {
        const url = new URL(candidate);
        if (
          (url.protocol === "http:" || url.protocol === "https:") &&
          !isGoogleImageHost(url.hostname)
        ) {
          return url.href;
        }
      } catch {
        // Relative, malformed, and non-URL candidates are not direct image URLs.
      }
    }

    return null;
  }

  function findBestPreviewImage(images) {
    let best = null;
    for (const image of images) {
      const url = getDirectImageUrl(image);
      if (!url) continue;

      const bounds = image.getBoundingClientRect();
      if (
        bounds.width < MIN_PREVIEW_WIDTH ||
        bounds.height < MIN_PREVIEW_HEIGHT
      ) {
        continue;
      }

      const area = bounds.width * bounds.height;
      if (!best || area > best.area) best = { image, url, area };
    }

    return best;
  }

  function findPreview() {
    const previewPanel = document.getElementById("Sva75c");
    if (previewPanel) {
      const panelImages = previewPanel.querySelectorAll("img");
      const panelPreview = findBestPreviewImage(panelImages);
      if (panelPreview || panelImages.length > 0) return panelPreview;
    }

    return findBestPreviewImage(
      document.querySelectorAll("img.n3VNCb, img.sFlh5c"),
    );
  }

  function removeButton() {
    document.getElementById(BUTTON_ID)?.remove();
  }

  function updateButton() {
    if (!isImageSearch()) {
      removeButton();
      return;
    }

    const preview = findPreview();
    if (!preview || !document.body) {
      removeButton();
      return;
    }

    let button = document.getElementById(BUTTON_ID);
    if (!button) {
      button = document.createElement("button");
      button.id = BUTTON_ID;
      button.type = "button";
      button.textContent = `↗  ${BUTTON_LABEL}`;
      button.setAttribute("aria-label", BUTTON_LABEL);
      button.title = BUTTON_LABEL;
      button.style.position = "fixed";
      button.style.right = "24px";
      button.style.bottom = "24px";
      button.style.zIndex = "2147483647";
      button.style.padding = "12px 20px";
      button.style.border = "1px solid rgba(255, 255, 255, 0.28)";
      button.style.borderRadius = "999px";
      button.style.background = BUTTON_BACKGROUND;
      button.style.color = "#fff";
      button.style.cursor = "pointer";
      button.style.font = "600 14px Arial, sans-serif";
      button.style.letterSpacing = "0.2px";
      button.style.boxShadow = BUTTON_SHADOW;
      button.style.transition =
        "background-color 140ms ease, box-shadow 140ms ease, transform 140ms ease";
      button.style.outline = "none";
      button.addEventListener("mouseenter", () => {
        button.style.background = BUTTON_HOVER_BACKGROUND;
        button.style.boxShadow = BUTTON_HOVER_SHADOW;
        button.style.transform = "translateY(-1px)";
      });
      button.addEventListener("mouseleave", () => {
        button.style.background = BUTTON_BACKGROUND;
        button.style.boxShadow = BUTTON_SHADOW;
        button.style.transform = "translateY(0)";
      });
      button.addEventListener("focus", () => {
        button.style.outline = "3px solid #fbbc04";
        button.style.outlineOffset = "3px";
      });
      button.addEventListener("blur", () => {
        button.style.outline = "none";
        button.style.outlineOffset = "0";
      });
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const url = button.getAttribute("data-image-url");
        if (url) window.open(url, "_blank", "noopener,noreferrer");
      });
      document.body.appendChild(button);
    }

    button.setAttribute("data-image-url", preview.url);
  }

  function scheduleUpdate() {
    if (updateTimer) clearTimeout(updateTimer);
    updateTimer = setTimeout(updateButton, 80);
  }

  updateButton();
  observer = new MutationObserver(scheduleUpdate);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class", "src", "data-src", "data-iurl", "data-original"],
    childList: true,
    subtree: true,
  });

  window.addEventListener("hashchange", scheduleUpdate);
  window.addEventListener("popstate", scheduleUpdate);
  window.addEventListener("pageshow", scheduleUpdate);
})();
