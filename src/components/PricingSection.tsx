import { ArrowRight, Check, Clock, CreditCard, Gift, Lock, ShieldCheck } from 'lucide-react';
import { MONTHLY_PRICE, REFERRAL_CREDIT, SUBSCRIPTION_PLANS, TRIAL_PLAN } from '../lib/plans';
import type { OrderType } from '../types/database';

interface PricingSectionProps {
  onSelectPlan: (planId: OrderType) => void;
  loadingPlan: OrderType | null;
  trialUsed: boolean;
  capturedReferralCode: string;
}

export function PricingSection({
  onSelectPlan,
  loadingPlan,
  trialUsed,
  capturedReferralCode,
}: PricingSectionProps) {
  return (
    <section aria-labelledby="pricing-heading">
      <div className="hero">
        <div className="eyebrow">
          <ShieldCheck size={14} />
          <span>Instant Provisioning &bull; Double-Verified Checkout</span>
        </div>
        <h1 id="pricing-heading">
          Pick your access plan. Activate in seconds.
        </h1>
        <p>
          Choose a flexible auto-renewing pass or try full access for 24 hours.
          Track verification, service credentials, and referral credits in one portal.
        </p>
        <div className="trust-strip">
          <span className="trust-item">
            <Lock size={15} />
            Encrypted Stripe Checkout
          </span>
          <span className="trust-item">
            <ShieldCheck size={15} />
            Two-step API payment verification
          </span>
          <span className="trust-item">
            <Clock size={15} />
            Live provisioning tracker
          </span>
        </div>
      </div>

      {capturedReferralCode && (
        <div className="banner success" style={{ marginBottom: '26px' }}>
          <div className="banner-copy">
            <Gift size={19} />
            <span>
              Referral code <strong className="mono">{capturedReferralCode}</strong> is queued and will lock to your account on signup.
            </span>
          </div>
          <span className="chip chip-emerald">Referral Attached</span>
        </div>
      )}

      <div className="pricing-grid">
        {SUBSCRIPTION_PLANS.map((plan) => {
          const isBusy = loadingPlan === plan.id;
          return (
            <article
              key={plan.id}
              className={`plan-card ${plan.highlight ? 'highlight' : ''}`}
            >
              <div>
                <div className="plan-top">
                  <h2 className="plan-name">{plan.name}</h2>
                  {plan.savingsBadge ? (
                    <span className="chip chip-amber">{plan.savingsBadge}</span>
                  ) : plan.badge ? (
                    <span className="chip chip-sky">{plan.badge}</span>
                  ) : null}
                </div>
                {plan.badge && plan.savingsBadge && (
                  <div style={{ marginBottom: '10px' }}>
                    <span className="chip chip-neutral">{plan.badge}</span>
                  </div>
                )}
                <p className="plan-tagline">{plan.tagline}</p>
                <div className="price-row">
                  <span className="price-amount">{plan.priceDisplay}</span>
                  <span className="price-cadence">{plan.cadence}</span>
                </div>
                <ul className="feature-list">
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <Check size={16} />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                className={`btn btn-full ${plan.highlight ? 'btn-primary' : ''}`}
                disabled={loadingPlan !== null}
                onClick={() => onSelectPlan(plan.id)}
              >
                <span>{isBusy ? 'Redirecting to Stripe...' : plan.ctaLabel}</span>
                <ArrowRight size={16} />
              </button>
            </article>
          );
        })}
      </div>

      <article className="trial-card" aria-label="1-Day Free Trial">
        <div className="trial-meta">
          <span className="chip chip-sky">
            <CreditCard size={13} />
            <span>{TRIAL_PLAN.badge}</span>
          </span>
          <h3>{TRIAL_PLAN.name} &mdash; $0 Today</h3>
          <p>
            Experience full service access for 24 hours. A valid card is required on file at checkout.
            If canceled before the 24-hour window closes, access expires automatically with zero charge;
            otherwise it auto-converts to the {MONTHLY_PRICE}/month plan.
          </p>
          <div className="trial-points">
            <span>&bull; 1 trial per account</span>
            <span>&bull; Referral code locks on trial signup</span>
            <span>&bull; Instant activation</span>
          </div>
        </div>
        <div className="trial-action">
          <button
            type="button"
            className="btn btn-primary"
            disabled={loadingPlan !== null || trialUsed}
            onClick={() => onSelectPlan('trial_1d')}
          >
            <span>
              {trialUsed
                ? 'Trial Already Used'
                : loadingPlan === 'trial_1d'
                  ? 'Opening Stripe...'
                  : TRIAL_PLAN.ctaLabel}
            </span>
            {!trialUsed && <ArrowRight size={16} />}
          </button>
          <span className="field-hint">
            Auto-renews at {MONTHLY_PRICE}/mo unless canceled within 24h.
          </span>
        </div>
      </article>

      <div className="referral-callout">
        <div className="banner-copy">
          <Gift size={22} color="#f59e0b" />
          <div>
            <strong>Refer Friends, Earn Free Months</strong>
            <div className="field-hint">
              Share your personal referral link from the Customer Portal. Every friend whose first paid plan
              clears earns you <strong>1 free month ({REFERRAL_CREDIT} credit)</strong> on your next billing cycle.
            </div>
          </div>
        </div>
        <span className="chip chip-amber">Unlimited Credits</span>
      </div>
    </section>
  );
}
