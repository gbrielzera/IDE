import { createContext, useCallback, useContext, useEffect, useReducer, useRef, useState } from 'react'
import type { FormNode } from '@shared/project'
import type { RunChange, RunComponent, RunInit } from '@shared/run'
import { childBoxStyle, childrenLayerStyle } from '../components/layoutStyle'
import { appearanceStyle } from '../components/render'
import { CATALOG_BY_TYPE } from '../components/catalog'
import { activeTab, isSectioned, layoutOf } from '../core/props'
import { accordionBands, expandedOf, initialExpanded, sectionTitles, toggledExpanded } from '../components/accordion'
import { formatMasked, rawMasked } from '../components/mask'
import { ChartControl, DataGridView, ListViewControl, LogViewControl, PropertyGridControl, TreeViewControl } from './DataControls'
import { initialExpandedPaths } from '../components/structures'
import { ImageBox } from '../components/MediaViews'
import { CodeEditorControl, PdfViewerControl, RichTextControl, WebViewControl } from './EditorControls'
import { runEdit } from './editorBridge'
import { FileDropZoneControl, FileListControl, GalleryControl, ImageViewerControl, PlayerControl } from './MediaControls'
import { ALERT_ICON, clamp, formatNumber, num, percentOf, rangeOf, safeUrl, toggleText } from '../components/numeric'
import { insetTop } from '../core/tree'

/** O tipo declara esse evento no registro? (só então a janela o envia ao Python) */
const hasEvent = (type: string, name: string): boolean => CATALOG_BY_TYPE[type]?.events.some((e) => e.name === name) === true

/** Propriedades atuais de cada componente: o "espelho" que a janela mostra. */
type RunState = Record<string, Record<string, unknown>>

type Action = { type: 'init'; components: Record<string, RunComponent> } | { type: 'set'; changes: RunChange[] }

function reducer(state: RunState, action: Action): RunState {
  if (action.type === 'init')
    return Object.fromEntries(
      Object.entries(action.components).map(([id, c]) => [
          id,
          c.type === 'Accordion' && c.props.expandedIndexes == null
            ? { ...c.props, expandedIndexes: initialExpanded(c.props) }
            : c.type === 'TreeView' && c.props.expandedPaths == null
              ? { ...c.props, expandedPaths: initialExpandedPaths(c.props) }
              : c.props
        ])
    )
  const next = { ...state }
  for (const { id, prop, value } of action.changes) {
    const current = next[id]
    if (current) next[id] = { ...current, [prop]: value }
  }
  return next
}

interface Ctx {
  state: RunState
  /** O usuário mexeu num componente: atualiza a tela, avisa o Python (sync) e dispara o evento. */
  change(id: string, prop: string, value: unknown, event?: { name: string; args?: Record<string, unknown> }): void
  fire(id: string, name: string, args?: Record<string, unknown>): void
  /** Abre a janela de escolha de arquivo do FilePicker e entrega o resultado ao Python. */
  pickFile(id: string): Promise<void>
}

const RunContext = createContext<Ctx>(null as unknown as Ctx)

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const JUSTIFY: Record<string, string> = { left: 'flex-start', center: 'center', right: 'flex-end' }

/** Valor de cada campo de texto quando ele ganhou o foco: `change` só dispara se, ao sair, o valor for outro. */
const focusValues = new Map<string, string>()

/**
 * Eventos de edição de um campo de texto: `input` a cada tecla (feito por quem chama, com `change()`), e `change`
 * quando o usuário termina: sai do campo, ou aperta Enter (campos de uma linha), com o valor diferente do inicial.
 */
function commitHandlers(id: string, fire: Ctx['fire'], enter: boolean): {
  onFocus(e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>): void
  onBlur(e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>): void
  onKeyDown?(e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): void
} {
  const commit = (value: string): void => {
    const before = focusValues.get(id)
    if (before !== undefined && before !== value) {
      focusValues.set(id, value)
      fire(id, 'change', { value })
    }
  }
  return {
    onFocus: (e) => focusValues.set(id, e.target.value),
    onBlur: (e) => {
      commit(e.target.value)
      focusValues.delete(id)
    },
    onKeyDown: enter ? (e) => e.key === 'Enter' && commit(e.currentTarget.value) : undefined
  }
}

const PALETTE = ['#b3261e', '#e8710a', '#f2c200', '#2e7d32', '#1a73e8', '#41618a', '#7b3fa0', '#25251f']

