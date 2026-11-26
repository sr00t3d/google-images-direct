const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const userscriptPath = path.join(
  __dirname,
  "..",
  "google-images-direct.user.js",
);
const userscriptSource = fs.readFileSync(userscriptPath, "utf8");

class FakeElement {
  constructor(tagName, document) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = document;
    this.children = [];
    this.parentElement = null;
    this.dataset = {};
    this.style = {};
    this.attributes = {};
    this.listeners = new Map();
    this.textContent = "";
    this.id = "";
  }

  addEventListener(type, callback) {
    this.listeners.set(type, callback);
  }

  dispatch(type) {
    this.listeners.get(type)?.({
      preventDefault() {},
      stopPropagation() {},
      currentTarget: this,
    });
  }

  click() {
    this.dispatch("click");
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
    if (name === "id") this.id = String(value);
  }

  getAttribute(name) {
    return this.attributes[name] ?? null;
  }

  insertAdjacentElement(_position, element) {
    element.parentElement = this.parentElement;
    const siblings = this.parentElement.children;
    const index = siblings.indexOf(this);
    siblings.splice(index + 1, 0, element);
    return element;
  }

  appendChild(element) {
    element.parentElement = this;
    this.children.push(element);
    return element;
  }

  remove() {
    if (!this.parentElement) return;
    const siblings = this.parentElement.children;
    const index = siblings.indexOf(this);
    if (index !== -1) siblings.splice(index, 1);
    this.parentElement = null;
  }
}

class FakeImage extends FakeElement {
  constructor(document, url, width = 400, height = 300) {
    super("img", document);
    this.currentSrc = url;
    this.src = url;
    this.naturalWidth = width;
    this.naturalHeight = height;
    this.displayWidth = width;
    this.displayHeight = height;
    this.parentElement = new FakeElement("div", document);
    this.parentElement.children.push(this);
  }

  getBoundingClientRect() {
    return { width: this.displayWidth, height: this.displayHeight };
  }
}

function runUserscript({
  images,
  previewImages = images,
  previewPanelExists = true,
  href = "https://www.google.com/search?q=test&udm=2",
}) {
  const source = fs.readFileSync(userscriptPath, "utf8");
  const documentElement = new FakeElement("html", null);
  let activePreviewImages = previewImages;
  let previewPanel;
  const document = {
    documentElement,
    body: null,
    querySelectorAll(selector) {
      if (selector === "img") return images;
      if (selector === "img.n3VNCb, img.sFlh5c") {
        return images.filter((image) =>
          /(^|\s)(n3VNCb|sFlh5c)(\s|$)/.test(image.className),
        );
      }
      return [];
    },
    createElement(tagName) {
      return new FakeElement(tagName, document);
    },
    getElementById(id) {
      if (id === "Sva75c") return previewPanel;
      for (const child of document.body.children) {
        if (child.id === id) return child;
      }
      for (const image of images) {
        for (const child of image.parentElement.children) {
          if (child.id === id) return child;
        }
      }
      return null;
    },
  };
  document.body = new FakeElement("body", document);
  previewPanel = previewPanelExists ? new FakeElement("div", document) : null;
  if (previewPanel) {
    previewPanel.querySelectorAll = (selector) =>
      selector === "img" ? activePreviewImages : [];
  }
  documentElement.ownerDocument = document;

  const openCalls = [];
  const eventListeners = new Map();
  let mutationCallback;
  let mutationOptions;
  class FakeMutationObserver {
    constructor(callback) {
      mutationCallback = callback;
    }
    observe(_target, options) {
      mutationOptions = options;
    }
    disconnect() {}
  }

  const window = {
    location: { search: new URL(href).search },
    open(...args) {
      openCalls.push(args);
    },
    addEventListener(type, callback) {
      eventListeners.set(type, callback);
    },
  };
  const context = {
    window,
    document,
    URL,
    URLSearchParams,
    MutationObserver: FakeMutationObserver,
    setTimeout(callback) {
      callback();
      return 1;
    },
    clearTimeout() {},
    console,
  };

  vm.runInNewContext(source, context, { filename: userscriptPath });
  return {
    document,
    images,
    openCalls,
    window,
    mutationOptions,
    setPreviewImages(nextImages) {
      activePreviewImages = nextImages;
    },
    triggerMutation() {
      mutationCallback?.([], null);
    },
    findButtons() {
      return [
        ...document.body.children,
        ...images.flatMap((image) => image.parentElement.children),
      ].filter((child) => child.tagName === "BUTTON");
    },
  };
}

test("matches both bare and www Google search hosts", () => {
  assert.match(
    userscriptSource,
    /^\/\/ @match\s+https:\/\/google\.com\/search\*/m,
  );
  assert.match(
    userscriptSource,
    /^\/\/ @match\s+https:\/\/www\.google\.com\/search\*/m,
  );
});

