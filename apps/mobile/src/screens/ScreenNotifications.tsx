import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { ScreenHeader, EmptyState, ListStatus, type LoadStatus } from '../components/UI';
import { FadeSlideIn, Tappable, StaggerIn, useListEntrance } from '../components/Motion';
import { THEME, themedSheet } from '../theme';
import { authFetch } from '../api';
import { errorText } from '../lib/apiError';

interface Notification {
  id: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

interface Props {
  token: string | null;
  apiUrl: string;
  fire: (t: string, b: string, type?: string) => void;
  onBack: () => void;
  /** Keeps the bell badge in step as notifications are read (#146). */
  onUnreadChange?: (count: number) => void;
}

export function ScreenNotifications({ token, apiUrl, fire, onBack, onUnreadChange }: Props) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  // Loading / error state so the empty state never stands in for "still loading" or "offline" (#145).
  const [status, setStatus] = useState<LoadStatus>('loading');
  useEffect(() => {
    if (status === 'ready') onUnreadChange?.(notifications.filter(n => !n.read).length);
  }, [notifications, status]);

  const fetchNotifications = useCallback(async () => {
    if (!token || token === 'mock-token') { setStatus('ready'); return; }
    setStatus(st => (st === 'error' ? 'loading' : st));
    try {
      const res = await authFetch(`${apiUrl}/api/notifications`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { setNotifications(await res.json()); setStatus('ready'); } else setStatus('error');
    } catch { setStatus('error'); }
  }, [token, apiUrl]);

  useEffect(() => { fetchNotifications(); }, [fetchNotifications]);

  const markRead = async (id: string) => {
    try {
      await authFetch(`${apiUrl}/api/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    } catch { /* ignore */ }
  };

  const markAllRead = async () => {
    try {
      const res = await authFetch(`${apiUrl}/api/notifications/read-all`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { fire("Couldn't mark them as read", await errorText(res, 'Please try again.'), 'error'); return; }
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      fire('Done', 'All notifications marked as read.', 'success');
    } catch { fire('Error', 'Failed to mark all as read.', 'error'); }
  };

  const unreadCount = notifications.filter(n => !n.read).length;
  // The list loads after the screen opens, so its entrance starts when it arrives.
  const openedAt = useListEntrance(notifications.length > 0);

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 88 }}>
      <FadeSlideIn delay={0}>
        <ScreenHeader
          title="Notifications"
          onBack={onBack}
          right={unreadCount > 0 ? (
            <Tappable onPress={markAllRead} hitSlop={{ top: 14, bottom: 14, left: 8, right: 8 }} accessibilityRole="button">
              <Text style={{ color: THEME.colors.accent, fontSize: 13, fontWeight: '600' }}>Mark all read</Text>
            </Tappable>
          ) : undefined}
        />
      </FadeSlideIn>

      {notifications.length === 0 && status !== 'ready' ? (
        <ListStatus status={status} onRetry={fetchNotifications} />
      ) : notifications.length === 0 ? (
        <FadeSlideIn delay={80}>
          <EmptyState icon="bell" title="You're all caught up" body="Payments, security alerts and account updates will appear here." />
        </FadeSlideIn>
      ) : (
        notifications.map((n, i) => (
          <StaggerIn key={n.id} index={i} openedAt={openedAt}>
            <Tappable
              style={[styles.card, !n.read && { borderLeftWidth: 3, borderLeftColor: THEME.colors.accent }]}
              onPress={() => !n.read && markRead(n.id)}
              activeOpacity={0.7}
            >
              <Text style={styles.cardTitle} numberOfLines={2}>{n.title}</Text>
              <Text style={styles.cardBody}>{n.body}</Text>
              <Text style={styles.cardTime}>{new Date(n.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
            </Tappable>
          </StaggerIn>
        ))
      )}
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  card: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 8, marginHorizontal: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  cardTitle: { color: THEME.colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  cardBody: { color: THEME.colors.text2, fontSize: 13, marginTop: 4, lineHeight: 18 },
  cardTime: { color: THEME.colors.text3, fontSize: 11, marginTop: 6, letterSpacing: 0.2 },
}));