/** Lista de caixinhas do MultiSelect (com busca opcional). */
function MultiList(props: { id: string; p: Record<string, unknown>; items: string[]; chosen: string[]; limit: number; disabled: boolean }): React.JSX.Element {
  const { change, fire } = useContext(RunContext)
  const [query, setQuery] = useState('')
  const { id, p, items, chosen, limit, disabled } = props
  const shown = p.searchable === true && query ? items.filter((i) => i.toLowerCase().includes(query.toLowerCase())) : items
  const toggle = (item: string): void => {
    const on = chosen.includes(item)
    if (!on && limit > 0 && chosen.length >= limit) return // no máximo de escolhas
    const next = on ? chosen.filter((c) => c !== item) : [...chosen, item]
    change(id, 'selectedItems', next, { name: 'change', args: { value: next, items: next } })
    fire(id, on ? 'deselect' : 'select', { value: item })
  }
  return (
    <div className="r-input r-list r-multi" role="group">
      {p.searchable === true && (
        <input className="r-multi-search" type="search" placeholder="Buscar..." value={query} onChange={(e) => setQuery(e.target.value)} disabled={disabled} />
      )}
      {items.length === 0 && <div className="r-multi-empty">{str(p.emptyMessage)}</div>}
      {shown.map((item, i) => (
        <label key={i} className="r-list-item r-multi-item">
          <input
            type="checkbox"
            checked={chosen.includes(item)}
            disabled={disabled || (!chosen.includes(item) && limit > 0 && chosen.length >= limit)}
            onChange={() => toggle(item)}
          />
          {item}
        </label>
      ))}
    </div>
  )
}

