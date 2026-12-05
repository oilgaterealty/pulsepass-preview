import { PAID_PRICE_LIST, REFERRAL_CREDIT } from '../lib/plans';
import { useState } from 'react';
import { Check, Copy, Gift, Link2 } from 'lucide-react';
import type { Profile, ReferralLedgerEntry } from '../types/database';

interface ReferralCardProps {
  profile: Profile;
  referrals: ReferralLedgerEntry[];
}

export function ReferralCard({ profile, referrals }: ReferralCardProps) {
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | null>(null);

  const shareBase = `${window.location.origin}${window.location.pathname}`;
  const shareUrl = `${shareBase}?ref=${encodeURIComponent(profile.referral_code)}`;

  async function copyText(text: string, target: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTarget(target);
      setTimeout(() => setCopiedTarget(null), 2000);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <Gift size={19} color="#f59e0b" />
          <span>Referral Rewards</span>
        </h3>
        <span className="chip chip-emerald">
          {profile.free_months_earned} Free {profile.free_months_earned === 1 ? 'Month' : 'Months'} Earned
        </span>
      </div>

      <div className="referral-box">
        <div>
          <div className="stat-label">Your Personal Code</div>
          <div className="referral-code-text">{profile.referral_code}</div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => copyText(profile.referral_code, 'code')}
          >
            {copiedTarget === 'code' ? <Check size={14} /> : <Copy size={14} />}
            <span>{copiedTarget === 'code' ? 'Copied' : 'Code'}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => copyText(shareUrl, 'link')}
          >
            {copiedTarget === 'link' ? <Check size={14} /> : <Link2 size={14} />}
            <span>{copiedTarget === 'link' ? 'Link Copied' : 'Share Link'}</span>
          </button>
        </div>
      </div>

      <p className="field-hint" style={{ marginTop: 0, marginBottom: '14px' }}>
        Friends who sign up with your link lock in your code automatically. Once their first paid plan
        clears ({PAID_PRICE_LIST}), you receive a {REFERRAL_CREDIT} (1-month) credit on your next invoice.
      </p>

      <div className="list-stack">
        {referrals.length === 0 ? (
          <div className="list-row">
            <span className="field-hint">No referrals recorded yet. Share your link above to start earning.</span>
          </div>
        ) : (
          referrals.map((entry) => (
            <div key={entry.id} className="list-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                  +{entry.reward_months} Free Month
                </div>
                <div className="field-hint">
                  Joined {new Date(entry.created_at).toLocaleDateString()}
                </div>
              </div>
              <span
                className={`chip ${
                  entry.status === 'pending_payment' ? 'chip-neutral' : 'chip-emerald'
                }`}
              >
                {entry.status === 'pending_payment'
                  ? 'Pending First Payment'
                  : entry.status === 'applied_at_warehouse'
                    ? 'Applied'
                    : `Earned (${REFERRAL_CREDIT} Credit)`}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
