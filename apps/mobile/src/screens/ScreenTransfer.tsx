import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView } from 'react-native';
import { Icon } from '../components/Icon';
import { money, Avatar } from '../components/UI';
import { PressableScale, Tappable } from '../components/Motion';
import { initialsOf } from '../lib/accounts';
import { haptic } from '../haptics';
import QRCode from 'react-native-qrcode-svg';
import { classifyRecipient, isEmail, normalizeIban, sanitizeAmountInput } from '../lib/validate';
import { buildEpcQr, type EpcPayment } from '../lib/epc';
import { QrScanSheet } from '../components/QrScanSheet';
import { SuccessOverlay } from '../components/SuccessOverlay';
import { THEME, themedSheet } from '../theme';
import type { AppData, Beneficiary } from '../../App';
import { walletLabel } from '../lib/wallets';

interface TransferProps {
  /** Which tab opens first; Home's "Request" opens on Request (#144). */
  initialMode?: 'send' | 'request';
  data: AppData;
  beneficiaries?: Beneficiary[];
  onTransfer: (target: { email?: string; iban?: string }, amt: number, desc: string, walletId: string) => Promise<boolean>;
  onRequest: (email: string, amt: number, desc: string) => Promise<void>;
  /**
   * A scanned QR's creditor reference → the open payment request it pays (#436),
   * e.g. a NexusInfra top-up. Null when it names none; the scan then fills the
   * form as an ordinary transfer.
   */
  lookupReference?: (reference: string) => Promise<ReferenceRequest | null>;
  /** Pays that request; true when the money moved. */
  payReference?: (reference: string, amount: number) => Promise<boolean>;
}

/** What paying a scanned reference would do, from the invoice service. */
export interface ReferenceRequest {
  reference: string;
  amount: number;
  currency: string;
  description: string;
  payee: string;
  status: string;
}

const QUICK_AMOUNTS = [10, 20, 50, 100];