test("button styling preserves the direct image action", () => {
  const imageUrl = "https://cdn.example.test/photo.jpg?size=large&token=a%2Fb";
  const document = { createElement: () => new FakeElement("button", null) };
  const image = new FakeImage(document, imageUrl);
  const unrelatedLargeResult = new FakeImage(
    document,
    "https://cdn.example.test/unrelated.jpg",
    2000,
    1500,
  );
  unrelatedLargeResult.className = "sFlh5c n3VNCb";
  const runtime = runUserscript({
    images: [image, unrelatedLargeResult],
    previewImages: [image],
  });

  const [button] = runtime.findButtons();
  assert.ok(button, "expected an action button for the direct image URL");
  assert.match(button.textContent, /^↗\s+Open original image$/);
  assert.equal(button.getAttribute("aria-label"), "Open original image");
  assert.equal(button.style.background, "#1a73e8");
  assert.equal(button.style.color, "#fff");
  assert.equal(button.style.position, "fixed");
  assert.equal(button.style.right, "24px");
  assert.equal(button.style.bottom, "24px");

  const baseShadow = button.style.boxShadow;
  button.dispatch("mouseenter");
  assert.equal(button.style.background, "#1558b0");
  assert.notEqual(button.style.boxShadow, baseShadow);
  button.dispatch("mouseleave");
  assert.equal(button.style.background, "#1a73e8");
  assert.equal(button.style.boxShadow, baseShadow);

  button.dispatch("focus");
  assert.match(button.style.outline, /solid/);
  assert.equal(button.style.outlineOffset, "3px");
  button.dispatch("blur");
  assert.equal(button.style.outline, "none");

  button.click();
  assert.equal(runtime.openCalls.length, 1);
  assert.equal(runtime.openCalls[0][0], imageUrl);
  assert.equal(runtime.openCalls[0][1], "_blank");
});

test("finds a selected preview by its Google image class when the panel ID is absent", () => {
  const document = { createElement: () => new FakeElement("button", null) };
  const image = new FakeImage(
    document,
    "https://cdn.example.test/selected-preview.jpg",
  );
  image.className = "sFlh5c n3VNCb";
  const runtime = runUserscript({
    images: [image],
    previewImages: [],
    previewPanelExists: false,
  });

  const [button] = runtime.findButtons();
  assert.ok(button, "expected an action for the marked Google preview image");
  assert.equal(button.parentElement, runtime.document.body);
  button.click();
  assert.equal(
    runtime.openCalls[0][0],
    "https://cdn.example.test/selected-preview.jpg",
  );
});

test("rescans when Google marks an image as the selected preview", () => {
  const document = { createElement: () => new FakeElement("button", null) };
  const image = new FakeImage(
    document,
    "https://cdn.example.test/selected-preview.jpg",
  );
  const runtime = runUserscript({
    images: [image],
    previewImages: [],
    previewPanelExists: false,
  });

  assert.equal(runtime.findButtons().length, 0);
  assert.ok(runtime.mutationOptions.attributeFilter.includes("class"));
  image.className = "sFlh5c";
  runtime.triggerMutation();
  assert.equal(runtime.findButtons().length, 1);
});

test("does not offer the action for a Google thumbnail or proxy URL", () => {
  const document = { createElement: () => new FakeElement("button", null) };
  const image = new FakeImage(
    document,
    "https://encrypted-tbn0.gstatic.com/images?q=tbn:thumbnail",
  );
  const unrelatedResult = new FakeImage(
    document,
    "https://cdn.example.test/unrelated.jpg",
    1800,
    1200,
  );
  unrelatedResult.className = "sFlh5c n3VNCb";
  const runtime = runUserscript({
    images: [image, unrelatedResult],
    previewImages: [image],
  });

  assert.equal(runtime.findButtons().length, 0);
});

test("updates the existing action when the selected preview changes", () => {
  const document = { createElement: () => new FakeElement("button", null) };
  const firstImage = new FakeImage(
    document,
    "https://cdn.example.test/first.jpg",
    400,
    300,
  );
  const nextImage = new FakeImage(
    document,
    "https://cdn.example.test/next.png",
    200,
    150,
  );
  const runtime = runUserscript({
    images: [firstImage, nextImage],
    previewImages: [firstImage],
  });

  assert.equal(runtime.findButtons().length, 1);
  runtime.setPreviewImages([nextImage]);
  runtime.triggerMutation();

  const buttons = runtime.findButtons();
  assert.equal(buttons.length, 1);
  buttons[0].click();
  assert.equal(runtime.openCalls.length, 1);
  assert.equal(runtime.openCalls[0][0], "https://cdn.example.test/next.png");
});

test("activates when Google enters image-search mode without reloading", () => {
  const document = { createElement: () => new FakeElement("button", null) };
  const image = new FakeImage(document, "https://cdn.example.test/preview.jpg");
  const runtime = runUserscript({
    images: [image],
    previewImages: [image],
    href: "https://www.google.com/search?q=test",
  });

  assert.equal(runtime.findButtons().length, 0);
  runtime.window.location.search = "?q=test&udm=2";
  runtime.triggerMutation();

  assert.equal(runtime.findButtons().length, 1);
});
