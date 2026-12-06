// Controles de dados da janela de execução: DataGrid, ListView e LogViewer.
import { useEffect, useRef, useState } from 'react'
import { cellText, pageCount, pageSlice, viewIndexes } from '../components/dataview'

export interface DataCtl {
  id: string
  p: Record<string, unknown>
  disabled: boolean
  /** Atualiza o componente na tela, avisa o Python (sync) e dispara o evento, se houver. */
  change(id: string, prop: string, value: unknown, event?: { name: string; args?: Record<string, unknown> }): void
  fire(id: string, name: string, args?: Record<string, unknown>): void
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))

/** "Título | detalhe" → duas linhas. */
export function splitItem(text: string): { title: string; detail: string } {
  const i = text.indexOf('|')
  return i < 0 ? { title: text.trim(), detail: '' } : { title: text.slice(0, i).trim(), detail: text.slice(i + 1).trim() }
}

function asRows(v: unknown): unknown[][] {
  return Array.isArray(v) ? v.map((r) => (Array.isArray(r) ? r : [r])) : []
}

function asFilters(v: unknown): Record<string, string> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return {}
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, str(x)]))
}

function asIndexes(v: unknown): number[] {
  return Array.isArray(v) ? v.filter((i): i is number => Number.isInteger(i)) : []
}

