import type { OrderRepository, SalesBucket, SalesOrderItem, SalesPeriod, SalesReport } from './order-repository.ts'

export function getSales(repository: OrderRepository, period: SalesPeriod) {
  return repository.getSales(period)
}

export function summarizeSales(period: SalesPeriod, rows: (SalesOrderItem & { bucket: string })[]): SalesReport {
  const buckets = new Map<string, SalesBucket>()
  let pickupCents = 0
  let deliveryCents = 0
  const orders = rows.map(({ bucket: label, ...order }) => {
    const bucket = buckets.get(label) ?? { label, orders_count: 0, total_cents: 0 }
    bucket.orders_count++
    bucket.total_cents += order.total_cents
    buckets.set(label, bucket)
    if (order.mode === 'pickup') pickupCents += order.total_cents
    else deliveryCents += order.total_cents
    return order
  })
  const totalCents = pickupCents + deliveryCents
  return {
    period,
    total_cents: totalCents,
    orders_count: orders.length,
    avg_ticket_cents: orders.length ? Math.round(totalCents / orders.length) : 0,
    pickup_cents: pickupCents,
    delivery_cents: deliveryCents,
    buckets: [...buckets.values()].sort((a, b) => a.label.localeCompare(b.label)),
    orders,
  }
}
