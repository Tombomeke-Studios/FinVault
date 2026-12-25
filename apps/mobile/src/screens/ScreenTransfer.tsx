import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TextInput, ScrollView } from 'react-native';
import { Icon } from '../components/Icon';
import { money, Avatar, ScreenHeader, walletColor, walletIcon } from '../components/UI';
import { HoldToConfirm, PressableScale, Tappable } from '../components/Motion';
import { SlidingPill } from '../components/Moments';
import { MobileSheet } from '../components/MobileExtras';
import { payeeVerdict, type PayeeCheck } from '../lib/payee';
import { initialsOf } from '../lib/accounts';
import { haptic } from '../haptics';
import QRCode from 'react-native-qrcode-svg';
import { classifyRecipient, isEmail, normalizeIban, sanitizeAmountInput } from '../lib/validate';
import { buildEpcQr, type EpcPayment } from '../lib/epc';
import { QrScanSheet } from '../components/QrScanSheet';
import { SuccessOverlay } from '../components/SuccessOverlay';
import { THEME, themedSheet, tint } from '../theme';
import type { AppData, Beneficiary } from '../../App';
import { walletLabel } from '../lib/wallets';

interface TransferProps {
  /** Which tab opens first; Home's "Request" opens on Request (#144). */
  initialMode?: 'send' | 'request';
  /** Opens the QR scanner right away: Home's Scan (#153). */
  openScanner?: boolean;
  /** Set when Send was opened as a page: from an account, a person or a past payment. */
  onBack?: () => void;
  prefill?: { walletId?: string; recipient?: string; name?: string; amount?: number; description?: string };
  data: AppData;
  beneficiaries?: Beneficiary[];
  onTransfer: (target: { email?: string; iban?: string }, amt: number, desc: string, walletId: string, name?: string) => Promise<boolean>;
  onRequest: (email: string, amt: number, desc: string) => Promise<boolean>;
  /**
   * A scanned QR's creditor reference → the open payment request it pays (#436),
   * e.g. a NexusInfra top-up. Null when it names none; the scan then fills the
   * form as an ordinary transfer.
   */
  lookupReference?: (reference: string) => Promise<ReferenceRequest | null>;
  /** Pays that request; true when the money moved. */
  payReference?: (reference: string, amount: number) => Promise<boolean>;
  /** Verification of Payee (#141): null when the check could not be made. */
  checkPayee?: (target: { email?: string; iban?: string }, name: string) => Promise<PayeeCheck | null>;
}

