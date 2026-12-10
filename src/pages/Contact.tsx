import React, { useState } from 'react';
import { Mail, MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { validateEmail } from '../utils/validation';

export function Contact() {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('Auction Inquiry');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const emailErr = validateEmail(email);
    if (!name.trim() || emailErr || message.trim().length < 10) {
      showToast({
        title: 'Incomplete Inquiry',
        description: emailErr || 'Please provide your name and a message of at least 10 characters.',
        variant: 'error',
      });
      return;
    }
    setSubmitted(true);
    showToast({
      title: 'Support Inquiry Logged',
      description: 'Our marketplace team will follow up via email.',
      variant: 'success',
    });
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="grid gap-10 md:grid-cols-5">
        <div className="md:col-span-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--brand-blue)]">
            Support Center
          </span>
          <h1 className="mt-2 text-3xl font-extrabold">Contact BidBattle</h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            Need help with listing verification, suspicious activity reports, or winner settlement? Reach out directly.
          </p>

          <div className="mt-6 space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
              <Mail className="mt-0.5 h-5 w-5 text-[var(--brand-blue)]" aria-hidden="true" />
              <div>
                <p className="font-bold">Marketplace Support</p>
                <p className="text-xs text-[var(--text-secondary)]">support@bidbattle.demo</p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4">
              <ShieldAlert className="mt-0.5 h-5 w-5 text-amber-500" aria-hidden="true" />
              <div>
                <p className="font-bold">Report a Listing</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Use the Report button on any auction page to route complaints directly to the Admin Moderation queue.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-6 shadow-sm md:col-span-3">
          {submitted ? (
            <div className="py-10 text-center">
              <MessageSquare className="mx-auto h-10 w-10 text-emerald-500" aria-hidden="true" />
              <h2 className="mt-3 text-xl font-bold">Message Received</h2>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Thank you, {name}. Our support desk has recorded your inquiry regarding {topic}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setMessage('');
                }}
                className="mt-6 rounded-xl bg-[var(--brand-blue)] px-5 py-2.5 text-sm font-bold text-white"
              >
                Send Another Inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="contact-name" className="mb-1.5 block text-sm font-semibold">
                  Your Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
                />
              </div>

              <div>
                <label htmlFor="contact-email" className="mb-1.5 block text-sm font-semibold">
                  Email Address
                </label>
                <input
                  id="contact-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
                />
              </div>

              <div>
                <label htmlFor="contact-topic" className="mb-1.5 block text-sm font-semibold">
                  Topic
                </label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
                >
                  <option>Auction Inquiry</option>
                  <option>Listing Approval</option>
                  <option>Trust & Safety Report</option>
                  <option>Settlement & Verification</option>
                </select>
              </div>

              <div>
                <label htmlFor="contact-msg" className="mb-1.5 block text-sm font-semibold">
                  Message
                </label>
                <textarea
                  id="contact-msg"
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface-inset)] px-4 py-2.5"
                />
              </div>

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--brand-blue)] py-3 text-sm font-bold text-white hover:bg-[var(--brand-blue-hover)]"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Send Message
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
