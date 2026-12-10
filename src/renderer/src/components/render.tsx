import type { CSSProperties, ReactNode } from 'react'
import type { FormNode } from '@shared/project'
import { activeTab } from '../core/props'
import { sectionTitles } from './accordion'
import { ChartSvg } from './ChartSvg'
import { sanitizeHtml } from './richtext'
import { formatDate, pickFormat } from './datepick'
import { FileListView, GalleryView, ImageBox, ImageViewerView } from './MediaViews'
import { initialExpandedPaths, parsePoints, parseProps, parseTree, visibleIndexes } from './structures'
import { ALERT_ICON, formatNumber, percentOf, toggleText } from './numeric'

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String) : []
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

/** Fonte e cores do componente, repassadas ao CSS por variáveis (só as que foram alteradas). */
export function appearanceStyle(node: FormNode): CSSProperties {
  const p = node.props
  const vars: Record<string, string> = {}
  if (typeof p.fontSize === 'number') vars['--c-size'] = `${p.fontSize}px`
  if (p.bold === true) vars['--c-weight'] = '700'
  if (p.italic === true) vars['--c-style'] = 'italic'
  if (typeof p.color === 'string' && p.color) vars['--c-color'] = p.color
  if (typeof p.background === 'string' && p.background) vars['--c-bg'] = p.background
  return vars as CSSProperties
}

const JUSTIFY: Record<string, string> = { left: 'flex-start', center: 'center', right: 'flex-end' }