export function ScreenTransfer({ initialMode = 'send', data, beneficiaries, onTransfer, onRequest, lookupReference, payReference }: TransferProps) {
  const [mode, setMode] = useState<'send' | 'request'>(initialMode);
  const [recipient, setRecipient] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [amt, setAmt] = useState('');
  const [desc, setDesc] = useState('');
  const [selWallet, setSelWallet] = useState(data.wallets[0]?.id || '');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  // A scanned QR that pays an open payment request rather than a plain transfer (#436).
  const [scannedRequest, setScannedRequest] = useState<ReferenceRequest | null>(null);
  const [payingRequest, setPayingRequest] = useState(false);

  const prefillFrom = (p: EpcPayment) => {
    // Prefill the whole form from the scanned EPC payload (#43); the
    // transfer itself rides the receiverIban path.
    setRecipient(p.iban);
    setRecipientName(p.name);
    if (p.amount) setAmt(String(p.amount));
    if (p.description) setDesc(p.description);
    setFormError('');
  };

  const onScanned = async (p: EpcPayment) => {
    setScannedRequest(null);
    if (p.reference && lookupReference) {
      const request = await lookupReference(p.reference);
      if (request && request.status === 'pending') {
        if (p.amount !== undefined && Math.round(p.amount * 100) !== Math.round(request.amount * 100)) {
          setFormError('The amount in this QR code does not match its payment request, so it was not used.');
          return;
        }
        setMode('send');
        setFormError('');
        setScannedRequest(request);
        return;
      }
      if (request) {
        setFormError('This payment request has already been paid or declined.');
        return;
      }
    }
    prefillFrom(p);
  };

  const payScanned = async () => {
    if (!scannedRequest || !payReference || payingRequest) return;
    setPayingRequest(true);
    try {
      if (await payReference(scannedRequest.reference, scannedRequest.amount)) setScannedRequest(null);
    } finally {
      setPayingRequest(false);
    }
  };

  const activeWallet = data.wallets.find(w => w.id === selWallet) || data.wallets[0];
  // The payoff screen after money actually left the account (#125).
  const [sent, setSent] = useState<{ amount: number; currency: string; to: string } | null>(null);

  // Inline validation instead of blocking Alerts (#9) — Alerts stay reserved
  // for destructive confirmations.
  const submit = async () => {
    setFormError('');
    const val = parseFloat(amt);
    const kind = classifyRecipient(recipient);

    if (mode === 'request' && !isEmail(recipient)) {
      setFormError('Enter a valid payer email address.');
      return;
    }
    if (mode === 'send' && kind === 'invalid') {
      setFormError('Enter a valid email address or IBAN.');
      return;
    }
    if (!val || val <= 0) { setFormError('Enter an amount greater than zero.'); return; }

    setLoading(true);
    try {
      if (mode === 'send') {
        if (activeWallet && activeWallet.balance < val) {
          setFormError(`Insufficient balance — ${money(activeWallet.balance, activeWallet.currency)} available.`);
          return;
        }
        const target = kind === 'iban'
          ? { iban: normalizeIban(recipient) }
          : { email: recipient.trim().toLowerCase() };
        // Custom recipient name flows into the description (#10).
        const description = desc || (recipientName.trim() ? `To ${recipientName.trim()}` : 'Transfer');
        const ok = await onTransfer(target, val, description, selWallet);
        if (!ok) return; // keep the form so the user can correct and retry (#11)
        setSent({ amount: val, currency: activeWallet?.currency || 'EUR', to: recipientName.trim() || target.email || target.iban || '' });
      } else {
        await onRequest(recipient, val, desc || 'Request');
      }
      setRecipient('');
      setRecipientName('');
      setAmt('');
      setDesc('');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Money</Text>
        <Text style={styles.subtitle}>Instant transfers & requests.</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabs}>
        <Tappable
          style={[styles.tab, mode === 'send' ? styles.tabActive : null]}
          onPress={() => setMode('send')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'send' }}
        >
          <Text style={[styles.tabText, mode === 'send' ? styles.tabTextActive : null]}>SEND MONEY</Text>
        </Tappable>
        <Tappable
          style={[styles.tab, mode === 'request' ? styles.tabActive : null]}
          onPress={() => setMode('request')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'request' }}
        >
          <Text style={[styles.tabText, mode === 'request' ? styles.tabTextActive : null]}>REQUEST MONEY</Text>
        </Tappable>
      </View>

      {/* A scanned payment request (#436): paid as that request, not as a transfer */}
      {scannedRequest && (
        <View style={[styles.card, styles.formCard]} accessibilityLabel="Scanned payment request">
          <View>
            <Text style={styles.label}>Payment request from {scannedRequest.payee}</Text>
            <Text style={styles.requestAmount}>{money(scannedRequest.amount, scannedRequest.currency)}</Text>
            <Text style={styles.requestText}>{scannedRequest.description}</Text>
          </View>
          <Tappable
            style={styles.submitBtn}
            onPress={payScanned}
            disabled={payingRequest}
            accessibilityRole="button"
            accessibilityState={{ disabled: payingRequest, busy: payingRequest }}
          >
            <Icon name="send" size={16} color={THEME.colors.onAccent} />
            <Text style={styles.submitText}>{payingRequest ? 'Paying…' : `Pay ${money(scannedRequest.amount, scannedRequest.currency)}`}</Text>
          </Tappable>
          <Tappable onPress={() => setScannedRequest(null)} accessibilityRole="button" disabled={payingRequest}>
            <Text style={styles.requestCancel}>Cancel</Text>
          </Tappable>
        </View>
      )}

      {/* Main card */}
      <View style={[styles.card, styles.formCard]}>
        {/* Source wallet (Send only) */}
        {mode === 'send' && (
          <View>
            <Text style={styles.label}>Source wallet</Text>
            <View style={styles.walletPicker}>
              {data.wallets.map(w => (
                <Tappable key={w.id} onPress={() => setSelWallet(w.id)} style={[
                  styles.walletOption,
                  selWallet === w.id ? styles.walletOptionActive : null
                ]} accessibilityRole="radio" accessibilityState={{ selected: selWallet === w.id }} accessibilityLabel={`Pay from ${walletLabel(w)}`}>
                  <Text style={[styles.walletName, selWallet === w.id ? styles.walletNameActive : null]}>{walletLabel(w)}</Text>
                  <Text style={styles.walletBal}>{money(w.balance, w.currency)}</Text>
                </Tappable>
              ))}
            </View>
          </View>
        )}

        {/* Saved payees as one-tap contact bubbles (#25, #129) */}
        {mode === 'send' && (beneficiaries?.length ?? 0) > 0 && (
          <View>
            <Text style={styles.label}>Saved payees</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 2 }}>
              {beneficiaries!.map(b => {
                const target = b.email || b.iban || '';
                const picked = !!target && recipient.trim().toLowerCase() === target.toLowerCase();
                return (
                  <PressableScale
                    key={b.id}
                    haptics={false}
                    onPress={() => { haptic.select(); setRecipient(target); setRecipientName(b.name); setFormError(''); }}
                    accessibilityLabel={`Send to ${b.name}`}
                    accessibilityState={{ selected: picked }}
                    innerStyle={styles.payee}
                  >
                    <View style={[styles.payeeRing, picked && styles.payeeRingOn]}>
                      <Avatar initials={initialsOf(b.name, target)} size={46} />
                    </View>
                    <Text style={[styles.payeeName, picked && { color: THEME.colors.accent }]} numberOfLines={1}>{b.name.split(' ')[0]}</Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Scan to pay (#43) */}
        {mode === 'send' && (
          <Tappable
            onPress={() => setScanOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Scan a payment QR code"
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: THEME.radius.regular, backgroundColor: THEME.colors.accentSoft, borderWidth: 1, borderColor: THEME.colors.accentLine }}
          >
            <Icon name="qr" size={16} color={THEME.colors.accent} />
            <Text style={{ color: THEME.colors.accent, fontWeight: '700', fontSize: 14 }}>Scan QR to pay</Text>
          </Tappable>
        )}

        {/* Recipient */}
        <View>
          <Text style={styles.label}>{mode === 'send' ? 'Recipient email or IBAN' : 'Payer email'}</Text>
          <View style={styles.inputWrapper}>
            <Icon name="user" size={16} color={THEME.colors.text3} style={styles.inputIcon} />
            <TextInput
              style={[styles.input, { paddingLeft: 42 }]}
              value={recipient}
              onChangeText={v => { setRecipient(v); if (formError) setFormError(''); }}
              placeholder={mode === 'send' ? 'name@email.com or BE89 …' : 'name@email.com'}
              placeholderTextColor={THEME.colors.text3}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
            />
          </View>
        </View>

        {/* Custom recipient name → description (#10) */}
        {mode === 'send' && (
          <View>
            <Text style={styles.label}>Recipient name (optional)</Text>
            <TextInput
              style={styles.input}
              value={recipientName}
              onChangeText={setRecipientName}
              placeholder="Shown in the transaction description"
              placeholderTextColor={THEME.colors.text3}
            />
          </View>
        )}

        {/* Amount */}
        <View>
          <Text style={styles.label}>Amount</Text>
          <TextInput
            style={styles.amountInput}
            value={amt}
            onChangeText={v => setAmt(sanitizeAmountInput(v))}
            placeholder="0.00"
            placeholderTextColor={THEME.colors.text3}
            keyboardType="decimal-pad"
          />
          {/* Quick amounts (#129) */}
          <View style={styles.quickRow}>
            {QUICK_AMOUNTS.map(q => {
              const on = parseFloat(amt) === q;
              return (
                <Tappable
                  key={q}
                  haptics={false}
                  onPress={() => { haptic.select(); setAmt(String(q)); if (formError) setFormError(''); }}
                  style={[styles.quickChip, on && styles.quickChipOn]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`Amount ${q} euro`}
                >
                  <Text style={[styles.quickText, on && styles.quickTextOn]}>€{q}</Text>
                </Tappable>
              );
            })}
          </View>
        </View>

        {/* Reference/Description */}
        <View>
          <Text style={styles.label}>Description (optional)</Text>
          <TextInput
            style={styles.input}
            value={desc}
            onChangeText={setDesc}
            placeholder="Rent split, dinner, etc."
            placeholderTextColor={THEME.colors.text3}
          />
        </View>

        {/* Inline form error (#9/#11) */}
        {formError !== '' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} accessibilityLiveRegion="polite">
            <Icon name="alertTriangle" size={14} color={THEME.colors.neg} />
            <Text style={{ color: THEME.colors.neg, fontSize: 13, flex: 1 }}>{formError}</Text>
          </View>
        )}

        {/* Receive via QR (#43): EPC code others can scan to pay you */}
        {mode === 'request' && data.wallets[0] && (
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <Text style={styles.label}>Or let them scan your QR</Text>
            <View style={{ backgroundColor: '#ffffff', padding: 14, borderRadius: THEME.radius.lg }}>
              <QRCode
                size={170}
                value={buildEpcQr({
                  name: `${data.user.firstName} ${data.user.lastName}`,
                  iban: data.wallets[0].iban,
                  amount: parseFloat(amt) > 0 ? parseFloat(amt) : undefined,
                  description: desc || undefined,
                })}
              />
            </View>
            <Text style={{ color: THEME.colors.text3, fontSize: 12, textAlign: 'center' }}>
              SEPA QR for {data.wallets[0].iban}{parseFloat(amt) > 0 ? ` · ${money(parseFloat(amt))}` : ''}
            </Text>
          </View>
        )}

        {/* Submit button */}
        <Tappable
          style={[styles.submitBtn, loading && { opacity: 0.7 }]}
          onPress={submit}
          disabled={loading}
          accessibilityRole="button"
          accessibilityState={{ disabled: loading, busy: loading }}
        >
          <Icon name="send" size={16} color={THEME.colors.onAccent} />
          <Text style={styles.submitText}>
            {loading ? 'Processing…' : mode === 'send' ? `Send ${amt ? money(parseFloat(amt)) : 'Funds'}` : 'Send Request'}
          </Text>
        </Tappable>
      </View>

      <QrScanSheet
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onScanned={p => { void onScanned(p); }}
      />
      <SuccessOverlay
        open={!!sent}
        title="Money sent"
        amount={sent?.amount ?? 0}
        currency={sent?.currency}
        detail={sent?.to ? `to ${sent.to}` : undefined}
        onDone={() => setSent(null)}
      />
    </ScrollView>
  );
}

