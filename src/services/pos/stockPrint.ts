import { format } from 'date-fns';
import { colorName, photo } from './items';
import { num } from './logic';
import { bandHtml, esc, printPages } from './print';
import { REPORT_CSS } from './reportPrint';
import type { StockLine } from './stock';
import type { PosSettings } from './types';

/** The sales report's look, four figures across, and an empty box on each line for counting the shelf. */
const CSS = `${REPORT_CSS}
.ps-figs{grid-template-columns:1.35fr repeat(3,1fr)}
.ps-box{display:block;width:15mm;height:6.4mm;margin:0 auto;border:.5pt solid var(--rule);border-radius:1.6mm}
.pr-t td.z{color:var(--soft)}
.pr-t td.w small{display:block;font-size:7.6pt;color:var(--soft);line-height:1.3;white-space:nowrap}
`;

const FIRST = 16;
const NEXT = 20;

const ltr = (text: string | number) => `<bdi class="ltr">${esc(String(text))}</bdi>`;

/** The stock on A4: what was counted, sold and returned, what is left, and a box to write what is on the shelf. */
export function printStock(lines: StockLine[], filters: string, settings: PosSettings): Promise<void> {
  const counted = lines.filter((l) => l.row);
  const figures: [string, string, string][] = [
    ['ماوە', num(lines.reduce((n, l) => n + Math.max(0, l.left), 0)), `${ltr(num(lines.filter((l) => l.left > 0).length))} جۆر و ڕەنگ`],
    ['فرۆشراوی ئەمڕۆ', num(counted.reduce((n, l) => n + (l.row?.soldToday ?? 0), 0)), 'دانە'],
    ['کەم ماوە', num(lines.filter((l) => l.left > 0 && l.left <= 2).length), `${ltr('1–2')} دانە ماوە`],
    ['نەماوە', num(lines.filter((l) => l.left <= 0).length), 'جۆر و ڕەنگ'],
  ];
  const rows = lines.map((l) => {
    const image = photo(l.image);
    const when = l.row ? `<b>${ltr(num(l.row.counted))}</b><small>${ltr(format(new Date(l.row.countedAt), 'dd/MM HH:mm'))}</small>` : '—';
    return (
      `<td><div class="pv-pic">${image ? `<img src="${esc(image)}" alt="">` : ''}</div></td>` +
      `<td class="k">${ltr(l.code)}</td>` +
      `<td><div class="pv-it"><b>${esc([l.name, l.color && colorName(l.color)].filter(Boolean).join(' · '))}</b></div></td>` +
      `<td class="c w">${when}</td><td class="c">${l.row?.sold ? ltr(num(l.row.sold)) : '—'}</td><td class="c">${l.row?.returned ? ltr(num(l.row.returned)) : '—'}</td>` +
      `<td class="c a${l.left <= 0 ? ' z' : ''}">${ltr(num(l.left))}</td><td><span class="ps-box"></span></td>`
    );
  });
  const pages: string[][] = [rows.slice(0, FIRST)];
  for (let at = FIRST; at < rows.length; at += NEXT) pages.push(rows.slice(at, at + NEXT));

  const head =
    `<colgroup><col style="width:13mm"><col style="width:26mm"><col><col style="width:20mm"><col style="width:15mm"><col style="width:15mm"><col style="width:15mm"><col style="width:22mm"></colgroup>` +
    `<thead><tr><th>وێنە</th><th>کۆد</th><th>کاڵا</th><th class="c">ژمێردراو</th><th class="c">فرۆشراو</th><th class="c">گەڕاوە</th><th class="c">ماوە</th><th class="c">لە ڕەفە</th></tr></thead>`;
  const sum = (pick: (l: StockLine) => number) => num(lines.reduce((n, l) => n + pick(l), 0));
  const foot =
    `<tfoot><tr><td></td><td colspan="3">کۆی گشتی</td><td class="c">${ltr(sum((l) => l.row?.sold ?? 0))}</td>` +
    `<td class="c">${ltr(sum((l) => l.row?.returned ?? 0))}</td><td class="c">${ltr(sum((l) => l.left))}</td><td></td></tr></tfoot>`;
  const day = format(new Date(), 'dd/MM/yyyy');
  const printed = format(new Date(), 'dd/MM/yyyy HH:mm');

  const html = `<div class="pv">${pages
    .map(
      (page, i) =>
        `<section class="pv-page">${bandHtml(settings, 'کۆگا')}` +
        `<div class="pr-sub"><div><b>${ltr(day)}</b><span dir="auto">${esc(filters || 'هەموو کاڵاکان')}</span></div>` +
        `<div class="e"><span>چاپکراوە ${ltr(printed)}</span></div></div>` +
        (i === 0 ? `<div class="pr-figs ps-figs">${figures.map(([l, v, n]) => `<div><small>${l}</small><b>${ltr(v)}</b><i>${n}</i></div>`).join('')}</div>` : '') +
        `<div class="pv-bar"><span>کاڵاکان</span><span>${ltr(num(lines.length))} جۆر و ڕەنگ</span></div>` +
        `<table class="pv-table pr-t">${head}<tbody>${page.map((r) => `<tr>${r}</tr>`).join('')}</tbody>${i === pages.length - 1 ? foot : ''}</table>` +
        `<div class="pv-gap"></div><div class="pv-foot"><span class="ltr">Vio Company · www.vioappliance.com</span><span>کۆگا · ${ltr(day)}</span><span>پەڕەی ${ltr(`${i + 1} / ${pages.length}`)}</span></div></section>`,
    )
    .join('')}</div>`;
  return printPages(html, `Vio stock ${day.replace(/\//g, '-')}`, CSS);
}
