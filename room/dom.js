// Small DOM helpers. All text goes in as text, never as HTML.

/**
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {...(Node | string | null | undefined | false)} children
 * @returns {any}
 */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === "class") node.className = value;
    else if (name === "style") for (const [key, entry] of Object.entries(value)) node.style.setProperty(key, String(entry));
    else if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name in node && typeof value !== "string") node[name] = value;
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

/**
 * The part of a scanned page to show around highlighted lines, in thousandths of the page.
 *
 * @param {number[][]} strips
 * @param {[number, number]} frame left and right edge of the text
 * @param {number} ratio height of the page divided by its width
 * @returns {{x0: number, x1: number, y0: number, y1: number}}
 */
export function cropOf(strips, frame, ratio) {
  const x0 = Math.max(0, Math.min(frame[0], ...strips.map((strip) => strip[0])) - 14);
  const x1 = Math.min(1000, Math.max(frame[1], ...strips.map((strip) => strip[2])) + 14);
  const top = Math.min(...strips.map((strip) => strip[1]));
  const bottom = Math.max(...strips.map((strip) => strip[3]));
  // Keep every crop near the same shape, with a line or two of context around the quotation.
  const height = Math.max(bottom - top + 48, (x1 - x0) / (2.15 * ratio));
  const y0 = Math.max(0, Math.min(1000 - height, (top + bottom - height) / 2));
  return { x0, x1, y0, y1: Math.min(1000, y0 + height) };
}

/**
 * A crop of a scanned page with highlighter strips.
 *
 * @param {{src: string, ratio: number, strips: number[][], frame: [number, number], alt: string, onclick?: () => void}} scan
 */
export function scanCrop({ src, ratio, strips, frame, alt, onclick }) {
  const { x0, x1, y0, y1 } = cropOf(strips.length ? strips : [[0, 60, 1000, 240]], frame, ratio);
  const [w, h] = [x1 - x0, y1 - y0];
  const image = el("img", {
    src,
    alt,
    loading: "lazy",
    decoding: "async",
    style: { width: `${100000 / w}%`, left: `${(-100 * x0) / w}%`, top: `${(-100 * y0) / h}%`, height: `${100000 / h}%` },
  });
  image.addEventListener("error", () => image.parentElement?.classList.add("lost"));
  const marks = strips.map((strip, n) =>
    el("i", {
      style: {
        left: `${(100 * (strip[0] - 3 - x0)) / w}%`,
        top: `${(100 * (strip[1] - 2 - y0)) / h}%`,
        width: `${(100 * (strip[2] - strip[0] + 6)) / w}%`,
        height: `${(100 * (strip[3] - strip[1] + 4)) / h}%`,
        "--n": n,
      },
    }),
  );
  return el(
    "button",
    {
      type: "button",
      class: "scan",
      "aria-label": `${alt} Open the whole page.`,
      style: { "aspect-ratio": `${w} / ${h * ratio}` },
      onclick,
    },
    image,
    ...marks,
  );
}
