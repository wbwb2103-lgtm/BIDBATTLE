import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck, CheckCircle2, ExternalLink } from 'lucide-react';
import { EmptyState } from '../components/common/EmptyState';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { notificationService } from '../services/notificationService';
import { isSupabaseConfigured, supabase } from '../services/supabase';
import type { NotificationItem } from '../types/database';
import { formatDateTime, formatRelativeTime } from '../utils/formatters';

export function Notifications() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const data = await notificationService.getNotifications(user.id, 100);
      setNotifications(data);
    } catch (err) {
      showToast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Unable to fetch notifications.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  }, [user, showToast]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured) return;

    const channel = supabase
      .channel(`notifications-page-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        },
        () => {
          void loadNotifications();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, loadNotifications]);

  const handleMarkAsRead = async (id: string) => {
    try {
      await notificationService.markAsRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (err) {
      showToast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Unable to mark as read.',
        variant: 'error',
      });
    }
  };

  const handleMarkAllRead = async () => {
    if (!user) return;
    try {
      await notificationService.markAllAsRead(user.id);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      showToast({ title: 'All caught up', description: 'All notifications marked as read.', variant: 'success' });
    } catch (err) {
      showToast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Unable to update notifications.',
        variant: 'error',
      });
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <LoadingSpinner label="Loading notifications..." />
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const visible = filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold">Notifications</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Real-time alerts for bids, outbids, wins, approvals, and settlements.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--brand-blue)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--brand-blue-hover)]"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark All as Read ({unreadCount})
          </button>
        )}
      </div>

      <div className="mb-6 flex gap-2">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`rounded-xl px-4 py-2 text-xs font-bold ${
            filter === 'all' ? 'bg-[#111827] text-white' : 'bg-[var(--surface-card)] text-[var(--text-secondary)]'
          }`}
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('unread')}
          className={`rounded-xl px-4 py-2 text-xs font-bold ${
            filter === 'unread' ? 'bg-[#111827] text-white' : 'bg-[var(--surface-card)] text-[var(--text-secondary)]'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          description="You will see instant updates here whenever bids, approvals, or auction closings occur."
          icon={<Bell className="h-6 w-6" aria-hidden="true" />}
        />
      ) : (
        <ul className="space-y-3">
          {visible.map((n) => (
            <li
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-4 rounded-2xl border p-5 transition ${
                n.is_read
                  ? 'border-[var(--border-subtle)] bg-[var(--surface-card)]'
                  : 'border-blue-500/40 bg-blue-500/5 shadow-sm'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {!n.is_read && <span className="h-2.5 w-2.5 rounded-full bg-[var(--brand-blue)]" />}
                  <span className="rounded-full bg-[var(--surface-elevated)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    {n.type.replace('_', ' ')}
                  </span>
                  <span className="text-xs text-[var(--text-muted)]" title={formatDateTime(n.created_at)}>
                    {formatRelativeTime(n.created_at)}
                  </span>
                </div>
                <h2 className="mt-2 text-base font-bold text-[var(--text-primary)]">{n.title}</h2>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{n.message}</p>
              </div>

              <div className="flex items-center gap-2">
                {n.auction_id && (
                  <Link
                    to={n.type === 'auction_won' ? `/auctions/${n.auction_id}/winner` : `/auctions/${n.auction_id}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-elevated)]"
                  >
                    Open
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAsRead(n.id)}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--brand-blue)] hover:text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark read
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
