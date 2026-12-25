import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Icon } from '../components/Icon';
import { PressableScale, StaggerIn, useListEntrance } from '../components/Motion';
import { DESTINATIONS } from '../lib/destinations';
import { THEME, themedSheet, tint } from '../theme';

/** Everything the app can do on one page (#153): no feature is more than two taps away. */
export function ScreenHub({ navigate, badges = {} }: {
  navigate: (route: string) => void;
  /** Count shown on a tile, by route: unread notifications, requests to pay. */
  badges?: Record<string, number>;
}) {
  const openedAt = useListEntrance();
  let n = 0;
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.title} accessibilityRole="header">Hub</Text>
      {DESTINATIONS.map(group => (
        <View key={group.title} style={styles.group}>
          <Text style={styles.groupTitle} accessibilityRole="header">{group.title}</Text>
          <View style={styles.grid}>
            {group.items.map((d, i) => {
              const color = THEME.colors[d.hue];
              const badge = badges[d.route] ?? 0;
              // An odd tile out takes the full row instead of leaving a hole.
              const wide = group.items.length % 2 === 1 && i === 0;
              return (
                <StaggerIn key={d.route} index={n++} openedAt={openedAt} style={wide ? styles.cellWide : styles.cell}>
                  <PressableScale
                    onPress={() => navigate(d.route)}
                    scaleTo={0.96}
                    haptics={false}
                    innerStyle={[styles.tile, wide && styles.tileWide]}
                    accessibilityLabel={`${d.label}. ${d.hint}${badge ? `. ${badge} waiting` : ''}`}
                  >
                    <View style={[styles.icon, { backgroundColor: tint(color, 0.14) }]}>
                      <Icon name={d.icon} size={20} color={color} />
                    </View>
                    <View style={styles.text}>
                      <Text style={styles.label} numberOfLines={1}>{d.label}</Text>
                      <Text style={styles.hint} numberOfLines={1}>{d.hint}</Text>
                    </View>
                    {badge > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{badge > 9 ? '9+' : badge}</Text></View>}
                  </PressableScale>
                </StaggerIn>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.bg },
  content: { padding: 16, paddingTop: 8, paddingBottom: 88, gap: 24 },
  title: { ...THEME.type.title, color: THEME.colors.text },
  group: { gap: 12 },
  groupTitle: { ...THEME.type.cardTitle, color: THEME.colors.text2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  cell: { flexGrow: 1, flexBasis: '45%' },
  cellWide: { flexBasis: '100%' },
  tile: {
    minHeight: 112, padding: 14, gap: 14, justifyContent: 'space-between',
    backgroundColor: THEME.colors.surface, borderRadius: THEME.radius.xl,
    borderWidth: 1, borderColor: THEME.colors.line,
  },
  tileWide: { minHeight: 72, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start' },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  text: { gap: 2, flexShrink: 1 },
  label: { ...THEME.type.cardTitle, color: THEME.colors.text },
  hint: { fontSize: 12, color: THEME.colors.text3 },
  badge: {
    position: 'absolute', top: 14, right: 14, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: THEME.colors.accent,
  },
  badgeText: { fontSize: 12, fontWeight: '800', color: THEME.colors.onAccent },
}));
