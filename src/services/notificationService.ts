import type { NotificationItem } from '../types/database';
import { assertSupabaseConfigured, getFriendlyErrorMessage, isSupabaseConfigured, supabase } from './supabase';

export const notificationService = {
  async getNotifications(userId: string, limit = 50): Promise<NotificationItem[]> {
    if (!isSupabaseConfigured) return [];
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw new Error(getFriendlyErrorMessage(error));
    return (data ?? []) as NotificationItem[];
  },

  async getUnreadCount(userId: string): Promise<number> {
    if (!isSupabaseConfigured || !userId) return 0;
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) return 0;
    return count ?? 0;
  },

  async markAsRead(notificationId: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId);

    if (error) throw new Error(getFriendlyErrorMessage(error));
  },

  async markAllAsRead(userId: string): Promise<void> {
    assertSupabaseConfigured();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userId)
      .eq('is_read', false);

    if (error) throw new Error(getFriendlyErrorMessage(error));
  },
};