const styles = themedSheet(() => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.bg,
  },
  content: {
    padding: 16,
    gap: 16,
    paddingBottom: 88,
  },
  header: {
    paddingBottom: 4,
  },
  title: {
    ...THEME.type.title,
    color: THEME.colors.text,
  },
  subtitle: {
    ...THEME.type.caption,
    color: THEME.colors.text3,
    marginTop: 2,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: THEME.colors.surface,
    borderColor: THEME.colors.line,
    borderWidth: 1,
    borderRadius: THEME.radius.regular,
    padding: 3,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: THEME.radius.sm,
  },
  tabActive: {
    backgroundColor: THEME.colors.surface2,
    borderColor: THEME.colors.line,
    borderWidth: 0.5,
  },
  tabText: {
    fontSize: 10.5,
    fontWeight: 'bold',
    color: THEME.colors.text3,
    letterSpacing: 1.2,
  },
  tabTextActive: {
    color: THEME.colors.accent,
  },
  card: {
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.radius.lg,
    borderWidth: 1,
    borderColor: THEME.colors.line,
  },
  formCard: {
    padding: 20,
    gap: 18,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.text2,
    marginBottom: 8,
  },
  walletPicker: {
    flexDirection: 'row',
    gap: 10,
  },
  walletOption: {
    flex: 1,
    backgroundColor: THEME.colors.surface2,
    borderRadius: THEME.radius.regular,
    padding: 12,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    gap: 4,
  },
  walletOptionActive: {
    borderColor: THEME.colors.accentLine,
    backgroundColor: THEME.colors.accentSoft,
  },
  walletName: {
    fontSize: 13,
    fontWeight: '600',
    color: THEME.colors.text2,
  },
  walletNameActive: {
    color: THEME.colors.accent,
  },
  walletBal: {
    fontSize: 15,
    fontWeight: 'bold',
    color: THEME.colors.text,
  },
  inputWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  inputIcon: {
    position: 'absolute',
    left: 14,
    zIndex: 1,
  },
  input: {
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 12,
    paddingHorizontal: 16,
    color: THEME.colors.text,
    fontSize: 15,
  },
  payee: { alignItems: 'center', width: 60, gap: 6 },
  payeeRing: { padding: 2, borderRadius: 27, borderWidth: 2, borderColor: 'transparent' },
  payeeRingOn: { borderColor: THEME.colors.accent },
  payeeName: { fontSize: 12, fontWeight: '600', color: THEME.colors.text2, maxWidth: 60 },
  quickRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  quickChip: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: THEME.radius.pill,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    backgroundColor: THEME.colors.surface2,
  },
  quickChipOn: { borderColor: THEME.colors.accentLine, backgroundColor: THEME.colors.accentSoft },
  quickText: { fontSize: 14, fontWeight: '700', color: THEME.colors.text2 },
  quickTextOn: { color: THEME.colors.accent },
  amountInput: {
    backgroundColor: THEME.colors.surface2,
    borderWidth: 1,
    borderColor: THEME.colors.line,
    borderRadius: THEME.radius.regular,
    paddingVertical: 14,
    color: THEME.colors.text,
    fontSize: 24,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  submitBtn: {
    backgroundColor: THEME.colors.accent,
    borderRadius: THEME.radius.regular,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  submitText: {
    color: THEME.colors.onAccent,
    fontSize: 15,
    fontWeight: 'bold',
  },
  requestAmount: {
    fontSize: 28,
    fontWeight: '700',
    color: THEME.colors.text,
  },
  requestText: {
    fontSize: 14,
    color: THEME.colors.text2,
    marginTop: 4,
  },
  requestCancel: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.text2,
    textAlign: 'center',
  },
}));
