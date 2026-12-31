export const COLORS = ["#9fe6ff", "#ffb5d3", "#cdb8ff", "#fff0bf", "#b4f3d4", "#ffc6a5"];
const INK = "#07080b";

/** The host is in the app's document, so every property is forced against its rules. */
export const HOST_STYLE = [
  "all:initial",
  "position:fixed",
  "inset:0",
  "width:100%",
  "height:100%",
  "max-width:none",
  "max-height:none",
  "margin:0",
  "padding:0",
  "border:0",
  "background:transparent",
  "display:block",
  "overflow:hidden",
  "pointer-events:none",
  "z-index:2147483647",
]
  .map((rule) => `${rule} !important`)
  .join(";");

export const ARROW = `<svg viewBox="0 0 16 16" width="20" height="20"><path d="M1.5 1.2v12.6l3.4-3.1 2.3 4.6 2.2-1-2.3-4.6h4.7z" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/></svg>`;

export const STYLES = `
*{box-sizing:border-box;margin:0;padding:0}
[hidden]{display:none!important}
.frame,.cursor,.label{position:absolute;left:0;top:0;pointer-events:none}
.frame .ring{position:absolute;inset:0;border-radius:3px}
.frame[data-kind="read"] .ring{border:2px solid var(--c);box-shadow:0 0 0 1px ${INK}d9}
.frame[data-kind="edit"] .ring{border:2px solid var(--c);box-shadow:0 0 0 1px ${INK},inset 0 0 0 1px ${INK}}
.frame[data-kind="copy"] .ring{border:1px dashed var(--c);outline:1px dashed ${INK}80;outline-offset:0;opacity:.75}
.ring i{display:none;position:absolute;width:7px;height:7px;background:var(--c);border:1px solid ${INK}}
.frame[data-kind="edit"]:not(.outer) i{display:block}
i:nth-of-type(1){left:-5px;top:-5px}i:nth-of-type(2){right:-5px;top:-5px}
i:nth-of-type(3){left:-5px;bottom:-5px}i:nth-of-type(4){right:-5px;bottom:-5px}
.label,.tag{font:600 11px/15px ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:${INK};background:var(--c);border:1px solid ${INK};border-radius:4px;padding:1px 6px;white-space:nowrap;width:max-content}
.label{font:500 11px/15px ui-monospace,SFMono-Regular,Menlo,monospace;max-width:min(240px,60vw);overflow:hidden;text-overflow:ellipsis}
.cursor{width:0;height:0}
.arrow{position:absolute;left:-2px;top:-1.5px;width:20px;height:20px;transform-origin:2px 1.5px}
.arrow svg{display:block;overflow:visible}
.arrow path{fill:var(--c)}
.tag{position:absolute;left:0;top:0;overflow:hidden}
.who{display:flex}
.type{display:inline-block;max-width:min(160px,32vw);overflow:hidden;text-overflow:ellipsis;white-space:pre}
.compact .type{display:none}
.compact .tag{padding:1px 4px}
.compact .file{max-width:56px;font-size:9px}
.file{display:block;max-width:min(200px,45vw);overflow:hidden;text-overflow:ellipsis;font:500 10px/13px ui-monospace,SFMono-Regular,Menlo,monospace}
`;