/** Aparência estática do componente no canvas (a interação real vem do runtime, no M3). */
export function renderContent(node: FormNode): ReactNode {
  const p = node.props
  switch (node.type) {
    case 'Label':
      return (
        <div className="cmp cmp-label" style={{ justifyContent: JUSTIFY[str(p.align)] ?? 'flex-start' }}>
          {str(p.text)}
        </div>
      )
    case 'TextField':
      return (
        <div className="cmp cmp-input">
          {str(p.value) || <span className="cmp-placeholder">{str(p.placeholder)}</span>}
        </div>
      )
    case 'TextArea':
      return <div className="cmp cmp-input cmp-textarea">{str(p.value)}</div>
    case 'Button':
      return <div className="cmp cmp-button">{str(p.text)}</div>
    case 'CheckBox':
      return (
        <div className="cmp cmp-check">
          <span className={`cmp-box${p.checked ? ' on' : ''}`}>{p.checked ? '✓' : ''}</span>
          {str(p.text)}
        </div>
      )
    case 'RadioGroup':
      return (
        <div className="cmp cmp-radios">
          {strings(p.items).map((item, i) => (
            <div key={i} className="cmp-check">
              <span className={`cmp-radio${p.selectedIndex === i ? ' on' : ''}`} />
              {item}
            </div>
          ))}
        </div>
      )
    case 'ComboBox': {
      const i = typeof p.selectedIndex === 'number' ? p.selectedIndex : -1
      return (
        <div className="cmp cmp-input cmp-combo">
          <span>{strings(p.items)[i] ?? ''}</span>
          <span className="cmp-caret">▾</span>
        </div>
      )
    }
    case 'ListBox':
      return (
        <div className="cmp cmp-input cmp-list">
          {strings(p.items).map((item, i) => (
            <div key={i} className={`cmp-list-item${p.selectedIndex === i ? ' on' : ''}`}>
              {item}
            </div>
          ))}
        </div>
      )
    case 'Image':
      return (
        <div className="cmp cmp-image">
          <ImageBox source={str(p.source)} stretch={str(p.stretch) || 'fit'} />
        </div>
      )
    case 'Panel':
      return <div className="cmp cmp-panel" />
    case 'Tabs': {
      const selected = activeTab(node)
      return (
        <div className="cmp cmp-tabs">
          <div className="cmp-tabbar">
            {strings(p.tabs).map((tab, i) => (
              <span key={i} className={`cmp-tab${selected === i ? ' on' : ''}`} data-tab-index={i}>
                {tab}
              </span>
            ))}
          </div>
          <div className="cmp-tabbody" />
        </div>
      )
    }
    case 'Table':
      return (
        <div className="cmp cmp-table">
          <div className="cmp-thead">
            {strings(p.columns).map((c, i) => (
              <span key={i}>{c}</span>
            ))}
          </div>
        </div>
      )
    case 'NumericField':
      return (
        <div className="cmp cmp-input cmp-combo">
          <span>
            {str(p.prefix) && <span className="cmp-affix">{str(p.prefix)} </span>}
            {formatNumber(p.value, p.decimals)}
            {str(p.suffix) && <span className="cmp-affix"> {str(p.suffix)}</span>}
          </span>
          {p.showSpinner !== false && <span className="cmp-caret">▴▾</span>}
        </div>
      )
    case 'PasswordField':
      return (
        <div className="cmp cmp-input cmp-combo">
          <span>{str(p.value) ? '•'.repeat(Math.min(str(p.value).length, 24)) : <span className="cmp-placeholder">{str(p.placeholder)}</span>}</span>
          {p.showToggle === true && <span className="cmp-caret">👁</span>}
        </div>
      )
    case 'DatePicker':
      return (
        <div className="cmp cmp-input cmp-combo">
          <span>{formatDate(str(p.value), pickFormat(p.format)) || <span className="cmp-placeholder">{pickFormat(p.format).replace('yyyy', 'aaaa').toLowerCase()}</span>}</span>
          <span className="cmp-caret">
            {p.showTodayButton === true && 'Hoje '}
            {p.allowClear === true && '× '}▦
          </span>
        </div>
      )
    case 'Slider': {
      const vertical = p.orientation === 'vertical'
      return (
        <div className={`cmp cmp-slider${vertical ? ' vertical' : ''}`}>
          <div className="cmp-track">
            <div className="cmp-thumb" style={vertical ? { bottom: `${percentOf(p)}%` } : { left: `${percentOf(p)}%` }} />
          </div>
          {p.showValue === true && <span className="cmp-slider-value">{String(p.value ?? '')}</span>}
        </div>
      )
    }
    case 'ToggleSwitch':
      return (
        <div className={`cmp cmp-check cmp-toggle${p.labelPosition === 'left' ? ' label-left' : ''}`}>
          <span className={`cmp-switch${p.checked ? ' on' : ''}`} />
          <span className="cmp-toggle-text">
            {toggleText(p)}
            {str(p.description) && <small>{str(p.description)}</small>}
          </span>
        </div>
      )
    case 'ProgressBar': {
      const vertical = p.orientation === 'vertical'
      const size = p.indeterminate === true ? '35%' : `${percentOf(p)}%`
      return (
        <div className={`cmp cmp-progress${vertical ? ' vertical' : ''}`}>
          <div className="cmp-progress-fill" style={vertical ? { height: size } : { width: size }} />
          {p.showLabel === true && p.indeterminate !== true && <span className="cmp-progress-label">{percentOf(p)}%</span>}
        </div>
      )
    }
    case 'Alert':
      return (
        <div className={`cmp cmp-alert v-${str(p.variant) || 'info'}`}>
          {p.showIcon !== false && <span className="cmp-alert-icon">{ALERT_ICON[str(p.variant)] ?? ALERT_ICON.info}</span>}
          <span className="cmp-alert-body">
            {str(p.title) && <b>{str(p.title)}</b>}
            <span>{str(p.text)}</span>
          </span>
          {p.dismissible === true && <span className="cmp-alert-close">×</span>}
        </div>
      )
    case 'Link':
      return <div className={`cmp cmp-link${p.underline === false ? ' no-underline' : ''}`}>{str(p.text)}</div>
    case 'Card':
      return (
        <div className={`cmp cmp-card${p.border === false ? ' no-border' : ''}${p.shadow === false ? ' no-shadow' : ''}`}>
          <div className="cmp-card-head">
            <span className="cmp-card-titles">
              <b>{str(p.title)}</b>
              {str(p.subtitle) && <small>{str(p.subtitle)}</small>}
            </span>
            {p.collapsible === true && <span className="cmp-chevron">{p.collapsed === true ? '▸' : '▾'}</span>}
          </div>
        </div>
      )
    case 'GroupBox':
      return (
        <div className={`cmp cmp-group${p.border === false ? ' no-border' : ''}`}>
          <span className="cmp-group-title">
            {p.collapsible === true && (p.collapsed === true ? '▸ ' : '▾ ')}
            {str(p.title)}
          </span>
        </div>
      )
    case 'TimePicker':
      return (
        <div className="cmp cmp-input cmp-combo">
          <span>{str(p.value) || <span className="cmp-placeholder">hh:mm</span>}</span>
          <span className="cmp-caret">{p.allowClear === true && '× '}🕐</span>
        </div>
      )
    case 'DateTimePicker':
      return (
        <div className="cmp cmp-input cmp-combo">
          <span>{str(p.value).replace('T', ' ') || <span className="cmp-placeholder">dd/mm/aaaa hh:mm</span>}</span>
          <span className="cmp-caret">{p.allowClear === true && '× '}▦</span>
        </div>
      )
    case 'MaskedField':
      return (
        <div className="cmp cmp-input">
          {str(p.value) || <span className="cmp-placeholder">{str(p.placeholder) || str(p.mask).replace(/[#A*]/g, str(p.maskCharacter || '_').slice(0, 1))}</span>}
        </div>
      )
    case 'MultiSelect':
      return (
        <div className="cmp cmp-input cmp-list">
          {p.searchable === true && <div className="cmp-search">🔍 buscar...</div>}
          {strings(p.items).length === 0 && <div className="cmp-placeholder">{str(p.emptyMessage)}</div>}
          {strings(p.items).map((item, i) => (
            <div key={i} className="cmp-list-item cmp-multi">
              <span className={`cmp-box${strings(p.selectedItems).includes(item) ? ' on' : ''}`}>{strings(p.selectedItems).includes(item) ? '✓' : ''}</span>
              {item}
            </div>
          ))}
        </div>
      )
    case 'ColorPicker':
      return (
        <div className="cmp cmp-input cmp-color">
          <span className="cmp-swatch" style={{ background: str(p.value) || '#000' }} />
          <span>{str(p.value)}</span>
        </div>
      )
    case 'FilePicker':
      return (
        <div className="cmp cmp-filepicker">
          <div className="cmp cmp-input">{str(p.value) || <span className="cmp-placeholder">Nenhum arquivo</span>}</div>
          <div className="cmp cmp-button">{str(p.buttonText) || 'Procurar...'}</div>
        </div>
      )
    case 'Grid':
      return <div className="cmp cmp-panel cmp-grid" />
    case 'NavigationPanel': {
      const collapsed = p.collapsed === true
      const sel = typeof p.selectedIndex === 'number' ? p.selectedIndex : -1
      return (
        <div className="cmp cmp-nav">
          <div className="cmp-nav-head">
            {!collapsed && <b>{str(p.title)}</b>}
            {p.collapsible === true && <span className="cmp-chevron">{collapsed ? '»' : '«'}</span>}
          </div>
          {strings(p.items).map((item, i) => (
            <div key={i} className={`cmp-nav-item${sel === i ? ' on' : ''}`}>
              {collapsed ? item.slice(0, 1) : item}
            </div>
          ))}
        </div>
      )
    }
    case 'ScrollArea':
      return (
        <div className="cmp cmp-scrollarea">
          <span className="cmp-scroll-hint">
            rola · conteúdo {String(p.contentWidth ?? 400)}×{String(p.contentHeight ?? 400)}
          </span>
        </div>
      )
    case 'Accordion': {
      const selected = activeTab(node)
      const titles = sectionTitles(p)
      return (
        <div className="cmp cmp-accordion">
          {titles.flatMap((title, i) => {
            const header = (
              <div key={`h${i}`} className={`cmp-acc-head${selected === i ? ' on' : ''}`} data-tab-index={i}>
                <span>{selected === i ? '▾' : '▸'}</span> {title}
              </div>
            )
            // O conteúdo da seção em edição vem logo abaixo do cabeçalho dela (é onde os componentes são soltos).
            return i === selected ? [header, <div key="body" className="cmp-acc-body" style={{ height: Number(p.sectionHeight ?? 100) }} />] : [header]
          })}
        </div>
      )
    }
    case 'DataGrid': {
      const cols = strings(p.columns)
      return (
        <div className="cmp cmp-datagrid">
          {p.showHeader !== false && (
            <div className="cmp-thead">
              {cols.map((c, i) => (
                <span key={i}>{c}</span>
              ))}
            </div>
          )}
          {p.filterable === true && <div className="cmp-grid-filter">🔍 filtros</div>}
          <div className="cmp-grid-empty">{str(p.emptyMessage) || 'Sem dados'}</div>
          {p.pagination === true && <div className="cmp-grid-pager">« ‹ Página 1 de 1 › »</div>}
        </div>
      )
    }
    case 'ListView':
      return (
        <div className="cmp cmp-input cmp-listview">
          {strings(p.items).length === 0 && <div className="cmp-placeholder">{str(p.emptyMessage)}</div>}
          {strings(p.items).map((item, i) => {
            const split = item.indexOf('|')
            const title = split < 0 ? item : item.slice(0, split)
            const detail = split < 0 ? '' : item.slice(split + 1)
            return (
              <div key={i} className={`cmp-lv-item${p.selectedIndex === i ? ' on' : ''}`} style={{ minHeight: Number(p.itemHeight ?? 40) }}>
                <b>{title.trim()}</b>
                {detail.trim() && <small>{detail.trim()}</small>}
              </div>
            )
          })}
        </div>
      )
    case 'LogViewer':
      return (
        <div className="cmp cmp-log">
          <div className="cmp-log-line">{p.showTimestamp !== false && '10:00:01 '}INFO&nbsp; Mensagem de exemplo</div>
          <div className="cmp-log-line warning">{p.showTimestamp !== false && '10:00:05 '}AVISO Atenção</div>
          <div className="cmp-log-line error">{p.showTimestamp !== false && '10:00:09 '}ERRO&nbsp; Algo falhou</div>
        </div>
      )
    case 'TreeView': {
      const flat = parseTree(Array.isArray(p.nodes) ? p.nodes : [])
      const open = new Set(initialExpandedPaths(p))
      return (
        <div className="cmp cmp-input cmp-tree">
          {visibleIndexes(flat, open).map((i) => (
            <div key={flat[i].path} className="cmp-tree-row" style={{ paddingLeft: 4 + flat[i].depth * Number(p.indentSize ?? 18) }}>
              <span className="cmp-tree-chevron">{flat[i].hasChildren ? (open.has(flat[i].path) ? '▾' : '▸') : ''}</span>
              {p.showIcons !== false && <span>{flat[i].hasChildren ? '📁' : '📄'}</span>} {flat[i].text}
            </div>
          ))}
        </div>
      )
    }
    case 'Chart':
      return (
        <div className="cmp cmp-chart">
          <ChartSvg
            kind={str(p.kind) || 'bar'}
            title={str(p.title)}
            points={parsePoints(Array.isArray(p.data) ? p.data : [])}
            width={node.width}
            height={node.height}
            showLegend={p.showLegend !== false}
            showGrid={p.showGrid !== false}
            showValues={p.showValues === true}
            xAxis={str(p.xAxis)}
            yAxis={str(p.yAxis)}
          />
        </div>
      )
    case 'PropertyGrid':
      return (
        <div className="cmp cmp-input cmp-propgrid">
          {parseProps(strings(p.items)).map(({ name, value }) => (
            <div key={name} className="cmp-prop-row">
              <span className="cmp-prop-name">{name}</span>
              <span className="cmp-prop-value">{String(value)}</span>
            </div>
          ))}
        </div>
      )
    case 'ImageViewer':
      return (
        <div className="cmp cmp-iv">
          <ImageViewerView source={str(p.source)} fit={str(p.fit) || 'fit'} zoom={Number(p.zoom ?? 100)} rotation={Number(p.rotation ?? 0)} altText={str(p.altText)} />
        </div>
      )
    case 'ImageGallery':
      return (
        <div className="cmp cmp-gallery">
          <GalleryView images={strings(p.images)} selectedIndex={Number(p.selectedIndex ?? -1)} layout={str(p.layout) || 'grid'} size={Number(p.thumbnailSize ?? 96)} empty={str(p.emptyMessage) || 'Sem imagens'} />
        </div>
      )
    case 'AudioPlayer':
      return (
        <div className="cmp cmp-player">
          <span className="cmp-play">▶</span>
          <span className="cmp-timeline" />
          <span>0:00</span>
          <span>🔊</span>
        </div>
      )
    case 'VideoPlayer':
      return (
        <div className="cmp cmp-video">
          <span className="cmp-video-play">▶</span>
          {str(p.source) && <small>{str(p.source)}</small>}
        </div>
      )
    case 'FileList':
      return (
        <div className="cmp cmp-input cmp-filelist">
          <FileListView files={strings(p.files)} infos={[]} selected={[]} showSize={false} showType={p.showType !== false} allowRemove={p.allowRemove !== false} empty={str(p.emptyMessage) || 'Nenhum arquivo'} />
        </div>
      )
    case 'FileDropZone':
      return (
        <div className="cmp cmp-dropzone">
          <span className="r-drop-icon">⇩</span>
          <span>{str(p.message) || 'Solte os arquivos aqui'}</span>
        </div>
      )
    case 'WebView':
      return (
        <div className="cmp cmp-webview">
          <span className="cmp-pdf-icon">🌐</span>
          <small>{str(p.url) || 'Sem endereço'}</small>
        </div>
      )
    case 'PdfViewer':
      return (
        <div className="cmp cmp-pdf">
          <span className="cmp-pdf-icon">📄</span>
          <small>{str(p.source) || 'Sem PDF'}</small>
          {p.showToolbar !== false && <div className="cmp-pdf-bar">‹ 1 / ? › − + ↔</div>}
        </div>
      )
    case 'RichTextEditor':
      return (
        <div className="cmp cmp-rte">
          {p.toolbar !== false && p.readOnly !== true && <div className="cmp-rte-bar">N I S • 1. H1 H2 ¶ 🔗</div>}
          {str(p.value) ? <div className="cmp-rte-body" dangerouslySetInnerHTML={{ __html: sanitizeHtml(str(p.value), p.allowLinks !== false) }} /> : <div className="cmp-rte-body cmp-placeholder">{str(p.placeholder)}</div>}
        </div>
      )
    case 'CodeEditor':
      return (
        <div className="cmp cmp-codeeditor">
          <pre>
            {(str(p.value) || `# ${str(p.language) || 'python'}`)
              .split('\n')
              .slice(0, 40)
              .map((line, i) => (
                <div key={i}>
                  {p.lineNumbers !== false && <span className="cmp-ln">{i + 1}</span>}
                  {line}
                </div>
              ))}
          </pre>
        </div>
      )
    default:
      return <div className="cmp cmp-unknown">? {node.type}</div>
  }
}
