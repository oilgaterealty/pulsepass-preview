import { useState, type FormEvent } from 'react';
import { KeyRound, MessageSquare, Send } from 'lucide-react';
import { createPasswordResetCheckout, sendSupportMessage } from '../lib/api';
import type { SupportMessage } from '../types/database';

interface SupportChatWidgetProps {
  messages: SupportMessage[];
  previewMode: boolean;
  onMessagesChange: (updater: (prev: SupportMessage[]) => SupportMessage[]) => void;
}

const QUICK_TOPICS = [
  'Login Issue',
  'Activation Status',
  'Billing & Trial',
  'Referral Credit',
];

export function SupportChatWidget({
  messages,
  previewMode,
  onMessagesChange,
}: SupportChatWidgetProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submitSupport(params: { message?: string; topic?: string }) {
    setError(null);
    if (previewMode) {
      const now = new Date().toISOString();
      const userMsg: SupportMessage = {
        id: `preview-u-${Date.now()}`,
        user_id: 'demo',
        sender: 'customer',
        message: params.message || `Troubleshooting help: ${params.topic}`,
        created_at: now,
      };
      const agentMsg: SupportMessage = {
        id: `preview-a-${Date.now() + 1}`,
        user_id: 'demo',
        sender: 'agent',
        message:
          'Demo mode reply: live support checks your profile, latest Stripe verification timestamp, and lets you launch the $5 Password Reset Stripe Checkout.',
        created_at: now,
      };
      onMessagesChange((prev) => [...prev, userMsg, agentMsg]);
      return;
    }

    setSending(true);
    try {
      const res = await sendSupportMessage(params);
      onMessagesChange((prev) => [...prev, res.customer_message, res.agent_reply]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send support message');
    } finally {
      setSending(false);
    }
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput('');
    await submitSupport({ message: trimmed });
  }

  async function handlePasswordReset() {
    setError(null);
    if (previewMode) {
      setError('Demo mode: connect Supabase + Stripe secrets to open live $5 Password Reset checkout.');
      return;
    }
    setResetBusy(true);
    try {
      const res = await createPasswordResetCheckout();
      window.location.href = res.checkout_url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start password reset checkout');
      setResetBusy(false);
    }
  }

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <MessageSquare size={19} color="#f59e0b" />
          <span>Support &amp; Troubleshooting</span>
        </h3>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={resetBusy}
          onClick={handlePasswordReset}
        >
          <KeyRound size={14} />
          <span>{resetBusy ? 'Opening Stripe...' : '$5 Password Reset'}</span>
        </button>
      </div>

      <div className="chat-shell">
        <div className="quick-topics" role="group" aria-label="Troubleshooting topics">
          {QUICK_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              className="btn btn-sm"
              disabled={sending}
              onClick={() => submitSupport({ topic })}
            >
              {topic}
            </button>
          ))}
        </div>

        {error && (
          <div className="banner error" style={{ marginBottom: 0 }}>
            <span>{error}</span>
          </div>
        )}

        <div className="chat-messages">
          {messages.length === 0 ? (
            <div className="field-hint">
              Need help with login credentials, activation status, or trial billing? Pick a topic above or ask below.
            </div>
          ) : (
            messages.map((msg) => (
              <div key={msg.id} className={`chat-bubble ${msg.sender}`}>
                <div style={{ fontSize: '0.72rem', opacity: 0.7, marginBottom: '3px' }}>
                  {msg.sender === 'customer' ? 'You' : 'Support Desk'}
                </div>
                <div>{msg.message}</div>
              </div>
            ))
          )}
        </div>

        <form className="chat-composer" onSubmit={handleFormSubmit}>
          <input
            type="text"
            placeholder="Describe your login or activation question..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            maxLength={4000}
            disabled={sending}
          />
          <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
            <Send size={15} />
            <span>{sending ? 'Sending...' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
