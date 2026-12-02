import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { Icon } from '../components/Icon';
import { FadeSlideIn, Tappable, StaggerIn, useListEntrance } from '../components/Motion';
import { THEME, themedSheet } from '../theme';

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
}

export function ScreenNotifications({ token, apiUrl, fire, onBack }: Props) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${apiUrl}/api/notifications`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) setNotifications(await res.json());
    } catch { /* offline */ }
  }, [token, apiUrl]);

  useEffect(() => { fetchNotifications(); }, [fetchNotifications]);

  const markRead = async (id: string) => {
    try {
      await fetch(`${apiUrl}/api/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
    } catch { /* ignore */ }
  };

  const markAllRead = async () => {
    try {
      await fetch(`${apiUrl}/api/notifications/read-all`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` },
      });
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
        <View style={styles.header}>
          <Tappable onPress={onBack} hitSlop={{ top: 13, bottom: 13, left: 13, right: 13 }} accessibilityRole="button" accessibilityLabel="Go back">
            <Icon name="arrowLeft" size={22} color={THEME.colors.text} />
          </Tappable>
          <Text style={styles.title}>Notifications</Text>
          {unreadCount > 0 && (
            <Tappable onPress={markAllRead}>
              <Text style={{ color: THEME.colors.accent, fontSize: 13, fontWeight: '600' }}>Mark all read</Text>
            </Tappable>
          )}
        </View>
      </FadeSlideIn>

      {notifications.length === 0 ? (
        <FadeSlideIn delay={80}>
          <View style={styles.emptyCard}>
            <Icon name="bell" size={32} color={THEME.colors.text3} />
            <Text style={styles.emptyText}>No notifications</Text>
          </View>
        </FadeSlideIn>
      ) : (
        notifications.map((n, i) => (
          <StaggerIn key={n.id} index={i} openedAt={openedAt}>
            <Tappable
              style={[styles.card, !n.read && { borderLeftWidth: 3, borderLeftColor: THEME.colors.accent }]}
              onPress={() => !n.read && markRead(n.id)}
              activeOpacity={0.7}
            >
              <Text style={styles.cardTitle}>{n.title}</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16, paddingHorizontal: 16, paddingTop: 12 },
  title: { fontSize: 24, fontWeight: '700', color: THEME.colors.text, flex: 1, letterSpacing: -0.5 },
  emptyCard: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 40, alignItems: 'center', gap: 14, marginHorizontal: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  emptyText: { color: THEME.colors.text3, fontSize: 14 },
  card: { backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.lg, borderWidth: 1, borderColor: THEME.colors.line, padding: 16, marginBottom: 8, marginHorizontal: 16, elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  cardTitle: { color: THEME.colors.text, fontWeight: '700', fontSize: 15, letterSpacing: -0.2 },
  cardBody: { color: THEME.colors.text2, fontSize: 13, marginTop: 4, lineHeight: 18 },
  cardTime: { color: THEME.colors.text3, fontSize: 11, marginTop: 6, letterSpacing: 0.2 },
}));
