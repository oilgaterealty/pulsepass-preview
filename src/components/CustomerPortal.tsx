import { priceShort } from '../lib/plans';
import { useState } from 'react';
import { Activity, ArrowUpRight, RefreshCw, Save, Shield } from 'lucide-react';
import { getPlanDisplayName } from '../lib/plans';
import { updateServiceUsername } from '../lib/api';
import type {
  Order,
  OrderType,
  Profile,
  ReferralLedgerEntry,
  SupportMessage,
} from '../types/database';
import { ReferralCard } from './ReferralCard';
import { OrderTracker } from './OrderTracker';
import { SupportChatWidget } from './SupportChatWidget';

interface CustomerPortalProps {
  profile: Profile | null;
  orders: Order[];
  referrals: ReferralLedgerEntry[];
  messages: SupportMessage[];
  portalLoading: boolean;
  previewMode: boolean;
  onMessagesChange: (updater: (prev: SupportMessage[]) => SupportMessage[]) => void;
  onRefresh: () => Promise<void>;
  onSelectPlan: (planId: OrderType) => void;
  onBrowsePlans: () => void;
}

function subscriptionBadgeClass(status: Profile['subscription_status']): string {
  switch (status) {
    case 'active':
      return 'chip-emerald';
    case 'trialing':
      return 'chip-sky';
    case 'past_due':
    case 'expired':
      return 'chip-rose';
    case 'canceled':
      return 'chip-amber';
    default:
      return 'chip-neutral';
  }
}

export function CustomerPortal({
  profile,
  orders,
  referrals,
  messages,
  portalLoading,
  previewMode,
  onMessagesChange,
  onRefresh,
  onSelectPlan,
  onBrowsePlans,
}: CustomerPortalProps) {
  const [usernameDraft, setUsernameDraft] = useState(profile?.service_username ?? '');
  const [savingUsername, setSavingUsername] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  if (!profile) {
    return (
      <div className="card">
        <p className="field-hint">
          {portalLoading ? 'Loading your customer portal...' : 'Profile record unavailable.'}
        </p>
      </div>
    );
  }

  async function handleUsernameSave() {
    if (!profile || previewMode) return;
    const cleaned = usernameDraft.trim();
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleaned)) {
      setSaveNotice('Username must be 3-32 characters (letters, numbers, ., _, -).');
      return;
    }
    setSavingUsername(true);
    setSaveNotice(null);
    try {
      await updateServiceUsername(profile.id, cleaned);
      await onRefresh();
      setSaveNotice('Service username saved.');
    } catch (err) {
      setSaveNotice(err instanceof Error ? err.message : 'Unable to save service username.');
    } finally {
      setSavingUsername(false);
    }
  }

  const renewalDisplay = profile.current_period_end
    ? new Date(profile.current_period_end).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Not scheduled';

  return (
    <section aria-labelledby="portal-heading">
      <div className="portal-header">
        <div>
          <h2 id="portal-heading">Customer Portal</h2>
          <div className="field-hint">{profile.email}</div>
        </div>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void onRefresh()}
            disabled={portalLoading}
          >
            <RefreshCw size={14} />
            <span>{portalLoading ? 'Syncing...' : 'Refresh'}</span>
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onBrowsePlans}>
            <span>View Plans</span>
            <ArrowUpRight size={14} />
          </button>
        </div>
      </div>

      <div className="portal-grid">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Activity size={19} color="#f59e0b" />
              <span>Subscription &amp; Access</span>
            </h3>
            <span className={`chip ${subscriptionBadgeClass(profile.subscription_status)}`}>
              {profile.subscription_status.toUpperCase()}
            </span>
          </div>

          <div className="stat-grid">
            <div className="stat-box">
              <div className="stat-label">Active Plan</div>
              <div className="stat-value">{getPlanDisplayName(profile.active_plan)}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Next Renewal / End</div>
              <div className="stat-value">{renewalDisplay}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Service Username</div>
              <div className="stat-value mono">{profile.service_username || 'Not set'}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Free Months Earned</div>
              <div className="stat-value">{profile.free_months_earned}</div>
            </div>
          </div>

          <div className="field" style={{ marginBottom: '12px' }}>
            <label htmlFor="portal-service-username">Update Service Username</label>
            <div className="chat-composer">
              <input
                id="portal-service-username"
                type="text"
                value={usernameDraft}
                placeholder={profile.service_username ?? 'Choose service username'}
                onChange={(e) => setUsernameDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={savingUsername || previewMode}
                onClick={() => void handleUsernameSave()}
              >
                <Save size={14} />
                <span>{savingUsername ? 'Saving...' : 'Save'}</span>
              </button>
            </div>
            {saveNotice && <span className="field-hint">{saveNotice}</span>}
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '14px' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onSelectPlan('plan_3m')}
            >
              <Shield size={14} />
              <span>Upgrade / Renew ({priceShort('plan_3m')})</span>
            </button>
            {!profile.trial_used && profile.subscription_status === 'inactive' && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onSelectPlan('trial_1d')}
              >
                <span>Start 1-Day Trial ($0)</span>
              </button>
            )}
          </div>
        </div>

        <ReferralCard profile={profile} referrals={referrals} />
      </div>

      <div className="portal-grid">
        <OrderTracker orders={orders} />
        <SupportChatWidget
          messages={messages}
          previewMode={previewMode}
          onMessagesChange={onMessagesChange}
        />
      </div>
    </section>
  );
}
