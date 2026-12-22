import { languageTag, locales, type Code } from "./international.ts";

// Only injected when this exact page has at least one published translation.
export const languageStyle = `<style>
.fxf-lang{position:relative;font:600 14px/1.3 var(--font-sans,system-ui);color:#123b3a}
.fxf-lang summary{display:flex;align-items:center;justify-content:center;gap:7px;min-height:40px;padding:0 11px;cursor:pointer;border:1px solid #cde0dc;border-radius:12px;list-style:none;background:white}
.fxf-lang summary::-webkit-details-marker{display:none}
.fxf-lang svg{width:18px;height:18px;color:#0f766e}
.fxf-lang summary:after{content:"";width:6px;height:6px;border-right:1.6px solid;border-bottom:1.6px solid;transform:translateY(-2px) rotate(45deg);margin-inline:2px}
.fxf-lang[open] summary:after{transform:translateY(2px) rotate(225deg)}
.fxf-lang[open] summary,.fxf-lang summary:hover{background:#f0fdfa;border-color:#0f766e}
.fxf-lang nav{position:absolute;z-index:4;inset-inline-end:0;top:calc(100% + 9px);padding:6px;width:min(212px,85vw);max-height:calc(100dvh - 110px);overflow:auto;background:white;border:1px solid #d8e7e5;border-radius:15px;box-shadow:0 14px 36px #123b3a22}
.fxf-lang a{display:flex;justify-content:space-between;align-items:center;min-height:42px;padding:0 12px;gap:12px;border-radius:9px;color:#163b3b;text-decoration:none}
.fxf-lang a:hover{background:#f1f7f6}
.fxf-lang a[aria-current]{color:#075f56;background:#dcf7ef}
.fxf-lang a[aria-current]:after{content:"✓";font-size:17px}
.fxf-lang :focus-visible{outline:2px solid #0f766e;outline-offset:-2px}
@media(max-width:76rem){.fxf-lang summary span{display:none}.fxf-lang summary{padding:0 7px;gap:3px}}
@media(max-width:24rem){.fxf-lang summary:after{display:none}.fxf-lang summary{min-width:36px;padding:0 5px}}
</style>`;

export function languageMenu(code: Code, links: string) {
  return `<details class="fxf-lang" name="fxf-header">
    <summary aria-label="Language · ${locales[code][0]}">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4.4" ry="10"/><path d="M2 12h20"/></svg>
      <span lang="${languageTag(code)}">${locales[code][0]}</span>
    </summary>
    <nav aria-label="Language">${links}</nav>
  </details>`;
}
