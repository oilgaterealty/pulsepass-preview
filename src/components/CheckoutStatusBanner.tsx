import { CheckCircle2, RefreshCw, X, XCircle } from 'lucide-react';
import { getPlanDisplayName } from '../lib/plans';

interface CheckoutStatusBannerProps {
  status: 'success' | 'canceled' | null;
  orderType: string | null;
  onDismiss: () => void;
  onRefresh: () => void;
}

export function CheckoutStatusBanner({
  status,
  orderType,
  onDismiss,
  onRefresh,
}: CheckoutStatusBannerProps) {
  if (!status) return null;

  const isSuccess = status === 'success';

  return (
    <div className={`banner ${isSuccess ? 'success' : 'warning'}`} role="status">
      <div className="banner-copy">
        {isSuccess ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
        <div>
          <strong>
            {isSuccess
              ? `Checkout received for ${getPlanDisplayName(orderType)}.`
              : `Checkout canceled for ${getPlanDisplayName(orderType)}.`}
          </strong>{' '}
          <span>
            {isSuccess
              ? 'Payment verification and service provisioning run automatically within seconds.'
              : 'No charge was made. Select any plan below whenever you are ready.'}
          </span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: '8px' }}>
        {isSuccess && (
          <button type="button" className="btn btn-sm" onClick={onRefresh}>
            <RefreshCw size={14} />
            <span>Refresh Status</span>
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss} aria-label="Dismiss banner">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
