"use strict";
// Vlastné ikony kreslené jednou niťou: rovné ťahy, hranaté konce, mriežka 24 × 24.
const IKONY = {
  spat: "M20 12H5M11 5L4 12l7 7",
  zavri: "M5 5l14 14M19 5L5 19",
  ponuka: "M12 4v2M12 11v2M12 18v2",
  nastavenia: "M4 7h9M19 7h1M4 17h1M11 17h9M13 4h6v6h-6zM5 14h6v6H5z",
  filter: "M3 5h18M7 12h10M10 19h4",
  strom: "M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4",
  panel: "M3 5h18v14H3zM10 5v14M6 9h1M6 13h1",
  prehlady: "M4 20h16M6 16v-5M12 16V4M18 16V9",
  mapa: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
  navigacia: "M12 21l-6-9V4h12v8zM10 7h4v3h-4z",
  vsetko: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  galeria: "M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 4",
  pdf: "M5 3h9l5 5v13H5zM14 3v5h5M8 13h8M8 17h5",
  uprav: "M4 20l1-5L16 4l4 4L9 19zM13 7l4 4",
  pridaj: "M12 4v16M4 12h16",
  ano: "M5 12l5 5L19 7",
  uber: "M4 12h16",
  viac: "M5 12h1M12 12h1M19 12h1",
  domov: "M3 12L12 4l9 8M6 10v10h12V10M12 20v-6",
  zamok: "M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3",
  odomkni: "M5 11h14v9H5zM8 11V8a4 4 0 0 1 7-2",
  vazby: "M3 8h7v8H3zM14 8h7v8h-7zM10 12h4",
  odpoj: "M3 8h6v8H3zM15 8h6v8h-6zM12 5v14",
  kos: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  vrat: "M8 5L4 9l4 4M4 9h11v0a5 5 0 0 1 0 10H9",
  znova: "M16 5l4 4-4 4M20 9H9v0a5 5 0 0 0 0 10h6",
  uloz: "M12 3v12M7 10l5 5 5-5M4 16v4h16v-4",
  zalohy: "M4 4h16v5H4zM5 9v11h14V9M10 13h4",
  vymen: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  osoba: "M8 4h8v7H8zM4 20v-5h16v5",
  otvor: "M3 19V5h6l2 3h10v11z",
  vlavo: "M15 5l-7 7 7 7",
  vpravo: "M9 5l7 7-7 7",
  kniha: "M12 6v14M3 4h6l3 2 3-2h6v14h-6l-3 2-3-2H3z",
  odkaz: "M13 4h7v7M20 4l-9 9M9 6H4v14h14v-5",
  zluc: "M3 5h4l5 7h9M3 19h4l5-7M17 8l4 4-4 4",
  foto: "M3 7h5l2-3h4l2 3h5v12H3zM9 10h6v6H9z",
};
function ikona(nazov) {
  const ns = "http://www.w3.org/2000/svg";
  const s = document.createElementNS(ns, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "kresba");
  s.setAttribute("aria-hidden", "true");
  const c = document.createElementNS(ns, "path");
  c.setAttribute("d", IKONY[nazov]);
  s.append(c);
  return s;
}
for (const e of document.querySelectorAll("[data-ikona]")) e.replaceChildren(ikona(e.dataset.ikona));
