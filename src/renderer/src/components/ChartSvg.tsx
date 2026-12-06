import type { Point } from './structures'
import { arcPath, colorOf, formatValue, niceScale, pieSlices, shorten } from './chart'

export interface ChartProps {
  kind: string
  title: string
  points: Point[]
  width: number
  height: number
  showLegend: boolean
  showGrid: boolean
  showValues: boolean
  xAxis: string
  yAxis: string
  onPoint?(index: number): void
  onLegend?(index: number): void
}

/** Gráfico em SVG (barras, linha, área, pizza e rosca), igual no editor e na execução. */
export function ChartSvg(props: ChartProps): React.JSX.Element {
  const { kind, title, points, showLegend, showGrid, showValues, xAxis, yAxis, onPoint, onLegend } = props
  const W = Math.max(80, props.width)
  const H = Math.max(60, props.height)
  const circular = kind === 'pie' || kind === 'donut'
  const titleH = title ? 24 : 6
  const legendW = showLegend && (circular || kind === 'bar') ? Math.min(130, Math.max(70, W * 0.28)) : 0
  const label = `${title || 'Gráfico'}: ${points.map((p) => `${p.label} ${p.value}`).join(', ') || 'sem dados'}`
  const click = (i: number): ((e: React.MouseEvent) => void) | undefined => (onPoint ? (e) => (e.stopPropagation(), onPoint(i)) : undefined)

  const legend =
    legendW > 0 ? (
      <g className="chart-legend">
        {points.slice(0, Math.floor((H - titleH - 6) / 16)).map((p, i) => (
          <g key={i} transform={`translate(${W - legendW + 4},${titleH + 8 + i * 16})`} onClick={onLegend ? (e) => (e.stopPropagation(), onLegend(i)) : undefined} style={{ cursor: onLegend ? 'pointer' : 'default' }}>
            <rect width="10" height="10" y="-9" fill={colorOf(i)} />
            <text x="14" fontSize="11" fill="currentColor">
              {shorten(p.label, Math.floor(legendW / 7))}
            </text>
          </g>
        ))}
      </g>
    ) : null

  const frame = (children: React.ReactNode): React.JSX.Element => (
    <svg className="chart-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} style={{ color: 'inherit' }}>
      {title && (
        <text x={W / 2} y={16} textAnchor="middle" fontSize="13" fontWeight="bold" fill="currentColor">
          {title}
        </text>
      )}
      {children}
      {legend}
    </svg>
  )

  if (points.length === 0)
    return frame(
      <text x={(W - legendW) / 2} y={H / 2} textAnchor="middle" fontSize="12" fill="currentColor" opacity="0.6">
        Sem dados
      </text>
    )

  if (circular) {
    const area = { w: W - legendW, h: H - titleH - 6 }
    const r = Math.max(10, Math.min(area.w, area.h) / 2 - 6)
    const cx = area.w / 2
    const cy = titleH + area.h / 2
    const slices = pieSlices(points.map((p) => p.value))
    return frame(
      <g>
        {slices.map((s) => (
          <path key={s.index} d={arcPath(cx, cy, r, kind === 'donut' ? r * 0.55 : 0, s.start, s.end)} fill={colorOf(s.index)} stroke="#fff" strokeWidth="1" onClick={click(s.index)} style={{ cursor: onPoint ? 'pointer' : 'default' }} data-point={s.index}>
            <title>{`${points[s.index].label}: ${formatValue(points[s.index].value)} (${Math.round(s.fraction * 100)}%)`}</title>
          </path>
        ))}
        {showValues &&
          slices
            .filter((s) => s.fraction >= 0.05)
            .map((s) => {
              const a = (s.start + s.end) / 2
              const rr = kind === 'donut' ? r * 0.78 : r * 0.62
              return (
                <text key={s.index} x={cx + rr * Math.sin(a)} y={cy - rr * Math.cos(a) + 4} textAnchor="middle" fontSize="11" fill="#fff" pointerEvents="none">
                  {Math.round(s.fraction * 100)}%
                </text>
              )
            })}
      </g>
    )
  }

  // Barras, linha e área: eixos com escala redonda (sempre incluindo o zero nas barras e na área).
  const values = points.map((p) => p.value)
  const needZero = kind !== 'line'
  const scale = niceScale(needZero ? Math.min(0, ...values) : Math.min(...values), needZero ? Math.max(0, ...values) : Math.max(...values), 5)
  const left = 44 + (yAxis ? 14 : 0)
  const bottom = 24 + (xAxis ? 14 : 0)
  const plot = { x: left, y: titleH + 4, w: Math.max(20, W - left - legendW - 8), h: Math.max(20, H - titleH - bottom - 8) }
  const y = (v: number): number => plot.y + plot.h - ((v - scale.min) / (scale.max - scale.min)) * plot.h
  const band = plot.w / points.length
  const cx = (i: number): number => plot.x + band * (i + 0.5)
  const every = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plot.w / 46)))) // pula rótulos para não se sobrepor

  return frame(
    <g>
      {scale.ticks.map((t) => (
        <g key={t}>
          {showGrid && <line x1={plot.x} x2={plot.x + plot.w} y1={y(t)} y2={y(t)} stroke="currentColor" opacity="0.15" />}
          <text x={plot.x - 5} y={y(t) + 4} textAnchor="end" fontSize="10" fill="currentColor">
            {formatValue(t)}
          </text>
        </g>
      ))}
      <line x1={plot.x} x2={plot.x} y1={plot.y} y2={plot.y + plot.h} stroke="currentColor" opacity="0.5" />
      <line x1={plot.x} x2={plot.x + plot.w} y1={y(Math.max(scale.min, Math.min(0, scale.max)))} y2={y(Math.max(scale.min, Math.min(0, scale.max)))} stroke="currentColor" opacity="0.5" />
      {kind === 'bar' &&
        points.map((p, i) => {
          const base = y(0)
          const top = y(p.value)
          const w = Math.max(3, band * 0.62)
          return (
            <g key={i}>
              <rect x={cx(i) - w / 2} y={Math.min(base, top)} width={w} height={Math.max(1, Math.abs(base - top))} fill={colorOf(i)} onClick={click(i)} style={{ cursor: onPoint ? 'pointer' : 'default' }} data-point={i}>
                <title>{`${p.label}: ${formatValue(p.value)}`}</title>
              </rect>
              {showValues && (
                <text x={cx(i)} y={(p.value >= 0 ? top : top + 12) - (p.value >= 0 ? 3 : 0)} textAnchor="middle" fontSize="10" fill="currentColor">
                  {formatValue(p.value)}
                </text>
              )}
            </g>
          )
        })}
      {(kind === 'line' || kind === 'area') && (
        <g>
          {kind === 'area' && <path d={`M${cx(0)},${y(0)} ${points.map((p, i) => `L${cx(i)},${y(p.value)}`).join(' ')} L${cx(points.length - 1)},${y(0)} Z`} fill={colorOf(0)} opacity="0.28" />}
          <polyline points={points.map((p, i) => `${cx(i)},${y(p.value)}`).join(' ')} fill="none" stroke={colorOf(0)} strokeWidth="2" />
          {points.map((p, i) => (
            <g key={i}>
              <circle cx={cx(i)} cy={y(p.value)} r="4" fill={colorOf(0)} stroke="#fff" strokeWidth="1" onClick={click(i)} style={{ cursor: onPoint ? 'pointer' : 'default' }} data-point={i}>
                <title>{`${p.label}: ${formatValue(p.value)}`}</title>
              </circle>
              {showValues && (
                <text x={cx(i)} y={y(p.value) - 8} textAnchor="middle" fontSize="10" fill="currentColor">
                  {formatValue(p.value)}
                </text>
              )}
            </g>
          ))}
        </g>
      )}
      {points.map(
        (p, i) =>
          i % every === 0 && (
            <text key={i} x={cx(i)} y={plot.y + plot.h + 14} textAnchor="middle" fontSize="10" fill="currentColor">
              {shorten(p.label, Math.max(3, Math.floor((band * every) / 6)))}
            </text>
          )
      )}
      {xAxis && (
        <text x={plot.x + plot.w / 2} y={H - 4} textAnchor="middle" fontSize="11" fill="currentColor">
          {xAxis}
        </text>
      )}
      {yAxis && (
        <text transform={`translate(11,${plot.y + plot.h / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fill="currentColor">
          {yAxis}
        </text>
      )}
    </g>
  )
}