/** The transfer waiting on the review sheet (#141). */
interface PendingTransfer {
  target: { email?: string; iban?: string };
  amount: number;
  currency: string;
  walletId: string;
  walletName: string;
  description: string;
  name: string;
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

export function ScreenTransfer({ initialMode = 'send', openScanner = false, onBack, prefill, data, beneficiaries, onTransfer, onRequest, lookupReference, payReference, checkPayee }: TransferProps) {
  const [mode, setMode] = useState<'send' | 'request'>(initialMode);
  const [recipient, setRecipient] = useState(prefill?.recipient ?? '');
  const [recipientName, setRecipientName] = useState(prefill?.name ?? '');
  const [amt, setAmt] = useState(prefill?.amount ? prefill.amount.toFixed(2) : '');
  const [desc, setDesc] = useState(prefill?.description ?? '');
  // Payments leave in euro; other currencies go through Exchange first.
  const sources = data.wallets.filter(w => w.currency === 'EUR');
  const [selWallet, setSelWallet] = useState(prefill?.walletId ?? '');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  // After the page has slid in: iOS drops a modal opened mid-transition.
  useEffect(() => {
    if (!openScanner) return;
    const t = setTimeout(() => setScanOpen(true), 380);
    return () => clearTimeout(t);
  }, []);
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

  const activeWallet = sources.find(w => w.id === selWallet) || sources[0];
  // The payoff screen after money actually left the account (#125).
  const [sent, setSent] = useState<{ amount: number; currency: string; to: string } | null>(null);

  // Review before money leaves (#141): the send button opens this sheet, the
  // payee name check runs while it is open, and only holding the button sends.
  const [review, setReview] = useState<PendingTransfer | null>(null);
  const [check, setCheck] = useState<PayeeCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const checkId = useRef(0);

  const runCheck = (target: PendingTransfer['target'], name: string) => {
    const id = ++checkId.current;
    setCheck(null);
    if (!name.trim() || !checkPayee) { setChecking(false); return; }
    setChecking(true);
    checkPayee(target, name.trim())
      .catch(() => null)
      .then(r => { if (id === checkId.current) { setCheck(r); setChecking(false); } });
  };

  const openReview = (p: PendingTransfer) => {
    setReview(p);
    runCheck(p.target, p.name);
  };

  const acceptHolderName = (holder: string) => {
    if (!review) return;
    haptic.select();
    setRecipientName(holder);
    const description = desc || `To ${holder}`;
    const next = { ...review, name: holder, description };
    setReview(next);
    runCheck(next.target, holder);
  };

  const closeReview = () => { checkId.current++; setReview(null); setChecking(false); };

  const confirmSend = async () => {
    if (!review || loading) return;
    setLoading(true);
    try {
      const ok = await onTransfer(review.target, review.amount, review.description, review.walletId, review.name);
      if (!ok) { closeReview(); return; } // App toasted why; the form stays to correct and retry (#11)
      closeReview();
      setSent({ amount: review.amount, currency: review.currency, to: review.name || review.target.email || review.target.iban || '' });
      setRecipient('');
      setRecipientName('');
      setAmt('');
      setDesc('');
    } finally {
      setLoading(false);
    }
  };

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
        openReview({
          target,
          amount: val,
          currency: activeWallet?.currency || 'EUR',
          walletId: activeWallet?.id || selWallet,
          walletName: activeWallet ? walletLabel(activeWallet) : 'Account',
          description,
          name: recipientName.trim(),
        });
        return; // the review sheet sends (#141)
      } else {
        if (!(await onRequest(recipient.trim(), val, desc || 'Request'))) return; // the form stays to retry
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
      <ScreenHeader title={mode === 'send' ? 'Send money' : 'Request money'} onBack={onBack} flush />

      {/* Tabs */}
      <View style={styles.tabs}>
        <View style={styles.tabTrack}><SlidingPill index={mode === 'send' ? 0 : 1} count={2} style={styles.tabActive} /></View>
        <Tappable
          style={styles.tab}
          onPress={() => setMode('send')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'send' }}
        >
          <Text style={[styles.tabText, mode === 'send' ? styles.tabTextActive : null]}>Send</Text>
        </Tappable>
        <Tappable
          style={styles.tab}
          onPress={() => setMode('request')}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === 'request' }}
        >
          <Text style={[styles.tabText, mode === 'request' ? styles.tabTextActive : null]}>Request</Text>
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
            <Text style={styles.label}>From</Text>
            {/* Scrolls past the card's padding, so three accounts never squeeze their amounts. */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20 }} contentContainerStyle={{ gap: 10, paddingHorizontal: 20 }}>
              {sources.map(w => {
                const on = activeWallet?.id === w.id;
                return (
                  <Tappable key={w.id} haptics={false} onPress={() => { haptic.select(); setSelWallet(w.id); }} style={[styles.walletOption, on && styles.walletOptionActive]}
                    accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`Pay from ${walletLabel(w)}, ${money(w.balance, w.currency)}`}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Icon name={walletIcon(w.type)} size={14} color={walletColor(w.type)} />
                      <Text style={[styles.walletName, on && styles.walletNameActive]} numberOfLines={1}>{walletLabel(w)}</Text>
                    </View>
                    <Text style={styles.walletBal} numberOfLines={1}>{money(w.balance, w.currency)}</Text>
                  </Tappable>
                );
              })}
            </ScrollView>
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
            <Icon name="scan" size={16} color={THEME.colors.accent} />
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
            <Text style={styles.label}>Account holder name</Text>
            <TextInput
              style={styles.input}
              value={recipientName}
              onChangeText={setRecipientName}
              autoCapitalize="words"
              autoComplete="name"
              placeholder="Checked against the account before you send"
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
        {mode === 'request' && sources[0] && (
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 6 }}>
            <Text style={styles.label}>Or let them scan your QR</Text>
            <View style={{ backgroundColor: '#ffffff', padding: 14, borderRadius: THEME.radius.lg }}>
              <QRCode
                size={170}
                value={buildEpcQr({
                  name: `${data.user.firstName} ${data.user.lastName}`,
                  iban: sources[0].iban,
                  amount: parseFloat(amt) > 0 ? parseFloat(amt) : undefined,
                  description: desc || undefined,
                })}
              />
            </View>
            <Text style={{ color: THEME.colors.text3, fontSize: 12, textAlign: 'center' }}>
              SEPA QR for {sources[0].iban}{parseFloat(amt) > 0 ? ` · ${money(parseFloat(amt))}` : ''}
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
            {loading ? 'Processing…' : mode === 'send' ? `Review ${amt ? money(parseFloat(amt)) : 'transfer'}` : `Request ${amt ? money(parseFloat(amt)) : 'money'}`}
          </Text>
        </Tappable>
      </View>

      <MobileSheet open={!!review} onClose={closeReview} title="Review transfer">
        {review && (() => {
          const verdict = payeeVerdict(check, review.name, checking);
          const toneColor = verdict.tone === 'ok' ? THEME.colors.pos
            : verdict.tone === 'warn' ? THEME.colors.warn
            : verdict.tone === 'bad' ? THEME.colors.neg : THEME.colors.text3;
          const toneIcon = verdict.tone === 'ok' ? 'check' : verdict.tone === 'muted' ? 'shield' : 'alertTriangle';
          const rows: [string, string][] = [
            ['From', review.walletName],
            ['To', review.target.email || review.target.iban || ''],
            ['Description', review.description],
            ['Fee', 'Free'],
            ['Arrives', 'Instantly'],
          ];
          return (
            <View style={{ gap: 16 }}>
              <View style={{ alignItems: 'center', gap: 4 }}>
                <Text style={styles.reviewAmount}>{money(review.amount, review.currency)}</Text>
                <Text style={styles.requestText}>to {review.name || review.target.email || review.target.iban}</Text>
              </View>

              <View
                style={[styles.verdict, { borderColor: tint(toneColor, 0.4), backgroundColor: tint(toneColor, 0.12) }]}
                accessibilityLiveRegion="polite"
                accessible
                accessibilityLabel={`${verdict.title}. ${verdict.body}`}
              >
                <Icon name={toneIcon} size={18} color={toneColor} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.verdictTitle, { color: toneColor }]}>{verdict.title}</Text>
                  <Text style={styles.verdictBody}>{verdict.body}</Text>
                  {verdict.suggestion && (
                    <Tappable onPress={() => acceptHolderName(verdict.suggestion!)} accessibilityRole="button" style={{ marginTop: 6, alignSelf: 'flex-start' }}>
                      <Text style={[styles.verdictTitle, { color: THEME.colors.accent }]}>Use "{verdict.suggestion}"</Text>
                    </Tappable>
                  )}
                </View>
              </View>

              <View style={styles.reviewRows}>
                {rows.map(([k, v]) => (
                  <View key={k} style={styles.reviewRow}>
                    <Text style={styles.reviewKey}>{k}</Text>
                    <Text style={styles.reviewVal} numberOfLines={1}>{v}</Text>
                  </View>
                ))}
              </View>

              <HoldToConfirm
                label={loading ? 'Sending…' : verdict.tone === 'bad' ? 'Hold to send anyway' : `Hold to send ${money(review.amount, review.currency)}`}
                onConfirm={() => { void confirmSend(); }}
                disabled={loading}
              />
              <Tappable onPress={closeReview} accessibilityRole="button">
                <Text style={styles.requestCancel}>Edit transfer</Text>
              </Tappable>
            </View>
          );
        })()}
      </MobileSheet>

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
        onDone={() => { setSent(null); onBack?.(); }}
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
  // Inside the padding, so the pill lines up with the two halves.
  tabTrack: { position: 'absolute', top: 3, bottom: 3, left: 3, right: 3 },
  tabActive: {
    borderRadius: THEME.radius.sm,
    backgroundColor: THEME.colors.surface2,
    borderColor: THEME.colors.line,
    borderWidth: 0.5,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
    color: THEME.colors.text3,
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
  walletOption: {
    minWidth: 150,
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
  reviewAmount: { fontSize: 34, fontWeight: '800', color: THEME.colors.text, letterSpacing: -0.5 },
  verdict: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: THEME.radius.regular, borderWidth: 1 },
  verdictTitle: { fontSize: 14, fontWeight: '700' },
  verdictBody: { fontSize: 13, color: THEME.colors.text2, lineHeight: 18 },
  reviewRows: { backgroundColor: THEME.colors.surface2, borderRadius: THEME.radius.regular, paddingHorizontal: 14 },
  reviewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: THEME.colors.line },
  reviewKey: { fontSize: 13, color: THEME.colors.text3 },
  reviewVal: { fontSize: 13, fontWeight: '600', color: THEME.colors.text, flexShrink: 1, textAlign: 'right' },
  requestCancel: {
    fontSize: 14,
    fontWeight: '600',
    color: THEME.colors.text2,
    textAlign: 'center',
  },
}));
