import { useEffect, useState } from 'react'
import { api } from '../../api/client'
import { money } from '../../shared/format'
import { downloadCsv, formatSalesDate, modeLabel, orderCode, type SalesPeriod, type SalesReport } from './sales'

const periods = {
  day: { button: 'Día', range: 'Hoy', bucket: 'por hora' },
  week: { button: 'Semana', range: 'Últimos 7 días', bucket: 'por día' },
  month: { button: 'Mes', range: 'Mes en curso', bucket: 'por día' },
  year: { button: 'Año', range: 'Año en curso', bucket: 'por mes' },
} satisfies Record<SalesPeriod, { button: string; range: string; bucket: string }>

function SalesSummary({ report }: { report: SalesReport }) {
  const max = Math.max(1, ...report.buckets.map(bucket => bucket.total_cents))
  return <>
    <dl className="sales-kpis">
      <div><dt>Ganancia total</dt><dd>{money(report.total_cents)}</dd><small>Importe antes de gastos</small></div>
      <div><dt>Pedidos entregados</dt><dd>{report.orders_count}</dd></div>
      <div><dt>Ticket promedio</dt><dd>{money(report.avg_ticket_cents)}</dd></div>
      <div><dt>Recojo</dt><dd>{money(report.pickup_cents)}</dd></div>
      <div><dt>Delivery</dt><dd>{money(report.delivery_cents)}</dd></div>
    </dl>
    {!report.orders.length ? <p role="status">No hay pedidos entregados en este periodo.</p> : <>
      <h3 id="sales-chart-title">Ventas {periods[report.period].bucket}</h3>
      <div className="sales-scroll" role="region" aria-labelledby="sales-chart-title" tabIndex={0}>
        <ul className="sales-bars">
          {report.buckets.map(bucket => <li key={bucket.label}>
            <strong>{money(bucket.total_cents)}</strong>
            <div className="sales-bar-track" aria-hidden="true">
              <div className="sales-bar" style={{ height: (bucket.total_cents / max * 100) + '%' }} />
            </div>
            <span>{bucket.label}</span>
          </li>)}
        </ul>
      </div>
      <h3 id="sales-detail-title">Pedidos del periodo</h3>
      <div className="sales-scroll" role="region" aria-labelledby="sales-detail-title" tabIndex={0}>
        <table className="sales-table" aria-labelledby="sales-detail-title">
          <thead><tr>
            <th scope="col">Fecha y hora</th><th scope="col">Código</th><th scope="col">Cliente</th>
            <th scope="col">Modalidad</th><th scope="col">Detalle</th><th scope="col">Total</th>
          </tr></thead>
          <tbody>{report.orders.map(order => <tr key={order.order_id}>
            <td><time dateTime={order.created_at}>{formatSalesDate(order.created_at)}</time></td>
            <td>{orderCode(order)}</td>
            <td>{order.customer}</td>
            <td>{modeLabel(order.mode)}</td>
            <td className="sales-detail">{order.summary}</td>
            <td>{money(order.total_cents)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>}
  </>
}

export function SalesDashboard() {
  const [period, setPeriod] = useState<SalesPeriod>('day')
  const [report, setReport] = useState<SalesReport>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const today = new Intl.DateTimeFormat('es-PE', { dateStyle: 'long', timeZone: 'America/Lima' }).format(new Date())

  useEffect(() => {
    const controller = new AbortController()
    api<SalesReport>('/admin/orders/sales?period=' + period, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setReport(data) })
      .catch(failure => {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : 'No se pudieron cargar las ventas.')
        }
      })
    return () => controller.abort()
  }, [period, attempt])

  function selectPeriod(next: SalesPeriod) {
    if (next === period) return
    setReport(undefined)
    setError('')
    setPeriod(next)
  }

  return <section className="sales-report" aria-labelledby="sales-title">
    <h2 id="sales-title">Ventas</h2>
    <p className="sales-range">{periods[period].range} · {today} · Lima</p>
    <div className="sales-toolbar no-print">
      <div className="button-row" role="group" aria-label="Periodo de ventas">
        {(Object.keys(periods) as SalesPeriod[]).map(option => <button key={option} type="button"
          aria-pressed={period === option} onClick={() => selectPeriod(option)}>{periods[option].button}</button>)}
      </div>
      <div className="button-row" role="group" aria-label="Exportar ventas">
        <button type="button" disabled={!report} onClick={() => report && downloadCsv(report)}>Descargar CSV</button>
        <button type="button" disabled={!report} onClick={() => window.print()}>Guardar PDF / Imprimir</button>
      </div>
    </div>
    {error && <div className="no-print">
      <p className="error" role="alert">{error}</p>
      <button type="button" onClick={() => { setError(''); setAttempt(value => value + 1) }}>Reintentar</button>
    </div>}
    {!report && !error && <p role="status" className="no-print">Cargando ventas…</p>}
    {report && <SalesSummary report={report} />}
  </section>
}
