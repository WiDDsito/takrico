export type SalesPeriod = 'day' | 'week' | 'month' | 'year'

interface SalesOrder {
  order_id: string
  short_code?: string | null
  customer: string
  mode: 'pickup' | 'delivery'
  total_cents: number
  created_at: string
  summary: string
}

export interface SalesReport {
  period: SalesPeriod
  total_cents: number
  orders_count: number
  avg_ticket_cents: number
  pickup_cents: number
  delivery_cents: number
  buckets: { label: string; orders_count: number; total_cents: number }[]
  orders: SalesOrder[]
}

const timeZone = 'America/Lima'
const dateTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23', timeZone })
const filenameDate = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone })

export const formatSalesDate = (date: string) => dateTime.format(new Date(date))
export const modeLabel = (mode: SalesOrder['mode']) => mode === 'pickup' ? 'Recojo' : 'Delivery'
export const orderCode = (order: SalesOrder) => order.short_code ?? order.order_id.slice(0, 8)

function csvCell(value: string) {
  return '"' + value.replaceAll('"', '""') + '"'
}

function safeSpreadsheetText(value: string) {
  // Cell quoting alone does not stop spreadsheet apps from evaluating formulas.
  return /^[\t\r\n]|^\s*[=+\-@]/.test(value) ? "'" + value : value
}

export function downloadCsv(report: SalesReport) {
  const rows = [
    ['Fecha y hora', 'Codigo', 'Cliente', 'Modalidad', 'Detalle', 'Total (S/)'],
    ...report.orders.map(order => [
      formatSalesDate(order.created_at), orderCode(order), safeSpreadsheetText(order.customer), modeLabel(order.mode),
      safeSpreadsheetText(order.summary), (order.total_cents / 100).toFixed(2),
    ]),
    ['TOTAL', '', report.orders_count + ' pedidos', '', '', (report.total_cents / 100).toFixed(2)],
  ]
  const csv = '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'ventas-takrico-' + report.period + '-' + filenameDate.format(new Date()) + '.csv'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
