import type { Language } from '../i18n';
import type { Report } from './reports';
import type { Slip } from './slip';

/** Names and notes are typed by people, so nothing reaches the page unescaped. */
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const e = escapeHtml;

/** Only Urdu script comes from the Nastaliq font; Latin and digits stay in the system font. */
const URDU = 'unicode-range:U+0600-06FF,U+200C-200D,U+FB50-FDFF,U+FE70-FEFF';

function page(language: Language, style: string, body: string): string {
  const urdu = language === 'ur';
  return `<!DOCTYPE html><html lang="${language}" dir="${urdu ? 'rtl' : 'ltr'}"><head>
<meta charset="utf-8"><style>
@font-face{font-family:UrduNastaliq;src:url(fonts/UrduNastaliq.ttf);font-weight:400;${URDU}}
@font-face{font-family:UrduNastaliq;src:url(fonts/UrduNastaliq_bold.ttf);font-weight:700;${URDU}}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:UrduNastaliq,sans-serif;line-height:${urdu ? 2 : 1.4};color:#000;-webkit-print-color-adjust:exact}
${style}</style></head><body>${body}</body></html>`;
}

/** For 58 or 80 mm thermal paper: one column, black only, nothing thinner than the printer's dots. */
export function slipHtml(slip: Slip, language: Language, widthMm: number): string {
  const small = widthMm < 70;
  const row = (l: { label: string; value: string; strong?: boolean }) =>
    `<div class="row${l.strong ? ' strong' : ''}"><span>${e(l.label)}</span><b>${e(l.value)}</b></div>`;
  return page(
    language,
    `@page{margin:0}
body{width:${widthMm}mm;padding:3mm ${small ? 2 : 4}mm 6mm;font-size:${small ? 9 : 10.5}pt}
header,.title,.big,footer{text-align:center}
h1{font-size:1.5em}
.title{margin:2mm 0;padding:1mm;border:0.5mm solid #000;font-weight:700}
section{border-top:0.4mm dashed #000;padding:1.5mm 0}
.row{display:flex;justify-content:space-between;gap:3mm}
.row span{flex:none;max-width:55%}.row b{text-align:end;overflow-wrap:anywhere;font-weight:600}
.strong{font-size:1.15em;font-weight:700}
.big{background:#000;color:#fff;padding:1.5mm;font-size:1.3em;font-weight:700}
ol{padding-inline-start:5mm;font-size:.85em;margin-top:2mm}
.sign{display:flex;gap:6mm;margin-top:14mm;font-size:.85em;text-align:center}
.sign div{flex:1;border-top:0.3mm solid #000}
footer{margin-top:3mm}`,
    `<header><h1>${e(slip.business)}</h1>${slip.contact.map(c => `<div>${e(c)}</div>`).join('')}</header>
<div class="title">${e(slip.title)} ${e(slip.number)}</div>
${slip.sections.map(s => `<section>${s.map(row).join('')}</section>`).join('')}
<div class="big">${e(slip.highlight.label)}: ${e(slip.highlight.value)}</div>
${slip.terms.length ? `<ol>${slip.terms.map(x => `<li>${e(x)}</li>`).join('')}</ol>` : ''}
<div class="sign">${slip.signatures.map(s => `<div>${e(s)}</div>`).join('')}</div>
<footer>${e(slip.thanks)}</footer>`,
  );
}

/** An A4 report. Table headings repeat on every page. */
export function reportHtml(report: Report, language: Language): string {
  const cell = (tag: 'th' | 'td', text: string, numeric?: boolean) =>
    `<${tag}${numeric ? ' class="n"' : ''}>${e(text)}</${tag}>`;
  const tables = report.tables.map(table => {
    const cells = (tag: 'th' | 'td', row: string[]) =>
      `<tr>${row.map((text, i) => cell(tag, text, table.columns[i].numeric)).join('')}</tr>`;
    return `<h2>${e(table.title)}</h2><table><thead>${cells('th', table.columns.map(c => c.label))}</thead>
<tbody>${table.rows.map(r => cells('td', r.cells)).join('')}
${table.total ? cells('th', table.total) : ''}</tbody></table>
${table.rows.length ? '' : `<p class="empty">${e(report.empty)}</p>`}`;
  });
  return page(
    language,
    `@page{size:A4;margin:14mm 12mm}
body{font-size:10pt}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:.7mm solid #0F4C81;padding-bottom:3mm}
h1{font-size:16pt;color:#0F4C81}header>div:last-child{text-align:end}header strong{font-size:13pt}
.facts{display:flex;flex-wrap:wrap;gap:3mm;margin:5mm 0}
.fact{flex:1 1 40mm;border:.3mm solid #CBD5E1;border-radius:2mm;padding:2mm 3mm}
.fact span{color:#475569;font-size:9pt;display:block}.fact b{font-size:13pt}
h2{font-size:12pt;margin:5mm 0 2mm;break-after:avoid}
table{width:100%;border-collapse:collapse;font-size:9pt}
th,td{padding:1.4mm 2mm;border-bottom:.2mm solid #CBD5E1;text-align:start;vertical-align:top}
th{background:#EAF1F8}tr{break-inside:avoid}.n{text-align:end;white-space:nowrap}
.empty{color:#475569;padding:3mm}footer{margin-top:6mm;color:#475569;font-size:8pt}`,
    `<header><div><h1>${e(report.business)}</h1>${report.contact.map(c => `<div>${e(c)}</div>`).join('')}</div>
<div><strong>${e(report.title)}</strong><div>${e(report.subtitle)}</div></div></header>
<div class="facts">${report.facts
      .map(x => `<div class="fact"><span>${e(x.label)}</span><b>${e(x.value)}</b></div>`)
      .join('')}</div>
${tables.join('')}<footer>${e(report.footer)}</footer>`,
  );
}
