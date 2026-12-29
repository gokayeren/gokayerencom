export class Raw { readonly s: string; constructor(s: string) { this.s = s } toString() { return this.s } }
const esc = (v: unknown): string => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(esc).join('')
  : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
/** Bütün değerler kaçışlanır; ham HTML yalnızca Raw ile girer. */
export const html = (s: TemplateStringsArray, ...v: unknown[]) => new Raw(s.reduce((o, p, i) => o + esc(v[i - 1]) + p))
export const json = (v: unknown) => new Raw(JSON.stringify(v).replace(/</g, '\\u003c'))

/** Yazılar için küçük biçim: ## başlık, - liste, **kalın**, [bağlantı](https://…). */
export function prose(source: string) {
  const inline = (s: string) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" rel="noopener">$1</a>')
  return new Raw(source.replace(/\r/g, '').split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => {
    if (b.startsWith('## ')) return `<h2>${inline(b.slice(3))}</h2>`
    const lines = b.split('\n')
    if (lines.every((l) => l.startsWith('- '))) return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`
    return `<p>${lines.map(inline).join('<br>')}</p>`
  }).join('\n'))
}