function Control({ node, p }: { node: FormNode; p: Record<string, unknown> }): React.JSX.Element | null {
  const { change, fire, pickFile } = useContext(RunContext)
  const id = node.id
  const disabled = p.enabled === false
  const items = strings(p.items)
  const selected = typeof p.selectedIndex === 'number' && p.selectedIndex >= 0 && p.selectedIndex < items.length ? p.selectedIndex : -1
  const click = (e: React.MouseEvent): void => {
    e.stopPropagation() // o clique é só do componente em que se clicou, não dos pais
    fire(id, 'click')
  }

  switch (node.type) {
    case 'Label':
      return (
        <div className="r-label" style={{ justifyContent: JUSTIFY[str(p.align)] ?? 'flex-start' }} onClick={click}>
          {str(p.text)}
        </div>
      )
    case 'Button':
      return (
        <button className="r-button" disabled={disabled} onClick={click}>
          {str(p.text)}
        </button>
      )
    case 'TextField':
      return (
        <input
          className="r-input"
          type="text"
          value={str(p.value)}
          placeholder={str(p.placeholder)}
          readOnly={p.readOnly === true}
          disabled={disabled}
          onChange={(e) => change(id, 'value', e.target.value, { name: 'input', args: { value: e.target.value } })}
          {...commitHandlers(id, fire, true)}
        />
      )
    case 'TextArea':
      return (
        <textarea
          className="r-input r-textarea"
          value={str(p.value)}
          readOnly={p.readOnly === true}
          disabled={disabled}
          onChange={(e) => change(id, 'value', e.target.value, { name: 'input', args: { value: e.target.value } })}
          {...commitHandlers(id, fire, false)}
        />
      )
    case 'CheckBox':
      return (
        <label className="r-check">
          <input
            type="checkbox"
            checked={p.checked === true}
            disabled={disabled}
            onChange={(e) => change(id, 'checked', e.target.checked, { name: 'change', args: { checked: e.target.checked } })}
          />
          {str(p.text)}
        </label>
      )
    case 'RadioGroup':
      return (
        <div className="r-radios">
          {items.map((item, i) => (
            <label key={i} className="r-check">
              <input
                type="radio"
                name={`radio-${id}`}
                checked={selected === i}
                disabled={disabled}
                onChange={() => change(id, 'selectedIndex', i, { name: 'change', args: { index: i, value: item } })}
              />
              {item}
            </label>
          ))}
        </div>
      )
    case 'ComboBox':
      return (
        <select
          className="r-input r-combo"
          value={String(selected)}
          disabled={disabled}
          onChange={(e) => {
            const i = Number(e.target.value)
            change(id, 'selectedIndex', i, { name: 'change', args: { index: i, value: items[i] } })
          }}
        >
          {selected === -1 && <option value="-1" />}
          {items.map((item, i) => (
            <option key={i} value={i}>
              {item}
            </option>
          ))}
        </select>
      )
    case 'ListBox':
      return (
        <div className={`r-input r-list${disabled ? ' is-disabled' : ''}`}>
          {items.map((item, i) => (
            <div
              key={i}
              className={`r-list-item${selected === i ? ' on' : ''}`}
              onClick={() => !disabled && change(id, 'selectedIndex', i, { name: 'change', args: { index: i, value: item } })}
              onDoubleClick={() => !disabled && fire(id, 'double_click', { index: i, value: item })}
            >
              {item}
            </div>
          ))}
        </div>
      )
    case 'Image':
      return (
        <div className="r-image" onClick={click}>
          <ImageBox source={str(p.source)} stretch={str(p.stretch) || 'fit'} />
        </div>
      )
    case 'Panel':
      return <div className="r-panel" onClick={click} />
    case 'Tabs': {
      const tabs = strings(p.tabs)
      const active = activeTab({ ...node, props: p })
      return (
        <div className="r-tabs">
          <div className="r-tabbar">
            {tabs.map((tab, i) => (
              <button
                key={i}
                className={`r-tab${active === i ? ' on' : ''}`}
                disabled={disabled}
                onClick={() => change(id, 'selectedIndex', i, { name: 'change', args: { index: i, value: tab } })}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="r-tabbody" />
        </div>
      )
    }
    case 'Table': {
      const rows = Array.isArray(p.rows) ? (p.rows as unknown[]) : []
      const sel = typeof p.selectedIndex === 'number' ? p.selectedIndex : -1
      return (
        <div className="r-input r-table">
          <table>
            <thead>
              <tr>
                {strings(p.columns).map((c, i) => (
                  <th key={i}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={i}
                  className={sel === i ? 'on' : undefined}
                  onClick={() => change(id, 'selectedIndex', i, { name: 'change', args: { index: i } })}
                >
                  {(Array.isArray(row) ? row : [row]).map((cell, j) => (
                    <td key={j}>{str(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'NumericField': {
      const { min, max } = rangeOf(p)
      const step = num(p.step, 1) > 0 ? num(p.step, 1) : 1
      const set = (raw: number): void => {
        const d = clamp(Math.round(num(p.decimals, 0)), 0, 6)
        const value = Number(clamp(raw, min, max).toFixed(d))
        if (value !== p.value) change(id, 'value', value, { name: 'change', args: { value } })
      }
      return (
        <div className={`r-affixed${p.showSpinner === false ? ' no-spinner' : ''}`}>
          {str(p.prefix) && <span className="r-affix">{str(p.prefix)}</span>}
          <NumberInput
            text={formatNumber(p.value, p.decimals)}
            min={min}
            max={max}
            step={step}
            placeholder={str(p.placeholder)}
            disabled={disabled}
            readOnly={p.readOnly === true}
            onCommit={set}
            onInput={(value) => fire(id, 'input', { value })}
          />
          {str(p.suffix) && <span className="r-affix">{str(p.suffix)}</span>}
        </div>
      )
    }
    case 'PasswordField': {
      const limit = Math.round(num(p.maxLength, 0))
      return (
        <div className="r-password">
          <input
            className="r-input"
            type={p.revealed === true ? 'text' : 'password'}
            value={str(p.value)}
            placeholder={str(p.placeholder)}
            maxLength={limit > 0 ? limit : undefined}
            readOnly={p.readOnly === true}
            disabled={disabled}
            autoComplete="off"
            onChange={(e) => change(id, 'value', e.target.value, { name: 'input', args: { value: e.target.value } })}
            {...commitHandlers(id, fire, true)}
          />
          {p.showToggle === true && (
            <button className="r-button r-eye" disabled={disabled} title={p.revealed === true ? 'Esconder' : 'Mostrar'} onClick={() => change(id, 'revealed', p.revealed !== true)}>
              {p.revealed === true ? '🙈' : '👁'}
            </button>
          )}
        </div>
      )
    }
    case 'DatePicker': {
      const setDate = (value: string): void => {
        if (value !== str(p.value)) change(id, 'value', value, { name: 'change', args: { value } })
      }
      return (
        <div className="r-password">
          <input
            className="r-input"
            type="date"
            value={str(p.value)}
            min={str(p.minDate) || undefined}
            max={str(p.maxDate) || undefined}
            disabled={disabled}
            onChange={(e) => setDate(e.target.value)}
          />
          {p.showTodayButton === true && (
            <button className="r-button r-mini" disabled={disabled} onClick={() => setDate(new Date().toLocaleDateString('sv-SE'))}>
              Hoje
            </button>
          )}
          {p.allowClear === true && (
            <button className="r-button r-eye" disabled={disabled || str(p.value) === ''} title="Limpar a data" onClick={() => setDate('')}>
              ×
            </button>
          )}
        </div>
      )
    }
    case 'Slider': {
      const { min, max } = rangeOf(p)
      const release = (): void => fire(id, 'release', { value: num(p.value) })
      return (
        <div className={`r-slider${p.orientation === 'vertical' ? ' vertical' : ''}`}>
          <input
            type="range"
            min={min}
            max={max}
            step={num(p.step, 1) > 0 ? num(p.step, 1) : 1}
            value={clamp(num(p.value), min, max)}
            disabled={disabled}
            ref={(el) => {
              // O "change" nativo de um range só dispara quando o usuário termina (solta o mouse, confirma com o teclado).
              if (el && !el.dataset.commitBound) {
                el.dataset.commitBound = '1'
                el.addEventListener('change', () => fire(id, 'change', { value: Number(el.value) }))
              }
            }}
            onChange={(e) => {
              const value = Number(e.target.value)
              change(id, 'value', value, { name: 'input', args: { value } })
            }}
            onPointerUp={release}
            onKeyUp={(e) => /^(Arrow|Page|Home|End)/.test(e.key) && release()}
          />
          {p.showValue === true && <span className="r-slider-value">{String(p.value ?? '')}</span>}
        </div>
      )
    }
    case 'ToggleSwitch':
      return (
        <label className={`r-check r-toggle${p.labelPosition === 'left' ? ' label-left' : ''}`}>
          <input
            type="checkbox"
            role="switch"
            checked={p.checked === true}
            disabled={disabled}
            onChange={(e) => change(id, 'checked', e.target.checked, { name: 'change', args: { checked: e.target.checked } })}
          />
          <span className={`r-switch${p.checked === true ? ' on' : ''}`} />
          <span className="r-toggle-text">
            {toggleText(p)}
            {str(p.description) && <small>{str(p.description)}</small>}
          </span>
        </label>
      )
    case 'ProgressBar': {
      const vertical = p.orientation === 'vertical'
      const size = `${percentOf(p)}%`
      return (
        <div
          className={`r-progress${p.indeterminate === true ? ' indeterminate' : ''}${vertical ? ' vertical' : ''}`}
          role="progressbar"
          aria-orientation={vertical ? 'vertical' : 'horizontal'}
          aria-valuemin={rangeOf(p).min}
          aria-valuemax={rangeOf(p).max}
          aria-valuenow={p.indeterminate === true ? undefined : clamp(num(p.value), rangeOf(p).min, rangeOf(p).max)}
          onClick={click}
        >
          <div className="r-progress-fill" style={p.indeterminate === true ? undefined : vertical ? { height: size } : { width: size }} />
          {p.showLabel === true && p.indeterminate !== true && <span className="r-progress-label">{percentOf(p)}%</span>}
        </div>
      )
    }
    case 'Alert':
      return (
        <div className={`r-alert v-${str(p.variant) || 'info'}`} role="alert" onClick={click}>
          {p.showIcon !== false && <span className="r-alert-icon">{ALERT_ICON[str(p.variant)] ?? ALERT_ICON.info}</span>}
          <span className="r-alert-body">
            {str(p.title) && <b>{str(p.title)}</b>}
            <span>{str(p.text)}</span>
          </span>
          {p.dismissible === true && (
            <button
              className="r-alert-close"
              aria-label="Fechar o aviso"
              onClick={(e) => {
                e.stopPropagation()
                change(id, 'visible', false, { name: 'dismiss', args: {} })
              }}
            >
              ×
            </button>
          )}
        </div>
      )
    case 'Link':
      return (
        <a
          className={`r-link${disabled ? ' is-disabled' : ''}${p.underline === false ? ' no-underline' : ''}`}
          href={safeUrl(p.url) ?? '#'}
          tabIndex={disabled ? -1 : 0}
          onClick={(e) => {
            e.preventDefault() // quem abre é o processo principal, depois de validar o endereço
            e.stopPropagation()
            if (disabled) return
            if (str(p.url)) window.vform.run.openUrl(str(p.url))
            fire(id, 'click')
          }}
        >
          {str(p.text)}
        </a>
      )
    case 'Card':
    case 'GroupBox': {
      const collapsed = p.collapsed === true
      const chevron = p.collapsible === true && (
        <button
          className="r-chevron"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir' : 'Recolher'}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation()
            change(id, 'collapsed', !collapsed, { name: collapsed ? 'expand' : 'collapse', args: {} })
          }}
        >
          {collapsed ? '▸' : '▾'}
        </button>
      )
      if (node.type === 'GroupBox')
        return (
          <div className={`r-group${p.border === false ? ' no-border' : ''}${collapsed ? ' collapsed' : ''}`} onClick={click}>
            <span className="r-group-title">
              {chevron}
              {str(p.title)}
            </span>
          </div>
        )
      return (
        <div className={`r-card${p.border === false ? ' no-border' : ''}${p.shadow === false ? ' no-shadow' : ''}${collapsed ? ' collapsed' : ''}`} onClick={click}>
          <div className="r-card-head">
            <span className="r-card-titles">
              <b>{str(p.title)}</b>
              {str(p.subtitle) && <small>{str(p.subtitle)}</small>}
            </span>
            {chevron}
          </div>
        </div>
      )
    }
    case 'TimePicker': {
      const setTime = (value: string): void => {
        if (value !== str(p.value)) change(id, 'value', value, { name: 'change', args: { value } })
      }
      return (
        <div className="r-password">
          <input
            className="r-input"
            type="time"
            step={Math.max(1, Math.round(num(p.minuteStep, 1))) * 60}
            value={str(p.value)}
            min={str(p.minTime) || undefined}
            max={str(p.maxTime) || undefined}
            disabled={disabled}
            onChange={(e) => setTime(e.target.value)}
          />
          {p.allowClear === true && (
            <button className="r-button r-eye" disabled={disabled || str(p.value) === ''} title="Limpar o horário" onClick={() => setTime('')}>
              ×
            </button>
          )}
        </div>
      )
    }
    case 'DateTimePicker': {
      const setMoment = (value: string): void => {
        if (value !== str(p.value)) change(id, 'value', value, { name: 'change', args: { value } })
      }
      return (
        <div className="r-password">
          <input
            className="r-input"
            type="datetime-local"
            step={Math.max(1, Math.round(num(p.minuteStep, 1))) * 60}
            value={str(p.value)}
            min={str(p.minDateTime) || undefined}
            max={str(p.maxDateTime) || undefined}
            disabled={disabled}
            onChange={(e) => setMoment(e.target.value)}
          />
          {p.allowClear === true && (
            <button className="r-button r-eye" disabled={disabled || str(p.value) === ''} title="Limpar a data e hora" onClick={() => setMoment('')}>
              ×
            </button>
          )}
        </div>
      )
    }
    case 'MaskedField':
      return (
        <input
          className="r-input"
          type="text"
          value={str(p.value)}
          placeholder={str(p.placeholder) || str(p.mask).replace(/[#A*]/g, str(p.maskCharacter || '_').slice(0, 1))}
          readOnly={p.readOnly === true}
          disabled={disabled}
          onChange={(e) => {
            const value = formatMasked(str(p.mask), e.target.value)
            change(id, 'value', value, { name: 'input', args: { value, raw: rawMasked(str(p.mask), value) } })
          }}
          {...commitHandlers(id, fire, true)}
        />
      )
    case 'MultiSelect': {
      const chosen = strings(p.selectedItems)
      const limit = Math.max(0, Math.round(num(p.maxSelections, 0)))
      return <MultiList id={id} p={p} items={items} chosen={chosen} limit={limit} disabled={disabled} />
    }
    case 'ColorPicker': {
      const hex = /^#[0-9a-fA-F]{6}$/.test(str(p.value)) ? str(p.value).toLowerCase() : '#000000'
      const setColor = (value: string): void => {
        if (value !== str(p.value)) change(id, 'value', value, { name: 'change', args: { value } })
      }
      return (
        <div className="r-color">
          <input type="color" value={hex} disabled={disabled} onChange={(e) => setColor(e.target.value)} aria-label="Escolher a cor" />
          <span className="r-color-hex">{hex}</span>
          {p.showPalette === true &&
            PALETTE.map((c) => (
              <button key={c} className="r-swatch" style={{ background: c }} title={c} disabled={disabled} onClick={() => setColor(c)} />
            ))}
        </div>
      )
    }
    case 'FilePicker':
      return (
        <div className="r-password r-filepicker">
          <input className="r-input" type="text" readOnly value={str(p.value)} placeholder="Nenhum arquivo" disabled={disabled} title={str(p.value)} />
          <button className="r-button r-mini" disabled={disabled} onClick={() => void pickFile(id)}>
            {str(p.buttonText) || 'Procurar...'}
          </button>
        </div>
      )
    case 'Grid':
      return <div className="r-panel" onClick={click} />
    case 'NavigationPanel': {
      const collapsed = p.collapsed === true
      return (
        <nav className={`r-nav${collapsed ? ' collapsed' : ''}`}>
          <div className="r-nav-head">
            {!collapsed && <b>{str(p.title)}</b>}
            {p.collapsible === true && (
              <button className="r-chevron" aria-label={collapsed ? 'Expandir o menu' : 'Recolher o menu'} disabled={disabled} onClick={() => change(id, 'collapsed', !collapsed)}>
                {collapsed ? '»' : '«'}
              </button>
            )}
          </div>
          {items.map((item, i) => (
            <button
              key={i}
              className={`r-nav-item${selected === i ? ' on' : ''}`}
              disabled={disabled}
              title={collapsed ? item : undefined}
              aria-current={selected === i ? 'page' : undefined}
              onClick={() => {
                change(id, 'selectedIndex', i, { name: 'change', args: { index: i, value: item } })
                fire(id, 'navigate', { index: i, value: item })
              }}
            >
              {collapsed ? item.slice(0, 1) : item}
            </button>
          ))}
        </nav>
      )
    }
    case 'ScrollArea':
      return <div className="r-scrollarea" onClick={click} />
    case 'Accordion': {
      const titles = sectionTitles(p)
      const open = new Set(expandedOf(p))
      const height = num(p.sectionHeight, 100)
      return (
        <div className="r-accordion">
          {titles.map((title, i) => (
            <div key={i} className="r-acc-section">
              <button
                className={`r-acc-head${open.has(i) ? ' on' : ''}`}
                aria-expanded={open.has(i)}
                disabled={disabled}
                onClick={() => {
                  const expanded = !open.has(i)
                  change(id, 'expandedIndexes', toggledExpanded(p, i, expanded), { name: expanded ? 'expand' : 'collapse', args: { index: i, value: title } })
                  fire(id, 'change', { index: i, value: title, expanded })
                }}
              >
                <span aria-hidden="true">{open.has(i) ? '▾' : '▸'}</span> {title}
              </button>
              {open.has(i) && <div className="r-acc-body" style={{ height }} />}
            </div>
          ))}
        </div>
      )
    }
    case 'DataGrid':
      return <DataGridView id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'ListView':
      return <ListViewControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'LogViewer':
      return <LogViewControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'TreeView':
      return <TreeViewControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'Chart':
      return <ChartControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'PropertyGrid':
      return <PropertyGridControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'ImageViewer':
      return <ImageViewerControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'ImageGallery':
      return <GalleryControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'AudioPlayer':
      return <PlayerControl kind="audio" id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'VideoPlayer':
      return <PlayerControl kind="video" id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'FileList':
      return <FileListControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'FileDropZone':
      return <FileDropZoneControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'WebView':
      return <WebViewControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'PdfViewer':
      return <PdfViewerControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'RichTextEditor':
      return <RichTextControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    case 'CodeEditor':
      return <CodeEditorControl id={id} p={p} disabled={disabled} change={change} fire={fire} />
    default:
      return <div className="r-unknown">? {node.type}</div>
  }
}

/**
 * Campo numérico: o texto fica livre enquanto se digita (dá para apagar e escrever "-") e só vira número,
 * já dentro da faixa, ao sair do campo, apertar Enter ou usar as setinhas.
 */
function NumberInput(props: { text: string; min: number; max: number; step: number; placeholder?: string; disabled: boolean; readOnly: boolean; onCommit(value: number): void; onInput?(value: number): void }): React.JSX.Element {
  const [text, setText] = useState(props.text)
  useEffect(() => setText(props.text), [props.text]) // o valor mudou por fora (script, setinhas): mostra o novo
  const commit = (raw: string): void => {
    const value = Number(raw.replace(',', '.'))
    if (raw.trim() === '' || !Number.isFinite(value)) setText(props.text)
    else {
      props.onCommit(value)
      setText(props.text) // se o valor ajustado for o mesmo de antes (ex.: abaixo do mínimo), o campo volta a mostrá-lo
    }
  }
  return (
    <input
      className="r-input r-number"
      type="number"
      inputMode="decimal"
      value={text}
      min={props.min}
      max={props.max}
      step={props.step}
      placeholder={props.placeholder || undefined}
      disabled={props.disabled}
      readOnly={props.readOnly}
      onChange={(e) => {
        setText(e.target.value)
        // Setinhas e roda do mouse mudam o valor sem o campo "sair": confirma na hora.
        const native = e.nativeEvent as InputEvent
        if (native.inputType === undefined || native.inputType === 'insertReplacementText') commit(e.target.value)
        else {
          const typed = Number(e.target.value.replace(',', '.'))
          if (e.target.value.trim() !== '' && Number.isFinite(typed)) props.onInput?.(typed)
        }
      }}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
    />
  )
}

/** Teclas dentro de um campo: key_down/key_up e, com Enter num campo de uma linha, submit. */
/** Desenha o gráfico num PNG (fundo branco) e entrega ao processo principal, que valida o caminho e grava. */
async function exportChart(id: string, path: string, fail: (message: string) => void): Promise<void> {
  try {
    const svg = document.querySelector(`[data-run-id="${CSS.escape(id)}"] svg.chart-svg`)
    if (!svg) return fail('o gráfico não está visível')
    const box = svg.getBoundingClientRect()
    const w = Math.max(1, Math.round(box.width))
    const h = Math.max(1, Math.round(box.height))
    const color = getComputedStyle(svg).color
    const xml = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, color)
    const img = new Image()
    await new Promise<void>((ok, bad) => {
      img.onload = () => ok()
      img.onerror = () => bad(new Error('não foi possível desenhar o gráfico'))
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
    })
    const canvas = document.createElement('canvas')
    canvas.width = w * 2
    canvas.height = h * 2
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const res = await window.vform.run.saveImage(path, canvas.toDataURL('image/png'))
    if (!res.ok) fail(res.error ?? 'não foi possível salvar a imagem')
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err))
  }
}

function keyEvent(node: FormNode, e: React.KeyboardEvent, name: 'key_down' | 'key_up', fire: (id: string, name: string, args?: Record<string, unknown>) => void): void {
  const target = e.target as HTMLElement
  if (target.closest('[data-run-id]')?.getAttribute('data-run-id') !== node.id) return // a tecla é de um filho: ele avisa por conta própria
  if (hasEvent(node.type, name)) fire(node.id, name, { key: e.key, ctrl: e.ctrlKey, shift: e.shiftKey, alt: e.altKey })
  if (name === 'key_down' && e.key === 'Enter' && !e.nativeEvent.isComposing && hasEvent(node.type, 'submit') && target instanceof HTMLInputElement) fire(node.id, 'submit', { value: target.value })
}

function RunNode({ node, parent, offsetY = 0 }: { node: FormNode; parent: FormNode | null; offsetY?: number }): React.JSX.Element | null {
  const { state, fire, change } = useContext(RunContext)
  const p = state[node.id]
  if (!p) return null
  // Os componentes enxergam o estado atual (não o do arquivo): é ele que muda em execução.
  const self: FormNode = { ...node, props: p }
  const parentState = parent ? state[parent.id] : undefined
  const parentLayout = parent && parentState ? layoutOf({ ...parent, props: parentState }) : null
  // Card/GroupBox recolhido: sobra só o cabeçalho e o conteúdo some.
  const collapsed = p.collapsed === true && insetTop(node) > 0
  const box = {
    x: Number(p.x ?? node.x),
    y: Number(p.y ?? node.y) + offsetY,
    width: Number(p.width ?? node.width),
    height: collapsed ? insetTop(node) : Number(p.height ?? node.height)
  }
  const style = { ...childBoxStyle(box, parentLayout), ...(p.visible === false ? { display: 'none' } : {}) }
  const isAccordion = node.type === 'Accordion'
  const isScroll = node.type === 'ScrollArea'
  const accordion = isAccordion ? accordionBands(p) : null
  const children = isSectioned(node.type)
    ? (node.children ?? []).filter((c) => {
        const section = c.tab ?? 0
        return isAccordion ? (accordion?.bands[section]?.open ?? false) : section === activeTab(self)
      })
    : (node.children ?? [])
  const layerStyle = isAccordion || isScroll ? { ...childrenLayerStyle(self), top: 0 } : childrenLayerStyle(self)

  const body = (
    <>
      <div className={`run-ctl${typeof p.error === 'string' && p.error ? ' has-error' : ''}`} style={appearanceStyle(self)}>
        <Control node={node} p={p} />
      </div>
      {typeof p.error === 'string' && p.error && (
        <div className="r-error" role="alert" data-testid={`error-${node.id}`}>
          {p.error}
        </div>
      )}
      {node.children && !collapsed && (
        <div className="run-children" style={layerStyle}>
          {children.map((child) => (
            <RunNode key={child.uid ?? child.id} node={child} parent={self} offsetY={isAccordion ? (accordion?.bands[child.tab ?? 0]?.contentTop ?? 0) : 0} />
          ))}
        </div>
      )}
    </>
  )

  return (
    <div
      className="run-node"
      data-run-id={node.id}
      onMouseEnter={() => hasEvent(node.type, 'mouse_enter') && fire(node.id, 'mouse_enter')}
      onMouseLeave={() => hasEvent(node.type, 'mouse_leave') && fire(node.id, 'mouse_leave')}
      onKeyDown={(e) => keyEvent(node, e, 'key_down', fire)}
      onKeyUp={(e) => keyEvent(node, e, 'key_up', fire)}
      onFocus={(e) => {
        // Chegou no componente (vindo de fora dele): evento focus.
        if (hasEvent(node.type, 'focus') && !e.currentTarget.contains(e.relatedTarget as Node | null)) fire(node.id, 'focus')
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return // o foco só mudou de lugar dentro do componente
        // Saiu do componente: evento blur e, se ele valida ao sair, pede a verificação ao Python.
        if (hasEvent(node.type, 'blur')) fire(node.id, 'blur')
        if (p.validateOnBlur !== false && 'validateOnBlur' in p) fire(node.id, '_validate')
      }}
      style={style}
      title={typeof p.tooltip === 'string' && p.tooltip ? p.tooltip : undefined}
    >
      {isScroll || isAccordion ? (
        <div
          className={`run-scroll${p.smoothScroll === true ? ' smooth' : ''}`}
          data-scroll-id={node.id}
          style={isScroll ? { overflowX: p.horizontalScroll === false ? 'hidden' : 'auto', overflowY: p.verticalScroll === false ? 'hidden' : 'auto' } : { overflowX: 'hidden', overflowY: 'auto' }}
          onScroll={
            isScroll
              ? (e) => {
                  const el = e.currentTarget
                  scrollSync(node.id, Math.round(el.scrollLeft), Math.round(el.scrollTop), change, fire)
                }
              : undefined
          }
        >
          <div
            className="run-scroll-inner"
            style={isScroll ? { width: num(p.contentWidth, 400), height: num(p.contentHeight, 400) } : { width: '100%', height: Math.max(accordion?.total ?? 0, 1) }}
          >
            {body}
          </div>
        </div>
      ) : (
        body
      )}
    </div>
  )
}

/** Avisa o Python da posição da rolagem (no máximo uma vez a cada 120 ms por área). */
const scrollTimers = new Map<string, number>()
function scrollSync(id: string, x: number, y: number, change: Ctx['change'], fire: Ctx['fire']): void {
  window.clearTimeout(scrollTimers.get(id))
  scrollTimers.set(
    id,
    window.setTimeout(() => {
      change(id, 'scrollX', x)
      change(id, 'scrollY', y)
      fire(id, 'scroll', { x, y })
    }, 120)
  )
}

/** A janela que mostra o formulário funcionando (aberta pelo F5 da IDE). */
export function RunApp(): React.JSX.Element {
  const [init, setInit] = useState<RunInit | null>(null)
  const [missing, setMissing] = useState(false)
  const [state, dispatch] = useReducer(reducer, {})
  /** Quais campos validam ao mudar / ao sair (vem do estado atual; o Python faz a verificação). */
  const validateOn = useRef<Record<string, { change: boolean; blur: boolean }>>({})
  validateOn.current = Object.fromEntries(Object.entries(state).map(([id, p]) => [id, { change: p.validateOnChange === true, blur: p.validateOnBlur !== false && 'validateOnBlur' in p }]))

  useEffect(() => {
    const api = window.vform.run
    let alive = true
    const off = api.onMessage((msg) => {
      if (msg.type === 'command' && msg.name === 'export_image') {
        void exportChart(msg.id, msg.path, (m) => window.vform.run.send({ type: 'event', id: msg.id, name: 'error', args: { message: m } }))
        return
      }
      if (msg.type === 'command' && msg.name === 'edit') {
        runEdit(msg.id, msg.action, msg.text ?? '')
        return
      }
      if (msg.type === 'command' && msg.name === 'media') {
        const el = document.querySelector<HTMLMediaElement>(`[data-media-id="${CSS.escape(msg.id)}"]`)
        if (!el) return
        if (msg.action === 'play') void el.play().catch(() => undefined)
        else if (msg.action === 'pause') el.pause()
        else if (msg.action === 'stop') {
          el.pause()
          el.currentTime = 0
        } else if (msg.action === 'seek') el.currentTime = Number(msg.value ?? 0)
        else if (msg.action === 'volume') el.volume = Math.min(1, Math.max(0, Number(msg.value ?? 1)))
        return
      }
      if (msg.type === 'command' && msg.name === 'scroll') {
        const el = document.querySelector<HTMLElement>(`[data-scroll-id="${CSS.escape(msg.id)}"]`)
        el?.scrollTo({ left: Number(msg.x ?? 0), top: Number(msg.y ?? 0) })
        return
      }
      if (msg.type === 'command' && msg.name === 'pick_file') {
        void pickRef.current(msg.id)
        return
      }
      if (msg.type === 'command') {
        // focus()/blur() do script: acha o controle real do componente e leva (ou tira) o foco.
        const root = document.querySelector(`[data-run-id="${CSS.escape(msg.id)}"]`)
        const el = root?.querySelector<HTMLElement>('input:not([disabled]), textarea:not([disabled]), button:not([disabled]), select:not([disabled]), [tabindex]')
        if (msg.name === 'focus') el?.focus()
        else (document.activeElement instanceof HTMLElement && root?.contains(document.activeElement) ? document.activeElement : el)?.blur()
        return
      }
      if (msg.type !== 'patch') return
      for (const c of msg.changes) if (c.id === ':form' && c.prop === 'title') document.title = String(c.value)
      dispatch({ type: 'set', changes: msg.changes })
    })
    const boot = (): void => {
      void api.init().then((data) => {
        if (!alive) return
        if (!data) return setMissing(true)
        document.title = data.doc.title
        dispatch({ type: 'init', components: data.components })
        setInit(data)
        api.ready() // só agora o Python carrega o script: os patches dele já têm onde ser aplicados
      })
    }
    boot()
    // Pré-visualização ao vivo: a IDE trocou o formulário/script; recomeça com os dados novos.
    const offReload = api.onReload(boot)
    return () => {
      alive = false
      off()
      offReload()
    }
  }, [])

  const stateRef = useRef(state)
  stateRef.current = state

  const pickFile = useCallback(async (id: string): Promise<void> => {
    const p = stateRef.current[id]
    if (!p) return
    const res = await window.vform.run.pickFile({
      title: typeof p.dialogTitle === 'string' ? p.dialogTitle : '',
      filters: typeof p.filters === 'string' ? p.filters : '',
      multiple: p.multiple === true,
      directories: p.allowDirectories === true
    })
    if (res.canceled || res.paths.length === 0) {
      window.vform.run.send({ type: 'event', id, name: 'cancel' })
      return
    }
    dispatch({ type: 'set', changes: [{ id, prop: 'paths', value: res.paths }] })
    window.vform.run.send({ type: 'sync', id, prop: 'paths', value: res.paths })
    const text = res.paths.join('; ')
    dispatch({ type: 'set', changes: [{ id, prop: 'value', value: text }] })
    window.vform.run.send({ type: 'sync', id, prop: 'value', value: text })
    window.vform.run.send({ type: 'event', id, name: 'select', args: { path: res.paths[0], paths: res.paths } })
  }, [])
  const pickRef = useRef(pickFile)
  pickRef.current = pickFile

  const fire = useCallback((id: string, name: string, args?: Record<string, unknown>) => {
    window.vform.run.send({ type: 'event', id, name, args })
  }, [])

  const change = useCallback<Ctx['change']>((id, prop, value, event) => {
    dispatch({ type: 'set', changes: [{ id, prop, value }] })
    window.vform.run.send({ type: 'sync', id, prop, value }) // antes do evento: o handler já vê o valor novo
    if (event) window.vform.run.send({ type: 'event', id, name: event.name, args: event.args })
    if (event && validateOn.current[id]?.change) window.vform.run.send({ type: 'event', id, name: '_validate' })
  }, [])

  if (missing) return <p className="run-error">Esta janela não tem uma execução associada.</p>
  if (!init) return <div className="run-viewport" />

  return (
    <RunContext.Provider value={{ state, change, fire, pickFile }}>
      <div className="run-viewport">
        <div className="run-root" style={{ width: init.doc.width, height: init.doc.height }}>
          {init.doc.children.map((node) => (
            <RunNode key={node.id} node={node} parent={null} />
          ))}
        </div>
      </div>
    </RunContext.Provider>
  )
}
