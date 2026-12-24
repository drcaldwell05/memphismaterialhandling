/// <reference types="vite/client" />
import { escapeHtml } from "../portal-ui";
import template from "./index.html?raw";
import styles from "./style.css?raw";
import icons from "./icons.js?raw";
import artwork from "./art.json";
import renderer from "./signature.js?raw";
import sample from "./sample.js?raw";
import editor from "./editor.js?raw";
import outlook from "./outlook.js?raw";
import versions from "./versions.js?raw";

// Only static assets go into the script. Employee records are fetched after
// authentication and never interpolated into a script or a static HTML page.
const script = [
  "(() => { 'use strict';", icons, "const artwork = " + JSON.stringify(artwork),
  renderer, sample, outlook, editor, versions, "})();",
].join("\n;\n");

export function signaturePage(email: string, head: boolean, headers: Record<string, string>) {
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const values: Record<string, string> = {
    account: escapeHtml(email),
    mark: artwork["assets/mark.png"],
    styles: `<style nonce="${nonce}">${styles}</style>`,
    script: `<script nonce="${nonce}">${script}</script>`,
  };
  const html = head ? null : template.replace(/\{\{(account|mark|styles|script)\}\}/g, (_, key) => values[key]);
  return new Response(html, { headers: {
    ...headers,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": [
      "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
      "img-src 'self' data:", "font-src 'self'", "connect-src 'self'",
      `script-src 'nonce-${nonce}'`, `style-src 'nonce-${nonce}'`, "style-src-attr 'unsafe-inline'",
    ].join("; "),
  } });
}
