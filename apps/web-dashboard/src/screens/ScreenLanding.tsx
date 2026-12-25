// FinVault's marketing site (#165). Everything it claims must be true of the
// shipped app: no certifications, licences, user counts or ratings we don't
// have. The live demo next to the hero runs on made-up data (src/demo).

import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { FVLogo } from '../components/Shell';
import { DemoFrame } from '../demo/DemoApp';
import type { ThemeConfig } from '../theme';

/** Download links come from the build (see README → Web): unset = no button. */
const ANDROID_URL = (import.meta.env.VITE_ANDROID_APK_URL as string | undefined) || '';
const IPHONE_URL = (import.meta.env.VITE_IPHONE_BETA_URL as string | undefined) || '';

function useReveal(threshold = 0.1) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) { setVisible(true); obs.disconnect(); } },
      { threshold, rootMargin: '0px 0px -32px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [threshold]);
  return { ref, visible };
}

function useViewport() {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

const FEATURES = [
  { icon: 'send', hue: 158, title: 'Send in seconds', body: 'Pay anyone by IBAN or email address. Saved payees, recent amounts and a clear review screen before anything leaves your account.' },
  { icon: 'qr', hue: 230, title: 'Scan to pay', body: 'Point your camera at a SEPA payment QR code on an invoice and the form fills itself in: name, IBAN, amount and reference.' },
  { icon: 'targetRing', hue: 28, title: 'Savings goals', body: 'Put money aside for a trip or a rainy day and watch each goal fill up. Your goals live inside your savings account.' },
  { icon: 'repeat', hue: 300, title: 'Standing orders', body: 'Rent, pocket money or a monthly transfer to savings: set the date once and FinVault pays it for you, on time.' },
  { icon: 'chart', hue: 200, title: 'See where it goes', body: 'Spending is sorted into categories automatically, with this month next to the last six so trends jump out.' },
  { icon: 'card', hue: 320, title: 'Card controls', body: 'Freeze a card the moment it goes missing, set a monthly limit, or make a virtual card just for online shopping.' },
];

const SAFETY = [
  { icon: 'user', title: 'Name check before you pay', body: 'FinVault compares the name you typed with the account holder and warns you about a mismatch, before the money moves.' },
  { icon: 'lock', title: 'Hold to send', body: 'Payments go out with a deliberate press and hold, so a stray tap never sends money.' },
  { icon: 'shield', title: 'Face ID and fingerprint', body: 'Sign in with your face or fingerprint. The key stays on your phone, tied to its secure hardware.' },
  { icon: 'eyeOff', title: 'Privacy mode', body: 'One tap hides every amount on screen. Handy on the train, at the till, or when someone looks over your shoulder.' },
];

const STEPS = [
  { step: '01', title: 'Get the app', body: 'Install FinVault on your Android phone or join the iPhone beta.' },
  { step: '02', title: 'Open your account', body: 'Sign up with your email address and you get a Belgian IBAN straight away.' },
  { step: '03', title: 'Bank from your phone', body: 'Pay, save and keep an eye on your spending. Balances update live, the moment money moves.' },
];

const FAQ = [
  { q: 'Is the demo my real account?', a: 'No. The demo on this page runs entirely in your browser on made-up data for a pretend customer. Nothing you do there is sent anywhere, and a reload starts it over.' },
  { q: 'Which phones does FinVault run on?', a: 'Android phones, and iPhones through Apple\'s TestFlight beta programme. There is no separate web banking: your account lives in the app.' },
  { q: 'What does it cost?', a: 'The Standard plan is free: up to 3 cards, 1.5% on savings and €1,000 of fee-free currency exchange a month. Metal (€9.99 a month) raises that to 6 cards, 2.5% and €5,000, with the metal card design. Metal+ (€16.99 a month) gives 12 cards, 3% on savings, no exchange fees and the gold design. You can switch plans, or go back to Standard, in the app.' },
  { q: 'Is FinVault a bank?', a: 'FinVault is in beta and is not a licensed bank. Don\'t keep money in it that you can\'t do without.' },
];

const pad = '0 clamp(20px, 5vw, 80px)';

export function ScreenLanding({ theme, setTheme }: { theme: ThemeConfig; setTheme: (t: ThemeConfig) => void }) {
  const { w, h } = useViewport();
  const wide = w >= 980;
  const featReveal = useReveal(0.06);
  const safeReveal = useReveal(0.08);
  const howReveal = useReveal(0.08);
  const dlReveal = useReveal(0.08);

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div style={{ minHeight: '100dvh', overflowX: 'hidden', background: 'var(--bg)', color: 'var(--text)', fontFamily: 'var(--font-body)' }}>

      {/* ── Nav ─────────────────────────────────────────────────────── */}
      <header style={{
        position: 'sticky', top: 0, zIndex: 100, display: 'flex', alignItems: 'center', gap: 8,
        padding: pad, height: 64,
        background: 'color-mix(in oklab, var(--bg) 84%, transparent)',
        backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
        borderBottom: '1px solid var(--line)',
      }}>
        <FVLogo size={28} />
        <div style={{ flex: 1 }} />
        {w >= 720 && (
          <nav aria-label="Sections" style={{ display: 'flex', gap: 4 }}>
            {[['features', 'Features'], ['safety', 'Safety'], ['download', 'Download'], ['faq', 'FAQ']].map(([id, label]) => (
              <button key={id} className="btn btn-quiet" onClick={() => scrollTo(id)} style={{ fontSize: '0.9rem', padding: '9px 14px' }}>{label}</button>
            ))}
          </nav>
        )}
        <button className="btn btn-primary" onClick={() => scrollTo('download')} style={{ fontSize: '0.9rem', padding: '10px 20px' }}>
          Get the app
        </button>
      </header>

      {/* ── Hero + live demo ───────────────────────────────────────── */}
      <section id="demo" style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: 'clamp(32px, 6vw, 96px)', padding: `clamp(40px, 7vh, 80px) clamp(20px, 5vw, 80px)`,
        flexWrap: wide ? 'nowrap' : 'wrap', position: 'relative', overflow: 'hidden',
      }}>
        <div aria-hidden style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: 'radial-gradient(ellipse 55% 65% at 85% 15%, var(--accent-soft) 0%, transparent 60%), radial-gradient(ellipse 40% 40% at 8% 85%, oklch(0.56 0.15 265 / 0.07) 0%, transparent 65%)',
        }} />

        <div style={{ flex: '1 1 440px', maxWidth: 560, zIndex: 1 }}>
          <div className="chip chip-accent rise" style={{ display: 'inline-flex', marginBottom: 24, gap: 6 }}>
            <Icon name="sparkle" size={12} /> Now in beta on Android and iPhone
          </div>
          <h1 className="display rise rise-d1" style={{ fontSize: 'clamp(2.3rem, 4.6vw, 4rem)', fontWeight: 800, lineHeight: 1.04, letterSpacing: '-0.04em', marginBottom: 22 }}>
            Your money,<br /><span style={{ color: 'var(--accent-ink)' }}>calm and in view.</span>
          </h1>
          <p className="rise rise-d2" style={{ fontSize: 'clamp(1rem, 1.4vw, 1.12rem)', color: 'var(--text-2)', lineHeight: 1.7, maxWidth: 480, marginBottom: 34 }}>
            FinVault is a mobile bank account that shows you what's happening with your money, and checks with you before anything goes wrong.
            {wide ? ' Try it right here: the phone on the right is the real app, running on a pretend account.' : ' Try the real app right here in your browser, on a pretend account.'}
          </p>
          <div className="rise rise-d3" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 28 }}>
            {wide ? (
              <button className="btn btn-primary" onClick={() => scrollTo('download')} style={{ fontSize: '1rem', padding: '14px 28px', gap: 10 }}>
                Get the app <Icon name="arrowRight" size={18} />
              </button>
            ) : (
              <Link to="/demo" className="btn btn-primary" style={{ fontSize: '1rem', padding: '14px 28px', gap: 10, textDecoration: 'none' }}>
                Try the demo <Icon name="arrowRight" size={18} />
              </Link>
            )}
            <button className="btn btn-ghost" onClick={() => scrollTo('features')} style={{ fontSize: '1rem', padding: '14px 24px' }}>
              See what it does
            </button>
          </div>
          <div className="rise rise-d4" style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
            {['Free Standard plan', 'Belgian IBAN', 'Name check on every payment'].map(t => (
              <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.85rem', color: 'var(--text-2)' }}>
                <span style={{ width: 20, height: 20, borderRadius: '50%', background: 'var(--accent-soft)', border: '1px solid var(--accent-line)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon name="check" size={11} style={{ color: 'var(--accent-ink)' }} />
                </span>
                {t}
              </span>
            ))}
          </div>
        </div>

        {wide && (
          <div className="rise rise-d2" style={{ zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
            <DemoFrame theme={theme} setTheme={setTheme} maxHeight={Math.max(540, Math.min(780, h - 230))} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.82rem', color: 'var(--text-3)' }}>
              <span className="chip" style={{ padding: '3px 10px', fontSize: '0.74rem' }}>Live demo</span>
              Made-up data · nothing leaves your browser ·{' '}
              <Link to="/demo" style={{ color: 'var(--accent-ink)', fontWeight: 600 }}>full screen</Link>
            </div>
          </div>
        )}
      </section>

      {/* ── Features ──────────────────────────────────────────────── */}
      <section id="features" ref={featReveal.ref} style={{ padding: `72px clamp(20px, 5vw, 80px)`, scrollMarginTop: 64 }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>Everyday banking</div>
          <h2 className="display" style={{ fontSize: 'clamp(1.7rem, 3vw, 2.5rem)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 40, maxWidth: 640 }}>
            Everything you do with money, in one app.
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 'var(--gap)' }}>
            {FEATURES.map((f, i) => (
              <div key={f.title} className="card card-lift" style={{
                padding: 'var(--pad-lg)', display: 'flex', flexDirection: 'column', gap: 12,
                opacity: featReveal.visible ? 1 : 0, transform: featReveal.visible ? 'none' : 'translateY(18px)',
                transition: `opacity .5s ${i * 60}ms, transform .5s cubic-bezier(.22,.9,.3,1) ${i * 60}ms`,
              }}>
                <span style={{ width: 44, height: 44, borderRadius: 'var(--r)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: `oklch(var(--cat-l, 0.68) 0.13 ${f.hue} / var(--cat-soft-a, 0.16))`, color: `oklch(var(--cat-l, 0.68) 0.13 ${f.hue})` }}>
                  <Icon name={f.icon} size={21} />
                </span>
                <div className="display" style={{ fontWeight: 700, fontSize: '1.08rem' }}>{f.title}</div>
                <p style={{ color: 'var(--text-2)', fontSize: '0.92rem', lineHeight: 1.65 }}>{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Safety ────────────────────────────────────────────────── */}
      <section id="safety" ref={safeReveal.ref} style={{ padding: `72px clamp(20px, 5vw, 80px)`, background: 'var(--surface)', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', scrollMarginTop: 64 }}>
        <div style={{ maxWidth: 1120, margin: '0 auto', display: 'grid', gridTemplateColumns: wide ? '1fr 1.4fr' : '1fr', gap: 'clamp(28px, 5vw, 72px)', alignItems: 'start' }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 10 }}>Safety</div>
            <h2 className="display" style={{ fontSize: 'clamp(1.7rem, 3vw, 2.5rem)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 16 }}>
              Checks that catch mistakes before they cost you.
            </h2>
            <p style={{ color: 'var(--text-2)', lineHeight: 1.7 }}>
              Most payment fraud works by getting you to send money to the wrong person. FinVault slows down the one moment that matters, the moment you pay, and stays out of the way the rest of the time.
            </p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: w >= 640 ? '1fr 1fr' : '1fr', gap: 'var(--gap)' }}>
            {SAFETY.map((s, i) => (
              <div key={s.title} style={{
                display: 'flex', gap: 14, alignItems: 'flex-start',
                opacity: safeReveal.visible ? 1 : 0, transform: safeReveal.visible ? 'none' : 'translateY(14px)',
                transition: `opacity .5s ${i * 70}ms, transform .5s cubic-bezier(.22,.9,.3,1) ${i * 70}ms`,
              }}>
                <span style={{ width: 40, height: 40, borderRadius: 'var(--r-sm)', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--accent-soft)', color: 'var(--accent-ink)', border: '1px solid var(--accent-line)' }}>
                  <Icon name={s.icon} size={19} />
                </span>
                <div>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>{s.title}</div>
                  <p style={{ color: 'var(--text-2)', fontSize: '0.9rem', lineHeight: 1.6 }}>{s.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ──────────────────────────────────────────── */}
      <section ref={howReveal.ref} style={{ padding: `72px clamp(20px, 5vw, 80px)` }}>
        <div style={{ maxWidth: 1120, margin: '0 auto' }}>
          <div className="eyebrow" style={{ marginBottom: 10 }}>Getting started</div>
          <h2 className="display" style={{ fontSize: 'clamp(1.7rem, 3vw, 2.5rem)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 40 }}>
            Up and running in three steps.
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 'var(--gap-lg)' }}>
            {STEPS.map((s, i) => (
              <div key={s.step} style={{
                borderTop: '2px solid var(--accent-line)', paddingTop: 18,
                opacity: howReveal.visible ? 1 : 0, transform: howReveal.visible ? 'none' : 'translateY(14px)',
                transition: `opacity .5s ${i * 90}ms, transform .5s cubic-bezier(.22,.9,.3,1) ${i * 90}ms`,
              }}>
                <div className="num" style={{ color: 'var(--accent-ink)', fontWeight: 800, marginBottom: 8 }}>{s.step}</div>
                <div className="display" style={{ fontWeight: 700, fontSize: '1.15rem', marginBottom: 6 }}>{s.title}</div>
                <p style={{ color: 'var(--text-2)', lineHeight: 1.65, fontSize: '0.94rem' }}>{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Download ──────────────────────────────────────────────── */}
      <section id="download" ref={dlReveal.ref} style={{ padding: `24px clamp(20px, 5vw, 80px) 72px`, scrollMarginTop: 64 }}>
        <div className="card" style={{
          maxWidth: 1120, margin: '0 auto', padding: 'clamp(28px, 5vw, 56px)', position: 'relative', overflow: 'hidden',
          background: 'linear-gradient(145deg, var(--accent-soft), color-mix(in oklab, var(--surface) 80%, var(--accent-soft)))',
          border: '1px solid var(--accent-line)',
          opacity: dlReveal.visible ? 1 : 0, transform: dlReveal.visible ? 'none' : 'translateY(18px)',
          transition: 'opacity .55s, transform .55s cubic-bezier(.22,.9,.3,1)',
        }}>
          <h2 className="display" style={{ fontSize: 'clamp(1.7rem, 3vw, 2.4rem)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 12 }}>
            Get FinVault on your phone.
          </h2>
          <p style={{ color: 'var(--text-2)', lineHeight: 1.7, maxWidth: 560, marginBottom: 28 }}>
            FinVault is a mobile app. Pick your phone below. The beta is free, and you can leave it whenever you like.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: w >= 720 ? '1fr 1fr' : '1fr', gap: 'var(--gap)' }}>
            <DownloadCard
              icon="download" title="Android"
              body="Download the app straight to your phone. Android asks once whether to allow installs from your browser: say yes."
              href={ANDROID_URL} cta="Download for Android"
              fallback="The Android download link is shared with beta testers. Ask the FinVault team for it."
            />
            <DownloadCard
              icon="sparkle" title="iPhone"
              body="Join the beta through Apple's free TestFlight app. You get an invite, install TestFlight, then FinVault."
              href={IPHONE_URL} cta="Join the iPhone beta"
              fallback="iPhone testers join by invite for now. Ask the FinVault team to add your Apple ID."
            />
          </div>
        </div>
      </section>

      {/* ── FAQ ───────────────────────────────────────────────────── */}
      <section id="faq" style={{ padding: `0 clamp(20px, 5vw, 80px) 80px`, scrollMarginTop: 64 }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <h2 className="display" style={{ fontSize: 'clamp(1.5rem, 2.6vw, 2rem)', fontWeight: 800, letterSpacing: '-0.03em', marginBottom: 20 }}>Questions</h2>
          {FAQ.map(f => (
            <details key={f.q} style={{ borderBottom: '1px solid var(--line)', padding: '16px 2px' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 700, listStyle: 'revert' }}>{f.q}</summary>
              <p style={{ color: 'var(--text-2)', lineHeight: 1.7, marginTop: 10 }}>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <footer style={{ borderTop: '1px solid var(--line)', padding: `28px clamp(20px, 5vw, 80px)`, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', color: 'var(--text-3)', fontSize: '0.84rem' }}>
        <FVLogo size={22} />
        <span>FinVault is in beta and is not a licensed bank.</span>
        <div style={{ flex: 1 }} />
        <Link to="/demo" style={{ color: 'var(--text-2)' }}>Open the demo</Link>
      </footer>
    </div>
  );
}

function DownloadCard({ icon, title, body, href, cta, fallback }: { icon: string; title: string; body: string; href: string; cta: string; fallback: string }) {
  return (
    <div className="card" style={{ padding: 'var(--pad-lg)', display: 'flex', flexDirection: 'column', gap: 12, background: 'var(--surface)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Icon name={icon} size={20} style={{ color: 'var(--accent-ink)' }} />
        <span className="display" style={{ fontWeight: 700, fontSize: '1.15rem' }}>{title}</span>
      </div>
      <p style={{ color: 'var(--text-2)', fontSize: '0.92rem', lineHeight: 1.6, flex: 1 }}>{body}</p>
      {href ? (
        <a className="btn btn-primary" href={href} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', justifyContent: 'center' }}>
          {cta} <Icon name="arrowUpRight" size={16} />
        </a>
      ) : (
        <p style={{ fontSize: '0.86rem', color: 'var(--text-3)', borderTop: '1px solid var(--line)', paddingTop: 12 }}>{fallback}</p>
      )}
    </div>
  );
}
