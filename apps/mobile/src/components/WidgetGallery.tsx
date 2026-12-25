// Choosing a home-screen widget (#174). Android adds the chosen one through its
// own dialog; iPhone has no such dialog, so there the sheet explains how.
import React from 'react';
import { Image, Platform, StyleSheet, Text, View } from 'react-native';
import { MobileSheet } from './MobileExtras';
import { StaggerIn, Tappable, useListEntrance } from './Motion';
import { Icon } from './Icon';
import { THEME, themedSheet } from '../theme';
import { pinWidget, type WidgetKind } from '../widgets';

const KINDS: { kind: WidgetKind; label: string; hint: string; image: number; androidOnly?: boolean }[] = [
  { kind: 'Balance', label: 'Balance', hint: 'Your total, quick actions and latest payments', image: require('../../assets/widget-balance.png') },
  { kind: 'Trend', label: 'Balance trend', hint: 'How your total moved in the last 30 days', image: require('../../assets/widget-trend.png') },
  { kind: 'Spending', label: 'Spending', hint: 'This month next to earlier months', image: require('../../assets/widget-spending.png') },
  { kind: 'Goals', label: 'Goals', hint: 'A ring for each of your savings goals', image: require('../../assets/widget-goals.png') },
  { kind: 'Budgets', label: 'Budgets', hint: "What's left in each budget", image: require('../../assets/widget-budgets.png') },
  { kind: 'Upcoming', label: 'Coming up', hint: 'Payments about to go out and requests to pay', image: require('../../assets/widget-upcoming.png') },
  { kind: 'Receive', label: 'Get paid', hint: 'Your QR code. Anyone who sees your screen can read your IBAN', image: require('../../assets/widget-receive.png') },
  { kind: 'Actions', label: 'Quick actions', hint: 'Send, request, scan or top up', image: require('../../assets/widget-actions.png'), androidOnly: true },
];

export function WidgetGallery({ open, onClose, fire }: { open: boolean; onClose: () => void; fire: (title: string, body: string, type?: any) => void }) {
  const canPin = Platform.OS === 'android';
  const openedAt = useListEntrance(open);
  const add = async (kind: WidgetKind) => {
    // Android shows its own dialog, one widget at a time. The gallery stays open to add the next.
    if (await pinWidget(kind)) return;
    onClose();
    fire('Add a widget', 'Press and hold an empty spot on your home screen, choose Widgets, then FinVault.', 'info');
  };
  return (
    <MobileSheet open={open} onClose={onClose} title="Home-screen widgets">
      <Text style={styles.intro}>
        {canPin ? 'Tap each one you want to add. You can resize them on your home screen.' : 'Press and hold an empty spot on your home screen, tap Edit, then Add Widget, and search for FinVault. Goals, Spending and Coming up also fit on the lock screen.'}
      </Text>
      {KINDS.filter(k => canPin || !k.androidOnly).map((k, i) => {
        const body = (
          <>
            <Image source={k.image} style={styles.image} resizeMode="contain" accessible={false} />
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{k.label}</Text>
              <Text style={styles.hint}>{k.hint}</Text>
            </View>
          </>
        );
        return (
          <StaggerIn key={k.kind} index={i} openedAt={openedAt}>
            {canPin ? (
              <Tappable style={styles.row} onPress={() => add(k.kind)} accessibilityRole="button" accessibilityLabel={`Add the ${k.label} widget. ${k.hint}`}>
                {body}
                <Icon name="plus" size={18} color={THEME.colors.accent} />
              </Tappable>
            ) : <View style={styles.row}>{body}</View>}
          </StaggerIn>
        );
      })}
    </MobileSheet>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  intro: { color: THEME.colors.text2, fontSize: 14, lineHeight: 20, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  image: { width: 116, height: 66, borderRadius: 10, borderWidth: 1, borderColor: THEME.colors.line2 },
  label: { color: THEME.colors.text, fontSize: 15, fontWeight: '700' },
  hint: { color: THEME.colors.text2, fontSize: 13, lineHeight: 18, marginTop: 2 },
}));
