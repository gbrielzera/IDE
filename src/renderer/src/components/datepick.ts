// Datas do DatePicker: o valor guardado é sempre AAAA-MM-DD; o formato só muda o que aparece e o que se digita.
export const DATE_FORMATS = ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'dd-MM-yyyy', 'dd.MM.yyyy'] as const
export type DateFormat = (typeof DATE_FORMATS)[number]

export const pickFormat = (v: unknown): DateFormat => (DATE_FORMATS as readonly string[]).includes(String(v)) ? (v as DateFormat) : 'dd/MM/yyyy'

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/** Existe mesmo no calendário? (30/02 não existe). */
export function validIso(iso: string): boolean {
  const m = ISO.exec(iso)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

export function formatDate(iso: string, format: DateFormat): string {
  const m = ISO.exec(iso)
  if (!m || !validIso(iso)) return ''
  const sep = format.includes('/') ? '/' : format.includes('.') ? '.' : '-'
  const parts = format.split(sep).map((token) => (token === 'dd' ? m[3] : token === 'MM' ? m[2] : m[1]))
  return parts.join(sep)
}

/** Lê o que o usuário digitou no formato escolhido. Devolve AAAA-MM-DD ou null. */
export function parseDate(text: string, format: DateFormat): string | null {
  const sep = format.includes('/') ? '/' : format.includes('.') ? '.' : '-'
  const tokens = format.split(sep)
  const parts = text.trim().split(sep)
  if (parts.length !== tokens.length || parts.some((p) => !/^\d+$/.test(p))) return null
  const get = (token: string): string => parts[tokens.indexOf(token)]
  const year = get('yyyy')
  if (year.length !== 4) return null
  const iso = `${year}-${get('MM').padStart(2, '0')}-${get('dd').padStart(2, '0')}`
  return validIso(iso) ? iso : null
}

const pad = (n: number): string => String(n).padStart(2, '0')
export const toIso = (y: number, m: number, d: number): string => `${String(y).padStart(4, '0')}-${pad(m + 1)}-${pad(d)}` // m de 0 a 11

export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Os 42 dias (6 semanas) mostrados para o mês, começando no primeiro dia da semana escolhido (0 = domingo, 1 = segunda). */
export function monthGrid(year: number, month: number, firstDay: 0 | 1): Array<{ iso: string; day: number; inMonth: boolean }> {
  const first = new Date(Date.UTC(year, month, 1))
  const lead = (first.getUTCDay() - firstDay + 7) % 7
  const out: Array<{ iso: string; day: number; inMonth: boolean }> = []
  for (let i = 0; i < 42; i++) {
    const d = new Date(Date.UTC(year, month, 1 - lead + i))
    out.push({ iso: toIso(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), day: d.getUTCDate(), inMonth: d.getUTCMonth() === month })
  }
  return out
}

export function weekdayLabels(firstDay: 0 | 1): string[] {
  return [...WEEKDAYS.slice(firstDay), ...WEEKDAYS.slice(0, firstDay)]
}

export function inRange(iso: string, min: string, max: string): boolean {
  return (!min || iso >= min) && (!max || iso <= max)
}
