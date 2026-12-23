/// <reference types="vite/client" />
import css from "./portal-ui.css?raw";

// The response can allow just this stylesheet in its Content-Security-Policy.
export const portalStyles = css;

const sections = [
  { id: "home", title: "Dashboard", empty: "" },
  { id: "inquiries", title: "Website inquiries", empty: "The website’s project request form isn’t connected to this dashboard yet." },
  { id: "team", title: "Employees", empty: "The employee directory isn’t connected yet." },
  { id: "signatures", title: "Email signatures", empty: "Email signatures aren’t available in the dashboard yet." },
  { id: "brand", title: "Brand assets", empty: "The brand library isn’t connected yet." },
  { id: "settings", title: "Company settings", empty: "Company settings aren’t available here yet." },
] as const;
type Section = (typeof sections)[number];

// All SVG geometry is local. No external icon fonts or script dependencies.
const paths = {
  home: "M3 3h7v10H3z M14 3h7v6h-7z M3 17h7v4H3z M14 13h7v8h-7z",
  inquiries: "M3 13 6.5 5h11L21 13v6H3z M3 13h5l2 3h4l2-3h5",
  team: "M14 8a4.5 4.5 0 1 1-9 0 4.5 4.5 0 1 1 9 0 M2 21c0-9 15-9 15 0 M17 4c4 1 4 7 0 8 M18 15q4 1 4 6",
  signatures: "M2 21h20 M3 16c-2-5 6-1 9-11 1-4-5-3-5 6 0 9 6 4 7 1 0 7 3 1 5 2l3 2",
  brand: "M3 18V5h7l2 2h8v3 M3 19l3-9h16l-3 9z",
  settings: "M3 7h8m6 0h4M3 17h4m6 0h8 M17 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M13 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  globe: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 2q-8 10 0 20 8-10 0-20 M2 12h20",
  menu: "M3 5h18v14H3z M9 5v14",
  next: "M10 6l6 6-6 6",
  logout: "M10 4H3v16h7 M9 12h13m-5-5 5 5-5 5",
  arrow: "M5 19 19 5M6 5h13v13",
};

function icon(key: keyof typeof paths, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key]}"/></svg>`;
}

function escapeHtml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function href(page: Section) {
  return page.id === "home" ? "/dashboard" : `/dashboard?section=${page.id}`;
}

function navigation(current: Section, email: string) {
  const item = (page: Section) =>
    `<a href="${href(page)}"${current === page ? ' aria-current="page"' : ""}>${icon(page.id)}${page.title}</a>`;
  return `<nav aria-label="Admin portal">
    <p>Workspace</p>${sections.slice(0, 5).map(item).join("")}
    <hr><p>Administration</p>${item(sections[5])}
    <a href="/">${icon("globe")}View website</a>
  </nav>
  <div class="identity"><span>Signed in as</span><bdi>${escapeHtml(email)}</bdi></div>`;
}

function empty(page: Section) {
  return `<div class="empty"><span class="glyph">${icon(page.id, 28)}</span><p>${page.empty}</p></div>`;
}

function overview() {
  const now = new Date();
  const timeZone = "America/Chicago";
  const date = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone }).format(now);
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return `<div class="welcome">
    <div><p class="date">${date}</p><h1>${greeting}<span>.</span></h1></div>
    <img src="/assets/riverfront.png" alt="" width="1146" height="249">
  </div>
  <div class="shortcuts">${sections.slice(1, 5).map(page => `
    <a href="${href(page)}" class="card shortcut">
      <span class="glyph">${icon(page.id)}</span>${page.title}${icon("next", 16)}
    </a>`).join("")}
  </div>
  <div class="columns">
    <section class="card">
      <div class="cardhead"><h2>Recent inquiries</h2></div>
      ${empty(sections[1])}
    </section>
    <div class="rail">
      <a class="card shortcut" href="${href(sections[5])}">
        <span class="glyph">${icon("settings")}</span>Company settings${icon("next", 16)}
      </a>
      <a class="feature" href="/"><span>${icon("globe", 17)}Company website</span><strong>View public site ${icon("arrow", 19)}</strong></a>
    </div>
  </div>`;
}

export function renderPortal(email: string, logoutPath: string, section = ""): string {
  const current = sections.find(page => page.id === section) ?? sections[0];
  const nav = navigation(current, email);
  const mark = '<img src="/assets/logo-small.webp" alt="" width="384" height="256">';
  if (!logoutPath.startsWith("/") || logoutPath.startsWith("//") || /[\\\s]/.test(logoutPath)) {
    throw new Error("The sign-out link must use a same-site path.");
  }
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <meta name="theme-color" content="#143a31">
  <title>${current.title} · Memphis Material Handling</title>
  <link rel="icon" href="/assets/logo-icon.png">
  <style>${portalStyles}</style>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <aside class="sidebar">
    <a class="brand" href="/dashboard" aria-label="Memphis Material Handling dashboard">
      ${mark}<span>Memphis<small>Material Handling</small></span>
    </a>
    ${nav}
  </aside>
  <header>
    <details>
      <summary aria-label="Navigation menu">${icon("menu")}</summary>
      <div class="mobile">${nav}</div>
    </details>
    <div class="crumb"><a href="/dashboard">Admin portal</a>${icon("next", 15)}${mark}<b>${current.title}</b></div>
    <a class="exit" href="${escapeHtml(logoutPath)}">${icon("logout", 17)}Sign out</a>
  </header>
  <main id="main" tabindex="-1">
    ${current.id === "home" ? overview() : `
    <div class="heading"><a href="/dashboard">Dashboard</a><h1>${current.title}</h1></div>
    <div class="card">${empty(current)}</div>`}
  </main>
</body>
</html>`;
}
