import { PackageCheck, ShieldCheck } from 'lucide-react';
import { formatCents, getPlanDisplayName } from '../lib/plans';
import type { Order, OrderStatus } from '../types/database';

interface OrderTrackerProps {
  orders: Order[];
}

function getStatusBadge(status: OrderStatus): { label: string; className: string } {
  switch (status) {
    case 'active':
      return { label: 'Active', className: 'chip-emerald' };
    case 'provisioning':
      return { label: 'Provisioning', className: 'chip-sky' };
    case 'paid_verified':
      return { label: 'Payment Verified', className: 'chip-amber' };
    case 'failed':
      return { label: 'Failed', className: 'chip-rose' };
    default:
      return { label: 'Pending', className: 'chip-neutral' };
  }
}

export function OrderTracker({ orders }: OrderTrackerProps) {
  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <PackageCheck size={19} color="#f59e0b" />
          <span>Order &amp; Provisioning Tracker</span>
        </h3>
        <span className="chip chip-neutral">{orders.length} Total</span>
      </div>

      {orders.length === 0 ? (
        <div className="list-row">
          <span className="field-hint">
            No orders yet. Pick any subscription plan or 1-Day Free Trial to get started.
          </span>
        </div>
      ) : (
        <div className="list-stack">
          {orders.map((order) => {
            const badge = getStatusBadge(order.status);
            return (
              <div key={order.id} className="list-row">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                    {getPlanDisplayName(order.order_type)}
                  </div>
                  <div className="field-hint mono" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    <span>{formatCents(order.amount_cents)}</span>
                    <span>&bull;</span>
                    <span>{new Date(order.created_at).toLocaleString()}</span>
                    {order.payment_double_checked_at && (
                      <>
                        <span>&bull;</span>
                        <span style={{ color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <ShieldCheck size={12} /> Double-Verified
                        </span>
                      </>
                    )}
                  </div>
                </div>
                <span className={`chip ${badge.className}`}>{badge.label}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
