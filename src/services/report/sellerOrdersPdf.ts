import { format } from 'date-fns';
import { APP_NAME, BRAND, BRAND_NAME, logoSvgMarkup } from '@/brand';
import { GENDER_LABEL, SHIFT_LABEL, STATUS_LABEL, countsAsSale, formatIqd, purchaseText } from '@/services/orders/options';
import type { SellerOrder } from '@/services/orders/types';

const STATUS_PAINT: Record<string, string> = {
  new: 'color:#3730A3;background:#EEF2FF;',
  delivered: 'color:#0C7A43;background:#E6F7EE;',
  cancelled: 'color:#9F1239;background:#FFE4E6;',
  returned: 'color:#8A5A00;background:#FEF3C7;',
};

/**
 * A seller's own orders as a print-ready, Vio-branded A4 PDF: every order with
 * everything saved on it, in a new tab whose print dialog saves it as PDF.
 * Opened straight from the tap, so phones do not block the new tab.
 */
export function exportSellerOrdersPdf(input: { orders: SellerOrder[]; seller: string; period: string }): void {
  const win = window.open('', '_blank');
  if (!win) return;
  win.document.write(buildSellerOrdersPdfHtml(input));
  win.document.close();
}

export function buildSellerOrdersPdfHtml({ orders, seller, period }: { orders: SellerOrder[]; seller: string; period: string }): string {
  // The print window has no address of its own, so the font needs the full URL.
  const fontUrl = `${window.location.origin}/fonts/Rabar_013.ttf`;
  const sales = orders.filter((o) => countsAsSale(o.status));
  const total = sales.reduce((n, o) => n + o.totalPrice, 0);
  const pieces = orders.reduce((n, o) => n + (o.quantity ?? 1), 0);
  const count = (status: SellerOrder['status']) => orders.filter((o) => o.status === status).length;
  const when = (iso: string) => format(new Date(iso), 'd MMM yy, hh:mm a');

  const rows = orders
    .map((o) => {
      const later = o.source === 'app' && format(new Date(o.createdAt), 'yyyy-MM-dd') !== format(new Date(o.enteredAt), 'yyyy-MM-dd');
      const tags = [o.source === 'import' && 'Old sheet', later && `Saved ${when(o.enteredAt)}`, o.editedAt && `Edited ${when(o.editedAt)}`].filter(Boolean);
      const sold = [o.platform, o.shift ? SHIFT_LABEL[o.shift].en : '', purchaseText(o.purchaseCount, o.purchase)].filter(Boolean);
      return (
        `<tr class="${countsAsSale(o.status) ? '' : 'void'}">` +
        `<td class="nowrap"><b>#${o.orderNo}</b><small>${esc(when(o.createdAt))}</small>${tags.map((t) => `<small class="tag">${esc(String(t))}</small>`).join('')}</td>` +
        `<td><b dir="auto">${esc(o.customerName)}</b>${o.gender ? `<small>${esc(GENDER_LABEL[o.gender].en)}</small>` : ''}</td>` +
        `<td class="nowrap mono">${esc(o.customerPhone)}${o.secondPhone ? `<small>${esc(o.secondPhone)}</small>` : ''}</td>` +
        `<td><b dir="auto">${esc(o.city)}</b><small dir="auto">${esc(o.address)}</small></td>` +
        `<td><b>${esc(o.itemModel || '—')}</b><small dir="auto">${esc(o.itemCategory)}</small></td>` +
        `<td class="num">${o.quantity ?? 1}</td>` +
        `<td class="num nowrap"><b>${esc(o.totalPrice.toLocaleString('en-US'))}</b><small>IQD</small></td>` +
        `<td>${sold.map((s, i) => (i ? `<small>${esc(s)}</small>` : `<b>${esc(s)}</b>`)).join('') || '—'}</td>` +
        `<td><span class="pill" style="${STATUS_PAINT[o.status]}">${esc(STATUS_LABEL[o.status])}</span></td>` +
        `<td dir="auto" class="note">${esc(o.note.trim())}</td>` +
        `</tr>`
      );
    })
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(seller)} orders — ${esc(period)}</title>
<style>
@page{size:A4 landscape;margin:10mm}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@font-face{font-family:'Rabar 013';src:url('${fontUrl}') format('truetype');font-display:block;unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F}
html{color-scheme:light;background:#fff}
body{font-family:'Rabar 013','Segoe UI',Tahoma,Arial,sans-serif;color:#1f2937;background:#fff;font-size:10px;margin:0}
.band{display:flex;align-items:center;gap:16px;background:${BRAND.red};color:#fff;border-radius:12px;padding:14px 20px}
.brand{font-size:22px;font-weight:800}.sub{font-size:9px;letter-spacing:2px;text-transform:uppercase;opacity:.8}
.divider{width:1px;height:40px;background:#ffffff55}.title{font-size:19px;font-weight:700}.period{font-size:11px;opacity:.9;margin-top:3px}
.when{margin-left:auto;text-align:right;font-size:10px;opacity:.9}
.kpis{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:12px 0}
.kpi{border:1px solid ${BRAND.redLine};border-radius:10px;padding:9px 12px}
.kpi b{display:block;font-size:17px;font-variant-numeric:tabular-nums}.kpi span{color:#6b7280;font-size:10px}
.kpi.main{background:${BRAND.redTint}}.kpi.main b{color:${BRAND.redDark}}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th{background:${BRAND.red};color:#fff;text-align:left;text-transform:uppercase;font-size:8.5px;letter-spacing:.5px;padding:7px 6px}
td{padding:6px;border-bottom:1px solid #f0e2e3;vertical-align:top;overflow-wrap:anywhere}
td b{display:block;font-weight:700}td small{display:block;color:#6b7280;font-size:9px;margin-top:1px}
td small.tag{color:#8A5A00}
[dir=auto]{text-align:left}
td.num{text-align:right;font-variant-numeric:tabular-nums}.nowrap{white-space:nowrap}.mono{font-family:Menlo,Consolas,monospace;font-size:9.5px}
td.note{color:#4b5563;white-space:pre-line}
tr.void td{color:#9ca3af}tr.void td b{text-decoration:line-through}
.pill{display:inline-block;border-radius:99px;padding:2px 8px;font-weight:700;font-size:9px;white-space:nowrap}
tfoot td{font-weight:800;background:${BRAND.redTint};border-top:2px solid ${BRAND.red}}
.empty{color:#9ca3af;text-align:center;padding:24px}
.foot{margin-top:12px;padding-top:8px;border-top:1px solid #eee;color:#9ca3af;font-size:9px;display:flex;justify-content:space-between}
thead{display:table-header-group}tr{break-inside:avoid}
</style></head><body>
<div class="band"><div>${logoSvgMarkup(40, 10)}</div><div><div class="brand">${esc(BRAND_NAME)}</div><div class="sub">${esc(APP_NAME)}</div></div><div class="divider"></div><div><div class="title" dir="auto">${esc(seller)} · orders</div><div class="period">${esc(period)}</div></div><div class="when">Made<br><b>${esc(format(new Date(), 'd MMM yyyy, hh:mm a'))}</b></div></div>
<div class="kpis">
<div class="kpi"><b>${orders.length}</b><span>Orders</span></div>
<div class="kpi main"><b>${esc(formatIqd(total))}</b><span>Sales (cancelled &amp; returned not counted)</span></div>
<div class="kpi"><b>${pieces}</b><span>Pieces</span></div>
<div class="kpi"><b>${count('new')}</b><span>New</span></div>
<div class="kpi"><b>${count('delivered')}</b><span>Delivered</span></div>
<div class="kpi"><b>${count('cancelled') + count('returned')}</b><span>Cancelled or returned</span></div>
</div>
<table>
<colgroup><col style="width:10%"><col style="width:11%"><col style="width:9.5%"><col style="width:15%"><col style="width:11%"><col style="width:4%"><col style="width:8%"><col style="width:10%"><col style="width:7%"><col></colgroup>
<thead><tr><th>Order</th><th>Customer</th><th>Phone</th><th>Delivery</th><th>Item</th><th style="text-align:right">Pcs</th><th style="text-align:right">Price</th><th>Sold on</th><th>Status</th><th>Note</th></tr></thead>
<tbody>${rows || '<tr><td colspan="10" class="empty">No orders.</td></tr>'}</tbody>
<tfoot><tr><td colspan="5">Total — ${sales.length} sales of ${orders.length} orders</td><td class="num">${pieces}</td><td class="num nowrap">${esc(total.toLocaleString('en-US'))}</td><td colspan="3"></td></tr></tfoot></table>
<div class="foot"><span>${logoSvgMarkup(14, 3)} ${esc(APP_NAME)}</span><span dir="auto">${esc(seller)} · ${esc(period)}</span></div>
<script>window.addEventListener('load',()=>(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>setTimeout(()=>window.print(),300)));</script>
</body></html>`;
}

function esc(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