export function DataGridView({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const rows = asRows(p.rows)
  const cols = strings(p.columns)
  const width = Math.max(cols.length, rows.reduce((m, r) => Math.max(m, r.length), 0))
  const filters = asFilters(p.filters)
  const sortColumn = num(p.sortColumn, -1)
  const descending = p.sortDescending === true
  const view = viewIndexes(rows, { sortColumn, sortDescending: descending, filters })
  const paged = p.pagination === true
  const size = Math.max(1, Math.round(num(p.pageSize, 20)))
  const pages = paged ? pageCount(view.length, size) : 1
  const page = Math.min(Math.max(0, Math.round(num(p.page, 0))), pages - 1)
  const shown = pageSlice(view, page, size, paged)
  const selected = new Set(asIndexes(p.selectedIndexes))
  const multiple = p.selectionMode === 'multiple'
  const [editing, setEditing] = useState<{ row: number; col: number } | null>(null)
  const [draft, setDraft] = useState('')

  const goTo = (n: number): void => {
    const next = Math.min(Math.max(0, n), pages - 1)
    if (next !== page) change(id, 'page', next, { name: 'page_change', args: { page: next } })
  }

  const sortBy = (c: number): void => {
    // Primeiro clique: crescente; segundo: decrescente; terceiro: sem ordem.
    const next = sortColumn !== c ? { column: c, desc: false } : !descending ? { column: c, desc: true } : { column: -1, desc: false }
    change(id, 'sortColumn', next.column)
    change(id, 'page', 0)
    change(id, 'sortDescending', next.desc, { name: 'sort', args: { column: next.column, descending: next.desc } })
  }

  const setFilter = (col: number, value: string): void => {
    const next = { ...filters }
    if (value === '') delete next[String(col)]
    else next[String(col)] = value
    change(id, 'filters', next)
    change(id, 'page', 0)
  }

  const clickRow = (index: number, e: React.MouseEvent): void => {
    if (p.selectable === false || disabled) return
    let next: number[]
    if (multiple && (e.ctrlKey || e.metaKey)) next = selected.has(index) ? [...selected].filter((i) => i !== index) : [...selected, index].sort((a, b) => a - b)
    else if (multiple && e.shiftKey && selected.size > 0) {
      const anchor = [...selected][0]
      const [from, to] = [Math.min(anchor, index), Math.max(anchor, index)]
      next = view.filter((i) => i >= from && i <= to)
    } else next = [index]
    change(id, 'selectedIndexes', next, { name: 'selection_change', args: { indexes: next, rows: next.map((i) => rows[i]), index: next[0] ?? -1 } })
    fire(id, 'row_click', { index, row: rows[index] })
  }

  const commitEdit = (): void => {
    if (!editing) return
    const { row, col } = editing
    setEditing(null)
    const old = rows[row]?.[col]
    const value: unknown = typeof old === 'number' && draft.trim() !== '' && Number.isFinite(Number(draft.replace(',', '.'))) ? Number(draft.replace(',', '.')) : draft
    if (value === old || (old == null && draft === '')) return
    const next = rows.map((r) => [...r])
    next[row] = [...next[row]]
    while (next[row].length <= col) next[row].push(null)
    next[row][col] = value
    change(id, 'rows', next, { name: 'cell_edit', args: { row, column: col, value } })
  }

  return (
    <div className={`r-grid${p.showGridLines === false ? ' no-lines' : ''}${p.alternatingRows === false ? '' : ' zebra'}`} tabIndex={0}>
      <div className="r-grid-scroll">
        <table>
          {p.showHeader !== false && (
            <thead>
              <tr>
                {Array.from({ length: width }, (_, c) => (
                  <th key={c} className={p.sortable !== false ? 'sortable' : undefined} onClick={() => p.sortable !== false && !disabled && sortBy(c)} aria-sort={sortColumn === c ? (descending ? 'descending' : 'ascending') : 'none'}>
                    {cols[c] ?? `Coluna ${c + 1}`}
                    {sortColumn === c && <span className="r-sort">{descending ? ' ▼' : ' ▲'}</span>}
                  </th>
                ))}
              </tr>
              {p.filterable === true && (
                <tr className="r-grid-filters">
                  {Array.from({ length: width }, (_, c) => (
                    <th key={c}>
                      <input
                        type="search"
                        aria-label={`Filtrar ${cols[c] ?? c + 1}`}
                        value={filters[String(c)] ?? ''}
                        disabled={disabled}
                        placeholder="filtrar"
                        onChange={(e) => setFilter(c, e.target.value)}
                        onBlur={(e) => fire(id, 'filter', { column: c, value: e.target.value })}
                        onKeyDown={(e) => e.key === 'Enter' && fire(id, 'filter', { column: c, value: (e.target as HTMLInputElement).value })}
                      />
                    </th>
                  ))}
                </tr>
              )}
            </thead>
          )}
          <tbody>
            {shown.map((i) => (
              <tr
                key={i}
                data-row={i}
                className={selected.has(i) ? 'on' : undefined}
                onClick={(e) => clickRow(i, e)}
                onDoubleClick={() => fire(id, 'row_double_click', { index: i, row: rows[i] })}
              >
                {Array.from({ length: width }, (_, c) => {
                  const v = rows[i][c]
                  const isEditing = editing?.row === i && editing.col === c
                  return (
                    <td
                      key={c}
                      className={typeof v === 'number' ? 'num' : undefined}
                      onDoubleClick={() => {
                        if (p.editable === true && !disabled) {
                          setEditing({ row: i, col: c })
                          setDraft(cellText(v))
                        }
                      }}
                    >
                      {isEditing ? (
                        <input
                          className="r-cell-edit"
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onBlur={commitEdit}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitEdit()
                            else if (e.key === 'Escape') setEditing(null)
                          }}
                        />
                      ) : (
                        cellText(v)
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <div className="r-grid-empty">{str(p.emptyMessage) || 'Sem dados'}</div>}
      </div>
      {paged && (
        <div className="r-grid-pager">
          <button disabled={disabled || page === 0} onClick={() => goTo(0)} aria-label="Primeira página">
            «
          </button>
          <button disabled={disabled || page === 0} onClick={() => goTo(page - 1)} aria-label="Página anterior">
            ‹
          </button>
          <span data-testid={`pager-${id}`}>
            Página {page + 1} de {pages} · {view.length} linha{view.length === 1 ? '' : 's'}
          </span>
          <button disabled={disabled || page >= pages - 1} onClick={() => goTo(page + 1)} aria-label="Próxima página">
            ›
          </button>
          <button disabled={disabled || page >= pages - 1} onClick={() => goTo(pages - 1)} aria-label="Última página">
            »
          </button>
        </div>
      )}
    </div>
  )
}

export function ListViewControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const items = strings(p.items)
  const multiple = p.selectionMode === 'multiple'
  const selected = new Set(multiple ? asIndexes(p.selectedIndexes) : [num(p.selectedIndex, -1)])
  const height = Math.max(20, num(p.itemHeight, 40))
  const pick = (i: number, e: React.MouseEvent): void => {
    if (disabled) return
    const next = multiple && (e.ctrlKey || e.metaKey) ? (selected.has(i) ? [...selected].filter((j) => j !== i) : [...selected, i].sort((a, b) => a - b)) : [i]
    change(id, 'selectedIndexes', next)
    change(id, 'selectedIndex', next.includes(i) ? i : (next[0] ?? -1), { name: 'change', args: { index: next.includes(i) ? i : (next[0] ?? -1), value: items[i], indexes: next } })
  }
  return (
    <div className={`r-listview${disabled ? ' is-disabled' : ''}`} role="listbox" aria-multiselectable={multiple} tabIndex={0}>
      {items.length === 0 && <div className="r-lv-empty">{str(p.emptyMessage) || 'Lista vazia'}</div>}
      {items.map((item, i) => {
        const { title, detail } = splitItem(item)
        return (
          <div
            key={i}
            role="option"
            aria-selected={selected.has(i)}
            className={`r-lv-item${selected.has(i) ? ' on' : ''}`}
            style={{ minHeight: height }}
            onClick={(e) => pick(i, e)}
            onDoubleClick={() => !disabled && fire(id, 'double_click', { index: i, value: item })}
          >
            <span className="r-lv-title">{title}</span>
            {detail && <span className="r-lv-detail">{detail}</span>}
          </div>
        )
      })}
    </div>
  )
}

const RANK: Record<string, number> = { info: 0, warning: 1, error: 2 }

export function LogViewControl({ id, p, disabled, change, fire }: DataCtl): React.JSX.Element {
  const entries = (Array.isArray(p.entries) ? p.entries : []).filter((e): e is Record<string, unknown> => typeof e === 'object' && e !== null)
  const level = str(p.filterLevel) || 'all'
  const shown = entries.map((e, index) => ({ e, index })).filter(({ e }) => level === 'all' || (RANK[str(e.level)] ?? 0) >= (RANK[level] ?? 0))
  const box = useRef<HTMLDivElement>(null)
  const count = entries.length
  useEffect(() => {
    if (p.autoScroll !== false && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [count, level, p.autoScroll])
  return (
    <div className="r-log">
      <div className="r-log-bar">
        <label>
          Nível{' '}
          <select value={level} disabled={disabled} onChange={(e) => change(id, 'filterLevel', e.target.value, { name: 'filter_change', args: { level: e.target.value } })}>
            <option value="all">todos</option>
            <option value="info">info e acima</option>
            <option value="warning">avisos e erros</option>
            <option value="error">só erros</option>
          </select>
        </label>
        <span className="r-log-count">{shown.length === count ? `${count}` : `${shown.length} de ${count}`}</span>
      </div>
      <div className="r-log-body" ref={box} data-scroll-id={id} tabIndex={0}>
        {shown.map(({ e, index }) => (
          <div key={index} className={`r-log-line ${str(e.level) || 'info'}`} onClick={() => fire(id, 'entry_click', { index, text: str(e.text), level: str(e.level) })}>
            {p.showTimestamp !== false && <span className="r-log-time">{str(e.time)}</span>}
            <span className="r-log-level">{(str(e.level) || 'info').toUpperCase()}</span>
            <span className="r-log-text">{str(e.text)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
