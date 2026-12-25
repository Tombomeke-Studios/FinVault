
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { PrismaClient } from '../generated/prisma/index.js';
import { publishEvent, requireAuth, requireServiceSecret, extractTokenFromRequest, computeTransactionHash, consumeRabbitQueue, SERVICE_SECRET, planKey, perksFor, newCardProblem, cardLimitProblem } from 'shared';
import { runMonthlyInterest, type InterestDeps } from './interest.js';
import { validateSEPAXML } from './sepa-validator.js';
import { normalizeIban, isValidIbanFormat, generateBelgianIban } from './iban.js';
import { goalRefundAmount } from './goals.js';
import { holderName, newCardDetails } from './cards.js';
import { createWindowLimiter, payeeCheckResponse, savedPayeeName } from './payee.js';
import { convert, exchangedEur, fxProblem, fxQuote, POCKET_CURRENCIES, rateFor, rateTable } from './fx.js';
import { monthRange, spendByCategory, spendByWallet, type BudgetCategory } from './spend.js';
import { nextFutureRun } from './scheduled.js';
import { repairInvalidIbans, type IbanRepairClient } from './iban-repair.js';
import { Expo, type ExpoPushMessage } from 'expo-server-sdk';

const prisma = new PrismaClient();
const app = express();
const expo = new Expo();
const PORT = process.env.PORT || 8002;
const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:8000';
const ACCOUNT_SERVICE_URL = process.env.ACCOUNT_SERVICE_URL || 'http://localhost:8001';
const INVOICE_SERVICE_URL = process.env.INVOICE_SERVICE_URL || 'http://localhost:8003';

// Custom DRY wrapper for Event Hub publishing inside Docker/Local env
const publishWalletEvent = (event: any) => publishEvent('wallet-transaction-service', event, process.env.GATEWAY_URL);

async function sendPushNotification(userId: string, title: string, body: string) {
  try {
    const res = await fetch(`${ACCOUNT_SERVICE_URL}/users/push-token/${userId}`, {
      headers: { 'X-Service-Secret': SERVICE_SECRET }
    }).catch(() => null);
    if (!res || !res.ok) return;

    const { pushToken } = await res.json();
    if (!pushToken || !Expo.isExpoPushToken(pushToken)) return;

    await expo.sendPushNotificationsAsync([{ to: pushToken, sound: 'default', title, body }]);
    console.log(`[Push] Sent to ${userId}: ${title}`);
  } catch (err: any) {
    console.error(`[Push] Failed for ${userId}:`, err.message);
  }
}

// =============================================
// Security Middleware
// =============================================
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' })); // Prevent oversized payloads

// =============================================
// Idempotency Key Middleware
// =============================================
async function checkIdempotency(req: express.Request, res: express.Response): Promise<boolean> {
  const idempotencyKey = req.headers['x-idempotency-key'] as string;
  if (!idempotencyKey) return false; // No key = proceed normally

  try {
    const existing = await prisma.idempotencyKey.findUnique({ where: { key: idempotencyKey } });
    if (existing) {
      if (existing.expiresAt > new Date()) {
        // Return cached response
        res.status(existing.statusCode).json(JSON.parse(existing.responseBody));
        return true; // Signal: response already sent
      } else {
        // Expired — delete and allow retry
        await prisma.idempotencyKey.delete({ where: { key: idempotencyKey } });
      }
    }
  } catch (error) {
    console.error('[Idempotency] Check failed:', error);
  }
  return false;
}

async function storeIdempotencyResult(key: string | undefined, statusCode: number, body: any): Promise<void> {
  if (!key) return;
  try {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h TTL
    await prisma.idempotencyKey.create({
      data: {
        key,
        statusCode,
        responseBody: JSON.stringify(body),
        expiresAt
      }
    });
  } catch (error) {
    console.error('[Idempotency] Store failed:', error);
  }
}

// =============================================
// Internal receipt generation helper
// =============================================
async function generateReceipt(data: {
  transactionRef: string;
  payerUserId: string;
  payeeUserId?: string;
  payerEmail: string;
  payeeEmail?: string;
  amount: number;
  currency: string;
  description: string;
}): Promise<void> {
  try {
    await fetch(`${INVOICE_SERVICE_URL}/receipts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    console.log(`[Wallet Service] Receipt generated for transaction ${data.transactionRef}`);
  } catch (error: any) {
    // Non-blocking: receipt generation failure shouldn't fail the transaction
    console.error(`[Wallet Service] Receipt generation failed for ${data.transactionRef}:`, error.message);
  }
}

// =============================================
// Credit/Debit Overdraft Helper Functions
// =============================================

async function debitWallet(
  walletId: string,
  amount: number,
  prismaTx: any
): Promise<{ newBalance: number; newUsedCredit: number }> {
  const wallet = await prismaTx.wallet.findUnique({
    where: { id: walletId },
    include: { creditLine: true }
  });
  if (!wallet) throw new Error('Wallet not found');

  let availableCredit = 0.0;
  if (wallet.creditLine && ['active', 'suspended'].includes(wallet.creditLine.status)) {
    availableCredit = wallet.creditLine.creditLimit - wallet.creditLine.usedCredit;
  }

  if (wallet.balance + availableCredit < amount) {
    throw new Error('Insufficient balance');
  }

  let newBalance = wallet.balance;
  let newUsedCredit = wallet.creditLine ? wallet.creditLine.usedCredit : 0.0;

  if (newBalance >= amount) {
    newBalance -= amount;
  } else {
    const needed = amount - newBalance;
    newBalance = 0.0;
    newUsedCredit += needed;

    await prismaTx.creditLine.update({
      where: { walletId },
      data: { usedCredit: newUsedCredit }
    });
  }

  await prismaTx.wallet.update({
    where: { id: walletId },
    data: { balance: newBalance }
  });

  return { newBalance, newUsedCredit };
}

async function creditWallet(
  walletId: string,
  amount: number,
  prismaTx: any
): Promise<number> {
  const wallet = await prismaTx.wallet.findUnique({
    where: { id: walletId },
    include: { creditLine: true }
  });
  if (!wallet) throw new Error('Wallet not found');

  let remainingAmount = amount;
  let newBalance = wallet.balance;

  if (wallet.creditLine && ['active', 'suspended'].includes(wallet.creditLine.status) && wallet.creditLine.usedCredit > 0) {
    const used = wallet.creditLine.usedCredit;
    if (remainingAmount >= used) {
      await prismaTx.creditLine.update({
        where: { walletId },
        data: { usedCredit: 0.0 }
      });
      remainingAmount -= used;
    } else {
      await prismaTx.creditLine.update({
        where: { walletId },
        data: { usedCredit: used - remainingAmount }
      });
      remainingAmount = 0.0;
    }
  }

  if (remainingAmount > 0) {
    newBalance += remainingAmount;
  }

  await prismaTx.wallet.update({
    where: { id: walletId },
    data: { balance: newBalance }
  });

  return newBalance;
}

// =============================================
// Helper: Create default wallets & cards for new user (Checking, Savings, Travel + Visa/Mastercard)
// =============================================
/** The name printed on a new card: the customer's profile name (#143). */
async function cardHolderFor(email: string | undefined): Promise<string> {
  if (!email) return holderName(null);
  try {
    const res = await fetch(`${ACCOUNT_SERVICE_URL}/users/profile-by-email?email=${encodeURIComponent(email)}`, { headers: { 'X-Service-Secret': SERVICE_SECRET } });
    if (res.ok) return holderName((await res.json()).profile);
  } catch (err: any) {
    console.error('[Wallet Service] Failed to fetch profile from account-service:', err.message);
  }
  return holderName(null);
}

async function createDefaultWalletsAndCardsForUser(userId: string, email: string): Promise<void> {
  try {
    let checkingWallet = await prisma.wallet.findFirst({ where: { userId, type: 'checking' } });
    if (!checkingWallet) {
      const iban = generateBelgianIban();
      checkingWallet = await prisma.wallet.create({
        data: {
          userId,
          iban,
          currency: 'EUR',
          type: 'checking',
          balance: 250.00, // €250,00 Welcome Bonus! Premium UX
          reservedBalance: 0.0,
          status: 'active'
        }
      });
      console.log(`[Wallet Service] Default checking wallet created for user ${userId}. IBAN: ${iban}`);

      await prisma.balanceHistory.create({
        data: {
          walletId: checkingWallet.id,
          amount: 250.00,
          balanceAfter: 250.00,
          reason: 'Welcome Bonus'
        }
      });

      // Publish balance update event
      await publishWalletEvent({
        type: 'balance.updated',
        payload: {
          walletId: checkingWallet.id,
          userId,
          balance: checkingWallet.balance,
          currency: checkingWallet.currency
        }
      });
    }

    let savingsWallet = await prisma.wallet.findFirst({ where: { userId, type: 'savings' } });
    if (!savingsWallet) {
      const ibanSav = generateBelgianIban();
      savingsWallet = await prisma.wallet.create({
        data: {
          userId,
          iban: ibanSav,
          currency: 'EUR',
          type: 'savings',
          interestRate: 0.025,
          balance: 0.00,
          reservedBalance: 0.0,
          status: 'active'
        }
      });
      console.log(`[Wallet Service] Default savings wallet created for user ${userId}. IBAN: ${ibanSav}`);
    }

    let travelWallet = await prisma.wallet.findFirst({ where: { userId, type: 'travel' } });
    if (!travelWallet) {
      const ibanTrav = generateBelgianIban();
      travelWallet = await prisma.wallet.create({
        data: {
          userId,
          iban: ibanTrav,
          currency: 'EUR',
          type: 'travel',
          balance: 0.00,
          reservedBalance: 0.0,
          status: 'active'
        }
      });
      console.log(`[Wallet Service] Default travel wallet created for user ${userId}. IBAN: ${ibanTrav}`);
    }

    // Auto-create default cards if none exist
    const cardsCount = await prisma.card.count({
      where: { wallet: { userId } }
    });

    if (cardsCount === 0) {
      const holder = await cardHolderFor(email);

      const card1 = await prisma.card.create({
        data: {
          name: 'Everyday Checking',
          kind: 'physical',
          network: 'Visa',
          ...newCardDetails('Visa'),
          holder,
          frozen: false,
          scheme: 'violet',
          walletId: checkingWallet.id,
          monthSpend: 0,
          limit: 2000
        }
      });

      const card2 = await prisma.card.create({
        data: {
          name: 'Travel Multi-Currency',
          kind: 'virtual',
          network: 'Mastercard',
          ...newCardDetails('Mastercard'),
          holder,
          frozen: false,
          scheme: 'cyan',
          walletId: travelWallet.id,
          monthSpend: 0,
          limit: 2000
        }
      });

      console.log(`[Wallet Service] Default cards created for user ${userId} and linked to wallets.`);

      // Publish card.created events for RabbitMQ and other services
      await publishWalletEvent({
        type: 'card.created',
        payload: {
          cardId: card1.id,
          userId,
          walletId: card1.walletId,
          name: card1.name,
          last4: card1.last4
        }
      });

      await publishWalletEvent({
        type: 'card.created',
        payload: {
          cardId: card2.id,
          userId,
          walletId: card2.walletId,
          name: card2.name,
          last4: card2.last4
        }
      });
    }
  } catch (error: any) {
    console.error(`[Wallet Service] Failed to create default wallets/cards for user ${userId}:`, error.message);
    throw error;
  }
}

// =============================================
// Webhook listener for Gateway events (e.g. account.created)
// =============================================
app.post('/webhooks/events', requireServiceSecret, async (req, res) => {
  const { event } = req.body;
  console.log(`[Wallet Service Webhook] Received event: ${event.type}`);

  if (event.type === 'account.created') {
    const { userId, email } = event.payload;
    try {
      await createDefaultWalletsAndCardsForUser(userId, email);
    } catch (error) {
      console.error('[Wallet Service Webhook] Failed to process account.created:', error);
    }
  }

  res.status(200).json({ status: 'processed' });
});

// =============================================
// REST Endpoints — ALL secured with JWT verification
// =============================================

app.get('/wallets', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;

  try {
    let wallets = await prisma.wallet.findMany({
      where: { userId },
      include: { creditLine: true }
    });

    // Self-healing logic: Automatically generate default checking, savings, and travel wallets if missing
    let checkingWallet = wallets.find(w => w.type === 'checking');
    let savingsWallet = wallets.find(w => w.type === 'savings');
    let travelWallet = wallets.find(w => w.type === 'travel');
    let healed = false;

    if (!checkingWallet) {
      console.log(`[Wallet Service] No checking wallet found for user ${userId}. Automatically generating default checking wallet.`);
      const iban = generateBelgianIban();

      checkingWallet = await prisma.wallet.create({
        data: {
          userId,
          iban,
          currency: 'EUR',
          type: 'checking',
          balance: 250.00,
          reservedBalance: 0.0,
          status: 'active'
        },
        include: { creditLine: true }
      });

      await prisma.balanceHistory.create({
        data: {
          walletId: checkingWallet.id,
          amount: 250.00,
          balanceAfter: 250.00,
          reason: 'Welcome Bonus (Auto-Generated)'
        }
      });

      await publishEvent('wallet-transaction-service', {
        type: 'balance.updated',
        payload: {
          walletId: checkingWallet.id,
          userId,
          balance: checkingWallet.balance,
          currency: checkingWallet.currency
        }
      });
      healed = true;
    }

    if (!savingsWallet) {
      console.log(`[Wallet Service] No savings wallet found for user ${userId}. Automatically generating default savings wallet.`);
      const ibanSav = generateBelgianIban();

      savingsWallet = await prisma.wallet.create({
        data: {
          userId,
          iban: ibanSav,
          currency: 'EUR',
          type: 'savings',
          interestRate: 0.025,
          balance: 0.00,
          reservedBalance: 0.0,
          status: 'active'
        },
        include: { creditLine: true }
      });
      healed = true;
    }

    if (!travelWallet) {
      console.log(`[Wallet Service] No travel wallet found for user ${userId}. Automatically generating default travel wallet.`);
      const ibanTrav = generateBelgianIban();

      travelWallet = await prisma.wallet.create({
        data: {
          userId,
          iban: ibanTrav,
          currency: 'EUR',
          type: 'travel',
          balance: 0.00,
          reservedBalance: 0.0,
          status: 'active'
        },
        include: { creditLine: true }
      });
      healed = true;
    }

    if (healed) {
      wallets = await prisma.wallet.findMany({
        where: { userId },
        include: { creditLine: true }
      });
    }

    // The savings balance is the ledger's truth: goal funding moves real money
    // checking -> savings. It used to be overwritten with the goals' total here,
    // which made transferred money vanish or appear (#137).

    // Heal cards linkage inside /wallets too
    const travelCard = await prisma.card.findFirst({
      where: { name: 'Travel Multi-Currency', wallet: { userId } }
    });
    const healedTravelWallet = wallets.find(w => w.type === 'travel');
    if (travelCard && healedTravelWallet && travelCard.walletId !== healedTravelWallet.id) {
      console.log(`[Wallet Service /wallets] Self-healing card linkage to travel wallet.`);
      await prisma.card.update({
        where: { id: travelCard.id },
        data: { walletId: healedTravelWallet.id }
      });
    }

    // Savings show the rate the customer's plan pays (#167); kept in the
    // column too, so the time-travel demo pays the same rate.
    const plan = await planOf(userId);
    if (plan) {
      const rate = perksFor(plan).savingsRate;
      for (const w of wallets) {
        if (w.type === 'savings' && w.interestRate !== rate) {
          await prisma.wallet.update({ where: { id: w.id }, data: { interestRate: rate } });
          w.interestRate = rate;
        }
      }
    }

    res.status(200).json(wallets);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve wallets', message: error.message });
  }
});

app.post('/wallets', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;

  const { type, currency: wanted } = req.body;

  // A currency pocket: one per currency, opened empty (no bonus) and filled
  // through Exchange.
  if (wanted && wanted !== 'EUR') {
    if (!POCKET_CURRENCIES.includes(wanted)) return res.status(400).json({ error: `${wanted} accounts are not available` });
    try {
      const existing = await prisma.wallet.findFirst({ where: { userId, currency: wanted } });
      if (existing) return res.status(409).json({ error: `You already have a ${wanted} account` });
      const pocket = await prisma.wallet.create({
        data: { userId, iban: generateBelgianIban(), currency: wanted, type: 'pocket', balance: 0, reservedBalance: 0, status: 'active' }
      });
      return res.status(201).json(pocket);
    } catch (error: any) {
      return res.status(500).json({ error: 'Could not open the account', message: error.message });
    }
  }

  const accountType = type === 'savings' ? 'savings' : 'checking';
  
  const currency = 'EUR';
  const interestRate = accountType === 'savings' ? 0.025 : 0.0; // 2.5% interest on savings
  const startBonus = accountType === 'savings' ? 50.00 : 100.00; // €50 starting bonus for savings, €100 for checking

  try {
    const iban = generateBelgianIban();

    const wallet = await prisma.wallet.create({
      data: {
        userId,
        iban,
        currency,
        type: accountType,
        interestRate,
        balance: startBonus,
        reservedBalance: 0.0,
        status: 'active'
      },
      include: { creditLine: true }
    });

    await prisma.balanceHistory.create({
      data: {
        walletId: wallet.id,
        amount: startBonus,
        balanceAfter: startBonus,
        reason: accountType === 'savings' ? 'Savings account opened (bonus)' : 'Checking account opened (bonus)'
      }
    });

    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: {
        walletId: wallet.id,
        userId,
        balance: wallet.balance,
        currency: wallet.currency
      }
    });

    res.status(201).json(wallet);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create wallet', message: error.message });
  }
});

app.post('/wallets/simulate-time', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;

  const { months } = req.body;
  const simulatedMonths = parseInt(months, 10);

  if (isNaN(simulatedMonths) || simulatedMonths <= 0) {
    return res.status(400).json({ error: 'Invalid simulated months' });
  }

  try {
    // 1. Get all wallets of the user with creditLine included
    const wallets = await prisma.wallet.findMany({
      where: { userId },
      include: { creditLine: true }
    });

    const updatedWallets = [];

    // 2. Loop through all accounts, calculate interest for savings and roodstand/credit lines
    for (const wallet of wallets) {
      if (wallet.type === 'savings' && wallet.interestRate > 0) {
        // Interest = Balance * Rate * (months / 12)
        const interestAmount = parseFloat((wallet.balance * wallet.interestRate * (simulatedMonths / 12)).toFixed(2));
        
        if (interestAmount > 0) {
          const newBalance = parseFloat((wallet.balance + interestAmount).toFixed(2));
          
          const goals = await prisma.savingsGoal.findMany({ where: { userId } });
          const totalSaved = goals.reduce((sum, g) => sum + g.saved, 0);

          const updates: any[] = [
            prisma.wallet.update({
              where: { id: wallet.id },
              data: { balance: newBalance }
            }),
            prisma.balanceHistory.create({
              data: {
                walletId: wallet.id,
                amount: interestAmount,
                balanceAfter: newBalance,
                reason: `Rente-opbouw (${simulatedMonths} mnd @ ${(wallet.interestRate * 100).toFixed(1)}%)`
              }
            }),
            prisma.transaction.create({
              data: {
                reference: `INT-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
                senderWalletId: null,
                receiverWalletId: wallet.id,
                amount: interestAmount,
                currency: wallet.currency,
                status: 'confirmed',
                type: 'deposit',
                description: `Simulatie: Rente-opbouw over ${simulatedMonths} maanden`
              }
            })
          ];

          if (totalSaved > 0) {
            for (const goal of goals) {
              const share = parseFloat((interestAmount * (goal.saved / totalSaved)).toFixed(2));
              if (share > 0) {
                updates.push(
                  prisma.savingsGoal.update({
                    where: { id: goal.id },
                    data: { saved: { increment: share } }
                  })
                );
              }
            }
          } else if (goals.length > 0) {
            updates.push(
              prisma.savingsGoal.update({
                where: { id: goals[0].id },
                data: { saved: { increment: interestAmount } }
              })
            );
          }

          // Update database atomically in transaction
          await prisma.$transaction(updates);

          // Publish event
          await publishEvent('wallet-transaction-service', {
            type: 'balance.updated',
            payload: {
              walletId: wallet.id,
              userId,
              balance: newBalance,
              currency: wallet.currency
            }
          });

          updatedWallets.push({
            id: wallet.id,
            iban: wallet.iban,
            currency: wallet.currency,
            type: wallet.type,
            oldBalance: wallet.balance,
            newBalance,
            interestEarned: interestAmount
          });
        }
      } else if (wallet.type === 'checking' && wallet.creditLine && ['active', 'suspended'].includes(wallet.creditLine.status) && wallet.creditLine.usedCredit > 0) {
        // Rente op roodstand = Kredietschuld * Rentevoet * (maanden / 12)
        const debtInterest = parseFloat((wallet.creditLine.usedCredit * wallet.creditLine.interestRate * (simulatedMonths / 12)).toFixed(2));

        if (debtInterest > 0) {
          const newUsedCredit = parseFloat((wallet.creditLine.usedCredit + debtInterest).toFixed(2));
          const isOverLimit = newUsedCredit > wallet.creditLine.creditLimit;
          const finalUsedCredit = Math.min(newUsedCredit, wallet.creditLine.creditLimit);

          await prisma.$transaction([
            prisma.creditLine.update({
              where: { walletId: wallet.id },
              data: {
                usedCredit: finalUsedCredit,
                status: isOverLimit ? 'suspended' : wallet.creditLine.status
              }
            }),
            prisma.transaction.create({
              data: {
                reference: `INT-DEBT-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
                senderWalletId: wallet.id,
                receiverWalletId: null,
                amount: debtInterest,
                currency: wallet.currency,
                status: 'confirmed',
                type: 'withdrawal',
                description: `Simulatie: Rente op roodstand/kredietschuld (${simulatedMonths} mnd @ ${(wallet.creditLine.interestRate * 100).toFixed(0)}%)`
              }
            })
          ]);

          updatedWallets.push({
            id: wallet.id,
            iban: wallet.iban,
            currency: wallet.currency,
            type: wallet.type,
            oldBalance: -wallet.creditLine.usedCredit,
            newBalance: -finalUsedCredit,
            interestCharged: debtInterest,
            status: isOverLimit ? 'suspended' : 'active'
          });
        }
      }
    }

    // 3. Process mandate charges via invoice-service
    try {
      await fetch(`${INVOICE_SERVICE_URL}/mandates/process-charges`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Service-Secret': process.env.SERVICE_SECRET || 'finvault-internal-service-secret'
        },
        body: JSON.stringify({ simulatedMonths })
      });
      console.log(`[Wallet Service] Mandate charges processed for ${simulatedMonths} month(s)`);
    } catch (error: any) {
      console.error('[Wallet Service] Mandate charge processing failed:', error.message);
    }

    res.status(200).json({
      message: `Time simulation of ${simulatedMonths} months completed successfully.`,
      updatedAccounts: updatedWallets
    });

  } catch (error: any) {
    console.error('Time simulation error:', error);
    res.status(500).json({ error: 'Time simulation failed', message: error.message });
  }
});

app.get('/wallets/:walletId/history', requireAuth, async (req, res) => {
  const { walletId } = req.params;
  const userId = (req as any).user.userId;

  try {
    const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
    if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
    if (wallet.userId !== userId) return res.status(403).json({ error: 'Forbidden' });

    const history = await prisma.balanceHistory.findMany({
      where: { walletId },
      orderBy: { timestamp: 'asc' } // chronological order for graphs!
    });
    res.status(200).json(history);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve balance history', message: error.message });
  }
});

app.post('/wallets/deposit', requireAuth, async (req, res) => {
  const { walletId, amount } = req.body;
  const userId = (req as any).user.userId;

  if (!walletId || !amount || amount <= 0) {
    return res.status(400).json({ error: 'Invalid walletId or amount' });
  }

  if (amount > 1_000_000) {
    return res.status(400).json({ error: 'Maximum single deposit is €1,000,000' });
  }

  // Idempotency check
  if (await checkIdempotency(req, res)) return;

  try {
    const wallet = await prisma.wallet.findUnique({ where: { id: walletId } });
    if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
    if (wallet.userId !== userId) return res.status(403).json({ error: 'Forbidden' });

    // Use the creditWallet helper which pays off credit line debt first
    const newBalance = await creditWallet(walletId, amount, prisma);
    const reference = `DEP-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;

    // Compute integrity hash
    const integrityHash = computeTransactionHash({
      senderWalletId: null,
      receiverWalletId: walletId,
      amount,
      reference,
      currency: wallet.currency
    });

    const updatedWallet = await prisma.wallet.findUnique({
      where: { id: walletId },
      include: { creditLine: true }
    });

    await prisma.balanceHistory.create({
      data: {
        walletId,
        amount,
        balanceAfter: newBalance,
        reason: 'Deposit simulator'
      }
    });

    // Create a transaction log with integrity hash
    await prisma.transaction.create({
      data: {
        reference,
        senderWalletId: null,
        receiverWalletId: walletId,
        amount,
        currency: wallet.currency,
        status: 'confirmed',
        type: 'deposit',
        description: 'Simulated cash deposit',
        integrityHash
      }
    });

    // Publish event
    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: {
        walletId,
        userId: wallet.userId,
        balance: newBalance,
        currency: wallet.currency
      }
    });

    // Generate receipt asynchronously
    generateReceipt({
      transactionRef: reference,
      payerUserId: 'EXTERNAL',
      payeeUserId: wallet.userId,
      payerEmail: 'cash-deposit@finvault.com',
      payeeEmail: (req as any).user.email,
      amount,
      currency: wallet.currency,
      description: 'Cash Deposit'
    });

    const responseBody = updatedWallet;
    await storeIdempotencyResult(req.headers['x-idempotency-key'] as string, 200, responseBody);

    res.status(200).json(responseBody);
  } catch (error: any) {
    res.status(500).json({ error: 'Deposit failed', message: error.message });
  }
});

// Verification of Payee (#141): does the name the customer typed match the
// FinVault account behind this email or IBAN? See payee.ts for what is revealed.
async function holderOf(query: string): Promise<string | null> {
  try {
    const res = await fetch(`${ACCOUNT_SERVICE_URL}/users/${query}`, { headers: { 'X-Service-Secret': SERVICE_SECRET } });
    if (!res.ok) return null;
    const name = holderName((await res.json()).profile);
    return name === holderName(null) ? null : name; // no name on file: nothing to check against
  } catch (err: any) {
    console.error('[Wallet Service] Payee lookup failed:', err.message);
    return null;
  }
}

const payeeCheckAllowed = createWindowLimiter(30, 10 * 60 * 1000);

app.get('/transactions/payee-check', requireAuth, async (req, res) => {
  if (!payeeCheckAllowed((req as any).user.userId)) {
    return res.status(429).json({ error: 'Too many name checks. Try again in a few minutes.' });
  }
  const name = String(req.query.name || '').trim();
  const email = String(req.query.email || '').trim().toLowerCase();
  const iban = req.query.iban ? normalizeIban(String(req.query.iban)) : '';
  if (!name || name.length > 140) return res.status(400).json({ error: 'Enter the account holder name to check' });
  if (!email && !iban) return res.status(400).json({ error: 'Email or IBAN required' });
  if (iban && !isValidIbanFormat(iban)) return res.status(400).json({ error: 'Invalid IBAN format' });

  let holder: string | null = null;
  if (iban) {
    const wallet = await prisma.wallet.findUnique({ where: { iban } });
    if (wallet) holder = await holderOf(`profile-by-id?id=${encodeURIComponent(wallet.userId)}`);
  } else {
    holder = await holderOf(`profile-by-email?email=${encodeURIComponent(email)}`);
  }
  res.json(payeeCheckResponse(name, holder));
});

app.get('/transactions', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { from, to, minAmount, maxAmount, walletId } = req.query;

  try {
    const wallets = await prisma.wallet.findMany({ where: { userId } });
    const walletIds = wallets.map(w => w.id);

    const dateFilter: any = {};
    if (from) dateFilter.gte = new Date(from as string);
    if (to) dateFilter.lte = new Date(to as string);

    const amountFilter: any = {};
    if (minAmount) amountFilter.gte = parseFloat(minAmount as string);
    if (maxAmount) amountFilter.lte = parseFloat(maxAmount as string);

    const targetWalletIds = walletId && walletIds.includes(walletId as string)
      ? [walletId as string]
      : walletIds;

    const transactions = await prisma.transaction.findMany({
      where: {
        OR: [
          { senderWalletId: { in: targetWalletIds } },
          { receiverWalletId: { in: targetWalletIds } }
        ],
        ...(Object.keys(dateFilter).length > 0 && { createdAt: dateFilter }),
        ...(Object.keys(amountFilter).length > 0 && { amount: amountFilter })
      },
      orderBy: { createdAt: 'desc' }
    });

    res.status(200).json(transactions);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve transactions', message: error.message });
  }
});

// "Send again" (#155): the saved payee a transfer went to. It answers only with
// what this customer already saved — never the IBAN behind an email address, or
// the other way round.
app.get('/transactions/:id/payee', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    const [tx, mine] = await Promise.all([
      prisma.transaction.findUnique({ where: { id: req.params.id } }),
      prisma.wallet.findMany({ where: { userId }, select: { id: true } }),
    ]);
    const own = new Set(mine.map(w => w.id));
    if (!tx?.senderWalletId || !own.has(tx.senderWalletId) || !tx.receiverWalletId || own.has(tx.receiverWalletId)) {
      return res.status(404).json({ error: 'No payee for this transaction' });
    }
    const receiver = await prisma.wallet.findUnique({ where: { id: tx.receiverWalletId } });
    const saved = await prisma.beneficiary.findMany({ where: { userId } });
    let payee = saved.find(b => b.iban && b.iban === receiver?.iban);
    if (!payee && receiver && saved.some(b => b.email)) {
      const r = await fetch(`${ACCOUNT_SERVICE_URL}/users/profile-by-id?id=${encodeURIComponent(receiver.userId)}`, { headers: { 'X-Service-Secret': SERVICE_SECRET } });
      const email = r.ok ? String((await r.json()).email || '').toLowerCase() : '';
      payee = email ? saved.find(b => b.email?.toLowerCase() === email) : undefined;
    }
    if (!payee) return res.status(404).json({ error: 'No saved payee for this transaction' });
    res.json({ id: payee.id, name: payee.name, email: payee.email, iban: payee.iban });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to look up the payee', message: error.message });
  }
});

// Own-wallet Transfer — move money between user's own accounts (no email required)
// Wallet has no `name` column — display names are derived from the type.
function walletLabel(type: string, currency = ''): string {
  if (type === 'pocket') return `${currency} Pocket`;
  if (type === 'savings') return 'Savings Vault';
  if (type === 'travel') return 'Travel Multi-Currency';
  return 'Everyday Checking';
}

app.post('/transactions/own-transfer', requireAuth, async (req, res) => {
  const { fromWalletId, toWalletId, amount, description } = req.body;
  const userId = (req as any).user.userId;

  if (!fromWalletId || !toWalletId || !amount || amount <= 0) {
    return res.status(400).json({ error: 'fromWalletId, toWalletId and a positive amount are required' });
  }

  if (fromWalletId === toWalletId) {
    return res.status(400).json({ error: 'Cannot transfer to the same wallet' });
  }

  try {
    // Verify both wallets belong to the authenticated user
    const [fromWallet, toWallet] = await Promise.all([
      prisma.wallet.findUnique({ where: { id: fromWalletId }, include: { creditLine: true } }),
      prisma.wallet.findUnique({ where: { id: toWalletId } }),
    ]);

    if (!fromWallet) return res.status(404).json({ error: 'Source wallet not found' });
    if (!toWallet) return res.status(404).json({ error: 'Destination wallet not found' });
    if (fromWallet.userId !== userId) return res.status(403).json({ error: 'Not your source wallet' });
    if (toWallet.userId !== userId) return res.status(403).json({ error: 'Not your destination wallet' });
    // Moving 1:1 between currencies would create money; Exchange converts.
    if (fromWallet.currency !== toWallet.currency) {
      return res.status(400).json({ error: `Use Exchange to move money from ${fromWallet.currency} to ${toWallet.currency}` });
    }

    let availableCredit = 0.0;
    if (fromWallet.creditLine && ['active', 'suspended'].includes(fromWallet.creditLine.status)) {
      availableCredit = fromWallet.creditLine.creditLimit - fromWallet.creditLine.usedCredit;
    }

    if (fromWallet.balance + availableCredit < amount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    const reference = `OWN-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
    const integrityHash = computeTransactionHash({
      senderWalletId: fromWallet.id,
      receiverWalletId: toWallet.id,
      amount,
      reference,
      currency: fromWallet.currency
    });

    const [transaction, debitRes, newReceiverBal] = await prisma.$transaction(async (prismaTx) => {
      const debitRes = await debitWallet(fromWallet.id, amount, prismaTx);
      const newReceiverBal = await creditWallet(toWallet.id, amount, prismaTx);

      const transaction = await prismaTx.transaction.create({
        data: {
          reference,
          senderWalletId: fromWallet.id,
          receiverWalletId: toWallet.id,
          amount,
          currency: fromWallet.currency,
          status: 'confirmed',
          type: 'transfer',
          description: description || `Transfer: ${walletLabel(fromWallet.type, fromWallet.currency)} → ${walletLabel(toWallet.type, toWallet.currency)}`,
          integrityHash
        }
      });

      await prismaTx.balanceHistory.create({
        data: { walletId: fromWallet.id, amount: -amount, balanceAfter: debitRes.newBalance, reason: description || 'Own-wallet transfer (debit)' }
      });
      await prismaTx.balanceHistory.create({
        data: { walletId: toWallet.id, amount, balanceAfter: newReceiverBal, reason: description || 'Own-wallet transfer (credit)' }
      });

      return [transaction, debitRes, newReceiverBal];
    });

    // Publish balance events
    await publishWalletEvent({ type: 'balance.updated', walletId: fromWallet.id, userId, newBalance: debitRes.newBalance });
    await publishWalletEvent({ type: 'balance.updated', walletId: toWallet.id, userId, newBalance: newReceiverBal });

    res.status(200).json({
      transaction,
      fromBalance: debitRes.newBalance,
      toBalance: newReceiverBal,
    });
  } catch (error: any) {
    console.error('[Own Transfer] Error:', error.message);
    res.status(500).json({ error: 'Own-wallet transfer failed', message: error.message });
  }
});

// P2P Transfer (Atomically) — with idempotency + integrity hash + auto-receipt
// The core of a P2P transfer: checks, double-entry booking, events, push,
// receipt and the saved payee. Shared by POST /transactions/transfer and the
// scheduled-payment runner, so both move money exactly the same way.
interface TransferInput {
  userId: string;
  senderEmail: string;
  senderWalletId: string;
  receiverEmail?: any;
  receiverIban?: any;
  amount: number;
  description?: any;
  /** The holder's name as the customer typed it; names the saved payee. */
  receiverName?: any;
}
type TransferResult = { ok: true; transaction: any } | { ok: false; status: number; error: string };

async function executeTransfer(input: TransferInput): Promise<TransferResult> {
  const { userId, senderEmail, senderWalletId, receiverEmail, receiverIban, amount, description, receiverName } = input;
  const reject = (status: number, error: string): TransferResult => {
    console.warn(`[Wallet Service] Transfer rejected (${status}): ${error}`);
    return { ok: false, status, error };
  };

  // 1. Validate sender wallet
  const senderWallet = await prisma.wallet.findUnique({
    where: { id: senderWalletId },
    include: { creditLine: true }
  });
  if (!senderWallet) return reject(404, 'Sender wallet not found');
  if (senderWallet.userId !== userId) return reject(403, 'Unauthorized to spend from this wallet');

  let availableCredit = 0.0;
  if (senderWallet.creditLine && ['active', 'suspended'].includes(senderWallet.creditLine.status)) {
    availableCredit = senderWallet.creditLine.creditLimit - senderWallet.creditLine.usedCredit;
  }

  if (senderWallet.balance + availableCredit < amount) {
    return reject(400, 'Insufficient balance');
  }

  // 2. Resolve the receiver wallet — by IBAN directly, or by email via the
  // Account Service (#9: transfers now also accept an IBAN target).
  let receiverWallet: { id: string; userId: string; currency: string; iban: string } | null = null;

  if (receiverIban) {
    const iban = normalizeIban(receiverIban);
    if (!isValidIbanFormat(iban)) {
      return reject(400, 'Invalid IBAN format');
    }
    receiverWallet = await prisma.wallet.findUnique({ where: { iban } });
    if (!receiverWallet) {
      return reject(404, 'No FinVault wallet found for this IBAN');
    }
    if (receiverWallet.currency !== senderWallet.currency) {
      return reject(400, 'Receiver wallet uses a different currency');
    }
  } else {
    let receiverUserId: string | null = null;
    try {
      const response = await fetch(`${ACCOUNT_SERVICE_URL}/users/profile-by-email?email=${encodeURIComponent(receiverEmail)}`, { headers: { 'X-Service-Secret': SERVICE_SECRET } });
      if (response.ok) {
        const data = await response.json();
        receiverUserId = data.id;
      }
    } catch (err: any) {
      console.error('[Wallet Service] Failed to call Account Service to resolve email:', err.message);
    }

    if (!receiverUserId) {
      return reject(404, `No FinVault account found for email: ${receiverEmail}`);
    }

    receiverWallet = await prisma.wallet.findFirst({
      where: { userId: receiverUserId, currency: senderWallet.currency }
    });

    if (!receiverWallet) {
      return reject(404, 'Receiver has no matching wallet for this currency');
    }
  }

  if (senderWallet.id === receiverWallet.id) {
    return reject(400, 'Cannot transfer to the same wallet');
  }

  const targetLabel = receiverEmail || receiverWallet.iban;

  const reference = `TX-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;

  // Compute integrity hash
  const integrityHash = computeTransactionHash({
    senderWalletId: senderWallet.id,
    receiverWalletId: receiverWallet.id,
    amount,
    reference,
    currency: senderWallet.currency
  });

  // 4. Perform atomic double-entry bookkeeping in Prisma Transaction
  const [transaction, debitRes, receiverBalance] = await prisma.$transaction(async (prismaTx) => {
    // 1. Debit sender
    const debitRes = await debitWallet(senderWallet.id, amount, prismaTx);
    
    // 2. Credit receiver
    const receiverBalance = await creditWallet(receiverWallet.id, amount, prismaTx);

    // 3. Create transaction log with integrity hash
    const transaction = await prismaTx.transaction.create({
      data: {
        reference,
        senderWalletId: senderWallet.id,
        receiverWalletId: receiverWallet.id,
        amount,
        currency: senderWallet.currency,
        status: 'confirmed',
        type: 'transfer',
        description: description || `Transfer to ${targetLabel}`,
        integrityHash
      }
    });

    // 4. Log sender balance history
    await prismaTx.balanceHistory.create({
      data: {
        walletId: senderWallet.id,
        amount: -amount,
        balanceAfter: debitRes.newBalance,
        reason: description || `Transfer to ${targetLabel}`
      }
    });

    // 5. Log receiver balance history
    await prismaTx.balanceHistory.create({
      data: {
        walletId: receiverWallet.id,
        amount: amount,
        balanceAfter: receiverBalance,
        reason: `Transfer from ${senderEmail}`
      }
    });

    return [transaction, debitRes, receiverBalance];
  });

  console.log(`[Wallet Service] P2P transaction confirmed: ${reference}`);

  // Publish event for payment confirmed
  await publishEvent('wallet-transaction-service', {
    type: 'payment.confirmed',
    payload: {
      transactionId: transaction.id,
      reference,
      amount,
      senderWalletId: senderWallet.id,
      receiverWalletId: receiverWallet.id,
      // The gateway sends the event to these two users only (#108).
      senderUserId: senderWallet.userId,
      receiverUserId: receiverWallet.userId
    }
  });

  // Publish balance updates for both users
  await publishEvent('wallet-transaction-service', {
    type: 'balance.updated',
    payload: {
      walletId: senderWallet.id,
      userId: senderWallet.userId,
      balance: debitRes.newBalance,
      currency: senderWallet.currency
    }
  });

  await publishEvent('wallet-transaction-service', {
    type: 'balance.updated',
    payload: {
      walletId: receiverWallet.id,
      userId: receiverWallet.userId,
      balance: receiverBalance,
      currency: receiverWallet.currency
    }
  });

  // Push notification to receiver
  sendPushNotification(receiverWallet.userId, 'Payment received', `You received ${amount} ${senderWallet.currency} — ${description}`);

  // Generate receipt asynchronously (non-blocking)
  generateReceipt({
    transactionRef: reference,
    payerUserId: senderWallet.userId,
    payeeUserId: receiverWallet.userId,
    payerEmail: senderEmail,
    payeeEmail: receiverEmail || receiverWallet.iban,
    amount,
    currency: senderWallet.currency,
    description: description || `Transfer to ${targetLabel}`
  });

  // Remember the payee for the next transfer (#25) — best effort.
  const payeeEmail = receiverEmail ? String(receiverEmail).toLowerCase() : null;
  const payeeName = savedPayeeName({ receiverName, description, email: payeeEmail, iban: receiverWallet.iban });
  prisma.beneficiary.upsert({
    where: receiverEmail
      ? { userId_email: { userId, email: String(receiverEmail).toLowerCase() } }
      : { userId_iban: { userId, iban: normalizeIban(receiverIban) } },
    update: { lastUsedAt: new Date(), ...(typeof receiverName === 'string' && receiverName.trim() ? { name: payeeName } : {}) },
    create: {
      userId, name: payeeName,
      email: receiverEmail ? String(receiverEmail).toLowerCase() : null,
      iban: receiverEmail ? null : normalizeIban(receiverIban),
    },
  }).catch((e: any) => console.warn('[Wallet Service] Beneficiary upsert failed:', e.message));

  return { ok: true, transaction };
}

app.post('/transactions/transfer', requireAuth, async (req, res) => {
  const { senderWalletId, receiverEmail, receiverIban, amount, description, receiverName } = req.body;
  const userId = (req as any).user.userId;

  // Every request and every rejection is logged — a transfer that fails must
  // never be silent on the server (#11).
  console.log(`[Wallet Service] Transfer request: sender=${senderWalletId} target=${receiverEmail || receiverIban || '(none)'} amount=${amount}`);
  const reject = (status: number, error: string) => {
    console.warn(`[Wallet Service] Transfer rejected (${status}): ${error}`);
    return res.status(status).json({ error });
  };

  if (!senderWalletId || (!receiverEmail && !receiverIban) || !amount || amount <= 0) {
    return reject(400, 'Invalid transfer details');
  }

  if (amount > 1_000_000) {
    return reject(400, 'Maximum single transfer is €1,000,000');
  }

  // Idempotency check
  if (await checkIdempotency(req, res)) return;

  // Deduplication check: check identical transaction in last 10s
  const recentTx = await prisma.transaction.findFirst({
    where: {
      senderWalletId,
      amount,
      description: description || 'Transfer',
      createdAt: {
        gt: new Date(Date.now() - 10000)
      }
    }
  });

  if (recentTx) {
    return reject(409, 'Duplicate transaction detected. Please wait 10 seconds.');
  }

  try {
    const result = await executeTransfer({ userId, senderEmail: (req as any).user.email, senderWalletId, receiverEmail, receiverIban, amount, description, receiverName });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    const transaction = result.transaction;

    const responseBody = { message: 'Transfer successful', transaction };
    await storeIdempotencyResult(req.headers['x-idempotency-key'] as string, 200, responseBody);

    res.status(200).json(responseBody);
  } catch (error: any) {
    console.error('Transfer error:', error);
    res.status(500).json({ error: 'Transfer failed', message: error.message });
  }
});

// SEPA Pain.001 Credit Transfer Processing Endpoint (Validates XML input against custom XSD constraints)
app.post('/transactions/sepa-transfer', requireAuth, async (req, res) => {
  const { xmlContent } = req.body;
  if (!xmlContent) {
    return res.status(400).json({ error: 'XML body with <xmlContent> parameter is required.' });
  }

  // 1. Perform XSD Structure Check
  const validation = validateSEPAXML(xmlContent);
  if (!validation.isValid || !validation.paymentInfo) {
    return res.status(400).json({
      error: 'XSD Validation Failed: Document does not match SEPA Pain.001.001.03 rules.',
      details: validation.errors
    });
  }

  const { senderIban, receiverIban, amount, currency, description, reference } = validation.paymentInfo;

  try {
    // 2. Resolve sender wallet by IBAN
    const senderWallet = await prisma.wallet.findUnique({
      where: { iban: senderIban },
      include: { creditLine: true }
    });
    if (!senderWallet) {
      return res.status(404).json({ error: `SEPA processing aborted: Debtor account with IBAN ${senderIban} not found.` });
    }

    let availableCredit = 0.0;
    if (senderWallet.creditLine && ['active', 'suspended'].includes(senderWallet.creditLine.status)) {
      availableCredit = senderWallet.creditLine.creditLimit - senderWallet.creditLine.usedCredit;
    }

    if (senderWallet.balance + availableCredit < amount) {
      return res.status(400).json({ error: 'SEPA processing aborted: Insufficient funds in debtor wallet.' });
    }

    // 3. Resolve receiver wallet by IBAN
    const receiverWallet = await prisma.wallet.findUnique({ where: { iban: receiverIban } });
    if (!receiverWallet) {
      return res.status(404).json({ error: `SEPA processing aborted: Creditor account with IBAN ${receiverIban} not found.` });
    }

    if (senderWallet.id === receiverWallet.id) {
      return res.status(400).json({ error: 'SEPA processing aborted: Cannot execute self-transfers.' });
    }

    if (senderWallet.currency !== receiverWallet.currency) {
      return res.status(400).json({ error: 'SEPA processing aborted: the accounts use different currencies.' });
    }

    // 4. Deduplication: Check identical reference within last 30 seconds
    const recentTx = await prisma.transaction.findFirst({
      where: {
        reference,
        createdAt: {
          gt: new Date(Date.now() - 30000)
        }
      }
    });

    if (recentTx) {
      return res.status(409).json({ error: 'Duplicate SEPA transfer detected. Reference must be unique.' });
    }

    // Compute integrity hash
    const integrityHash = computeTransactionHash({
      senderWalletId: senderWallet.id,
      receiverWalletId: receiverWallet.id,
      amount,
      reference,
      currency
    });

    // 5. Execute atomic double-entry bookkeeping ledger entry
    const [transaction, debitRes, receiverBalance] = await prisma.$transaction(async (prismaTx) => {
      // 1. Debit sender
      const debitRes = await debitWallet(senderWallet.id, amount, prismaTx);
      
      // 2. Credit receiver
      const receiverBalance = await creditWallet(receiverWallet.id, amount, prismaTx);

      // 3. Create transaction log with integrity hash
      const transaction = await prismaTx.transaction.create({
        data: {
          reference,
          senderWalletId: senderWallet.id,
          receiverWalletId: receiverWallet.id,
          amount,
          currency,
          status: 'confirmed',
          type: 'transfer',
          description: `SEPA: ${description}`,
          integrityHash
        }
      });

      // 4. Log sender balance history
      await prismaTx.balanceHistory.create({
        data: {
          walletId: senderWallet.id,
          amount: -amount,
          balanceAfter: debitRes.newBalance,
          reason: `SEPA Credit Transfer out (Msg: ${validation.paymentInfo!.msgId})`
        }
      });

      // 5. Log receiver balance history
      await prismaTx.balanceHistory.create({
        data: {
          walletId: receiverWallet.id,
          amount,
          balanceAfter: receiverBalance,
          reason: `SEPA Credit Transfer in (Msg: ${validation.paymentInfo!.msgId})`
        }
      });

      return [transaction, debitRes, receiverBalance];
    });

    console.log(`[Wallet Service] SEPA XML Pain.001 Credit Transfer processed successfully. Ref: ${reference}`);

    // 6. Dispatch confirmed and balance update events to Event Hub
    await publishEvent('wallet-transaction-service', {
      type: 'payment.confirmed',
      payload: {
        transactionId: transaction.id,
        reference,
        amount,
        senderWalletId: senderWallet.id,
        receiverWalletId: receiverWallet.id,
        // The gateway sends the event to these two users only (#108).
        senderUserId: senderWallet.userId,
        receiverUserId: receiverWallet.userId
      }
    });

    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: {
        walletId: senderWallet.id,
        userId: senderWallet.userId,
        balance: debitRes.newBalance,
        currency: senderWallet.currency
      }
    });

    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: {
        walletId: receiverWallet.id,
        userId: receiverWallet.userId,
        balance: receiverBalance,
        currency: receiverWallet.currency
      }
    });

    // Generate receipt for SEPA transfer
    generateReceipt({
      transactionRef: reference,
      payerUserId: senderWallet.userId,
      payeeUserId: receiverWallet.userId,
      payerEmail: `IBAN:${senderIban}`,
      payeeEmail: `IBAN:${receiverIban}`,
      amount,
      currency,
      description: `SEPA: ${description}`
    });

    res.status(200).json({
      message: 'SEPA Pain.001 XML Credit Transfer successfully validated and processed.',
      transaction
    });

  } catch (error: any) {
    console.error('SEPA processing failure:', error);
    res.status(500).json({ error: 'SEPA processing failed', message: error.message });
  }
});

// Internal endpoint for account-service to bill a subscription fee (#119).
// Money leaves the customer's EUR checking wallet as FinVault revenue (there is
// no receiving customer wallet). Idempotent on `reference`: the same charge sent
// twice (a retried renewal, a double-tapped upgrade) bills once.
app.post('/transactions/internal-fee', requireServiceSecret, async (req, res) => {
  const { userId, amount, description, reference } = req.body || {};
  if (typeof userId !== 'string' || !userId || typeof reference !== 'string' || !reference
      || typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || typeof description !== 'string') {
    return res.status(400).json({ error: 'userId, amount (> 0), description and reference are required' });
  }

  try {
    const already = await prisma.transaction.findUnique({ where: { reference } });
    if (already) return res.status(200).json({ transaction: already, alreadyCharged: true });

    const wallet = await prisma.wallet.findFirst({ where: { userId, type: 'checking', currency: 'EUR' } });
    if (!wallet) return res.status(404).json({ error: 'No EUR checking account to charge' });
    if (wallet.balance < amount) {
      return res.status(402).json({ error: 'Insufficient funds in your checking account', balance: wallet.balance, amount });
    }

    const integrityHash = computeTransactionHash({
      senderWalletId: wallet.id,
      receiverWalletId: 'FINVAULT-FEES',
      amount,
      reference,
      currency: wallet.currency,
    });

    const [transaction, newBalance] = await prisma.$transaction(async (prismaTx) => {
      const debit = await debitWallet(wallet.id, amount, prismaTx);
      const transaction = await prismaTx.transaction.create({
        data: {
          reference,
          senderWalletId: wallet.id,
          receiverWalletId: null,
          amount,
          currency: wallet.currency,
          status: 'confirmed',
          type: 'payment',
          description,
          integrityHash,
        },
      });
      await prismaTx.balanceHistory.create({
        data: { walletId: wallet.id, amount: -amount, balanceAfter: debit.newBalance, reason: description },
      });
      await prismaTx.notification.create({
        data: { userId, title: 'Subscription charged', body: `${description}: €${amount.toFixed(2)} was charged to your checking account.` },
      });
      return [transaction, debit.newBalance] as const;
    });

    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: { walletId: wallet.id, userId, balance: newBalance, currency: wallet.currency },
    });

    res.status(201).json({ transaction, balance: newBalance });
  } catch (error: any) {
    if (error?.message === 'Insufficient balance') {
      return res.status(402).json({ error: 'Insufficient funds in your checking account' });
    }
    console.error('Subscription fee failed:', error);
    res.status(500).json({ error: 'Charging the subscription failed' });
  }
});

// Internal endpoint for invoice-service to execute mandate charges
app.post('/transactions/internal-transfer', async (req, res) => {
  // Verify internal service secret
  const serviceSecret = req.headers['x-service-secret'] as string;
  if (serviceSecret !== (process.env.SERVICE_SECRET || 'finvault-internal-service-secret')) {
    return res.status(403).json({ error: 'Forbidden: Internal endpoint requires service authentication' });
  }

  const { senderWalletId, receiverWalletId, senderUserId, receiverUserId, amount, description, reference: externalRef } = req.body;

  if ((!senderWalletId && !senderUserId) || (!receiverWalletId && !receiverUserId) || !amount || amount <= 0) {
    return res.status(400).json({ error: 'Invalid transfer details' });
  }

  try {
    let senderWallet = null;
    if (senderWalletId) {
      senderWallet = await prisma.wallet.findUnique({
        where: { id: senderWalletId },
        include: { creditLine: true }
      });
    } else if (senderUserId) {
      senderWallet = await prisma.wallet.findFirst({
        where: { userId: senderUserId, type: 'checking', currency: 'EUR' },
        include: { creditLine: true }
      });
    }

    let receiverWallet = null;
    if (receiverWalletId) {
      receiverWallet = await prisma.wallet.findUnique({ where: { id: receiverWalletId } });
    } else if (receiverUserId) {
      receiverWallet = await prisma.wallet.findFirst({
        where: { userId: receiverUserId, type: 'checking', currency: 'EUR' }
      });
    }

    if (!senderWallet || !receiverWallet) {
      return res.status(404).json({ error: 'Sender or Receiver checking wallet not found' });
    }

    let availableCredit = 0.0;
    if (senderWallet.creditLine && ['active', 'suspended'].includes(senderWallet.creditLine.status)) {
      availableCredit = senderWallet.creditLine.creditLimit - senderWallet.creditLine.usedCredit;
    }

    if (senderWallet.balance + availableCredit < amount) {
      return res.status(400).json({ error: 'Insufficient balance for mandate charge' });
    }

    const reference = externalRef || `MND-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;

    const integrityHash = computeTransactionHash({
      senderWalletId: senderWallet.id,
      receiverWalletId: receiverWallet.id,
      amount,
      reference,
      currency: senderWallet.currency
    });

    const [transaction, debitRes, receiverBalance] = await prisma.$transaction(async (prismaTx) => {
      // 1. Debit sender
      const debitRes = await debitWallet(senderWallet.id, amount, prismaTx);
      
      // 2. Credit receiver
      const receiverBalance = await creditWallet(receiverWallet.id, amount, prismaTx);

      // 3. Create transaction log with integrity hash
      const transaction = await prismaTx.transaction.create({
        data: {
          reference,
          senderWalletId: senderWallet.id,
          receiverWalletId: receiverWallet.id,
          amount,
          currency: senderWallet.currency,
          status: 'confirmed',
          type: 'payment',
          description: description || 'Automatische Incasso',
          integrityHash
        }
      });

      // 4. Log sender balance history
      await prismaTx.balanceHistory.create({
        data: {
          walletId: senderWallet.id,
          amount: -amount,
          balanceAfter: debitRes.newBalance,
          reason: description || 'Automatische Incasso'
        }
      });

      // 5. Log receiver balance history
      await prismaTx.balanceHistory.create({
        data: {
          walletId: receiverWallet.id,
          amount,
          balanceAfter: receiverBalance,
          reason: `Ontvangen: ${description || 'Automatische Incasso'}`
        }
      });

      return [transaction, debitRes, receiverBalance];
    });

    // Publish events
    await publishEvent('wallet-transaction-service', {
      type: 'payment.confirmed',
      payload: {
        transactionId: transaction.id,
        reference,
        amount,
        senderWalletId: senderWallet.id,
        receiverWalletId: receiverWallet.id,
        // The gateway sends the event to these two users only (#108).
        senderUserId: senderWallet.userId,
        receiverUserId: receiverWallet.userId
      }
    });

    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: {
        walletId: senderWallet.id,
        userId: senderWallet.userId,
        balance: debitRes.newBalance,
        currency: senderWallet.currency
      }
    });

    await publishEvent('wallet-transaction-service', {
      type: 'balance.updated',
      payload: {
        walletId: receiverWallet.id,
        userId: receiverWallet.userId,
        balance: receiverBalance,
        currency: receiverWallet.currency
      }
    });

    res.status(200).json({ message: 'Internal transfer successful', transaction });
  } catch (error: any) {
    console.error('Internal transfer error:', error);
    res.status(500).json({ error: 'Internal transfer failed', message: error.message });
  }
});

// Expose endpoint to activate or modify credit limits (up to €5000) and toggle status
app.post('/wallets/:walletId/credit-line', requireAuth, async (req, res) => {
  const { walletId } = req.params;
  const { creditLimit, status } = req.body;
  const userId = (req as any).user.userId;

  if (creditLimit !== undefined && (typeof creditLimit !== 'number' || creditLimit < 0 || creditLimit > 5000)) {
    return res.status(400).json({ error: 'Credit limit must be a positive number up to €5000' });
  }

  if (status !== undefined && !['inactive', 'active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Invalid credit line status. Allowed: inactive, active, suspended' });
  }

  try {
    const wallet = await prisma.wallet.findUnique({
      where: { id: walletId },
      include: { creditLine: true }
    });

    if (!wallet) return res.status(404).json({ error: 'Wallet not found' });
    if (wallet.userId !== userId) return res.status(403).json({ error: 'Forbidden' });
    if (wallet.type !== 'checking') {
      return res.status(400).json({ error: 'Credit line can only be activated for checking accounts' });
    }

    // Upsert creditLine
    const creditLine = await prisma.creditLine.upsert({
      where: { walletId },
      create: {
        walletId,
        creditLimit: creditLimit ?? 500.0, // default limit is €500
        interestRate: 0.15, // 15% annual overdraft rate
        status: status ?? 'active',
        usedCredit: 0.0
      },
      update: {
        creditLimit: creditLimit !== undefined ? creditLimit : undefined,
        status: status !== undefined ? status : undefined
      }
    });

    res.status(200).json(creditLine);
  } catch (error: any) {
    console.error('Credit line update error:', error);
    res.status(500).json({ error: 'Failed to update credit line', message: error.message });
  }
});

// =============================================
// REST Endpoints — Card & Savings Goal Support
// =============================================

// This month's spending, from the ledger (#140): a card's spend is its
// wallet's outgoing payments; budgets compare their category's total.
async function spendingThisMonth(userId: string, month = new Date().toISOString().slice(0, 7)) {
  const wallets = await prisma.wallet.findMany({ where: { userId }, select: { id: true } });
  const mine = new Set(wallets.map(w => w.id));
  const { start, end } = monthRange(month);
  const txs = mine.size === 0 ? [] : await prisma.transaction.findMany({
    where: { senderWalletId: { in: [...mine] }, createdAt: { gte: start, lt: end } },
    select: { senderWalletId: true, receiverWalletId: true, amount: true, status: true, description: true },
  });
  return { mine, txs };
}

async function withMonthSpend<T extends { walletId: string }>(userId: string, cards: T[]): Promise<(T & { monthSpend: number })[]> {
  const { mine, txs } = await spendingThisMonth(userId);
  const byWallet = spendByWallet(txs, mine);
  return cards.map(c => ({ ...c, monthSpend: byWallet.get(c.walletId) ?? 0 }));
}

app.get('/cards', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    let cards = await prisma.card.findMany({
      where: {
        wallet: { userId }
      }
    });

    // Self-healing card linkage:
    const travelCard = cards.find(c => c.name === 'Travel Multi-Currency');
    const travelWallet = await prisma.wallet.findFirst({
      where: { userId, type: 'travel', status: 'active' }
    });

    if (travelCard && travelWallet && travelCard.walletId !== travelWallet.id) {
      console.log(`[Wallet Service] Self-healing Travel Multi-Currency card linkage to travel wallet.`);
      await prisma.card.update({
        where: { id: travelCard.id },
        data: { walletId: travelWallet.id }
      });
      // Refresh cards list
      cards = await prisma.card.findMany({
        where: { wallet: { userId } }
      });
    }

    if (cards.length === 0) {
      // Find first checking wallet to link default cards
      const checkingWallet = await prisma.wallet.findFirst({
        where: { userId, type: 'checking', status: 'active' }
      });

      // Find first travel wallet to link Travel Multi-Currency card
      const travelWallet = await prisma.wallet.findFirst({
        where: { userId, type: 'travel', status: 'active' }
      });

      if (checkingWallet) {
        // Auto-create default cards
        const holder = await cardHolderFor((req as any).user.email);
        const travelWalletId = travelWallet ? travelWallet.id : checkingWallet.id;

        cards = [
          await prisma.card.create({
            data: {
              name: 'Everyday Checking',
              kind: 'physical',
              network: 'Visa',
              ...newCardDetails('Visa'),
              holder,
              frozen: false,
              scheme: 'violet',
              walletId: checkingWallet.id,
              monthSpend: 0,
              limit: 2000
            }
          }),
          await prisma.card.create({
            data: {
              name: 'Travel Multi-Currency',
              kind: 'virtual',
              network: 'Mastercard',
              ...newCardDetails('Mastercard'),
              holder,
              frozen: false,
              scheme: 'cyan',
              walletId: travelWalletId,
              monthSpend: 0,
              limit: 2000
            }
          })
        ];
      }
    }

    res.status(200).json(await withMonthSpend(userId, cards));
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve cards', message: error.message });
  }
});

// The customer's plan decides card allowance, designs, limits, interest and
// exchange fees (shared/src/plans.ts, #166–#168). Asked from the account
// service, cached briefly; null when it can't be asked, so callers refuse
// (503) instead of guessing a plan.
const planCache = new Map<string, { plan: string; at: number }>();
async function planOf(userId: string): Promise<string | null> {
  const hit = planCache.get(userId);
  if (hit && Date.now() - hit.at < 30_000) return hit.plan;
  try {
    const r = await fetch(`${ACCOUNT_SERVICE_URL}/users/profile-by-id?id=${encodeURIComponent(userId)}`, { headers: { 'X-Service-Secret': SERVICE_SECRET } });
    if (!r.ok) return null;
    const plan = planKey((await r.json()).plan);
    planCache.set(userId, { plan, at: Date.now() });
    return plan;
  } catch {
    return null;
  }
}
const PLAN_UNAVAILABLE = { error: "Couldn't check your plan right now. Please try again." };

app.post('/cards', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { name, kind, scheme, walletId, limit, holder } = req.body;
  try {
    // Verify wallet belongs to user
    const wallet = await prisma.wallet.findFirst({
      where: { id: walletId, userId }
    });
    if (!wallet) {
      return res.status(404).json({ error: 'Wallet not found' });
    }

    const plan = await planOf(userId);
    if (!plan) return res.status(503).json(PLAN_UNAVAILABLE);
    const cardCount = await prisma.card.count({ where: { wallet: { userId } } });
    const design = typeof scheme === 'string' && scheme ? scheme : 'violet';
    const startLimit = limit === undefined || limit === null || limit === '' ? 2000 : Number(limit);
    const problem = newCardProblem({ plan, cardCount, design, limit: startLimit });
    if (problem) return res.status(problem.status).json({ error: problem.error });

    const network = kind === 'physical' ? 'Visa' : 'Mastercard';
    const details = newCardDetails(network);
    const cardHolder = typeof holder === 'string' && holder.trim() ? holder.trim() : await cardHolderFor((req as any).user.email);
    const card = await prisma.card.create({
      data: {
        name,
        kind,
        network,
        ...details,
        holder: cardHolder,
        frozen: false,
        scheme: design,
        walletId,
        monthSpend: 0.0,
        limit: startLimit
      }
    });

    // Publish card.created event so other services are notified
    await publishWalletEvent({
      type: 'card.created',
      payload: {
        cardId: card.id,
        userId,
        walletId: card.walletId,
        name: card.name,
        last4: card.last4
      }
    });

    res.status(201).json(card);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create card', message: error.message });
  }
});

app.put('/cards/:id/freeze', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { frozen } = req.body;
  try {
    const card = await prisma.card.findFirst({
      where: { id, wallet: { userId } }
    });
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    const updated = await prisma.card.update({
      where: { id },
      data: { frozen }
    });
    res.status(200).json((await withMonthSpend(userId, [updated]))[0]);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to freeze/unfreeze card', message: error.message });
  }
});

app.put('/cards/:id/limit', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { limit } = req.body;
  try {
    const card = await prisma.card.findFirst({
      where: { id, wallet: { userId } }
    });
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    const plan = await planOf(userId);
    if (!plan) return res.status(503).json(PLAN_UNAVAILABLE);
    const wanted = typeof limit === 'string' ? Number(limit) : limit;
    const problem = cardLimitProblem(plan, wanted);
    if (problem) return res.status(problem.status).json({ error: problem.error });

    const updated = await prisma.card.update({
      where: { id },
      data: { limit: wanted }
    });
    res.status(200).json((await withMonthSpend(userId, [updated]))[0]);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update card limit', message: error.message });
  }
});

app.put('/cards/:id/controls', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { contactlessEnabled, foreignEnabled, cashWithdrawalEnabled } = req.body;
  try {
    const card = await prisma.card.findFirst({ where: { id, wallet: { userId } } });
    if (!card) return res.status(404).json({ error: 'Card not found' });

    const data: Record<string, boolean> = {};
    if (typeof contactlessEnabled === 'boolean') data.contactlessEnabled = contactlessEnabled;
    if (typeof foreignEnabled === 'boolean') data.foreignEnabled = foreignEnabled;
    if (typeof cashWithdrawalEnabled === 'boolean') data.cashWithdrawalEnabled = cashWithdrawalEnabled;

    const updated = await prisma.card.update({ where: { id }, data });
    res.status(200).json((await withMonthSpend(userId, [updated]))[0]);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update card controls', message: error.message });
  }
});

// ---- Beneficiaries (#25): saved payees for the transfer flow ----
app.get('/beneficiaries', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    const list = await prisma.beneficiary.findMany({ where: { userId }, orderBy: { lastUsedAt: 'desc' } });
    res.json(list);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to load beneficiaries', message: error.message });
  }
});

app.post('/beneficiaries', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { name, email, iban } = req.body;
  if (!name || String(name).trim() === '' || (!email && !iban) || (email && iban)) {
    return res.status(400).json({ error: 'Provide a name and exactly one of email or IBAN' });
  }
  if (iban && !isValidIbanFormat(normalizeIban(iban))) {
    return res.status(400).json({ error: 'Invalid IBAN format' });
  }
  try {
    const cleanName = String(name).trim();
    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    const cleanIban = iban ? normalizeIban(iban) : null;
    const saved = await prisma.beneficiary.upsert({
      where: cleanEmail
        ? { userId_email: { userId, email: cleanEmail } }
        : { userId_iban: { userId, iban: cleanIban! } },
      update: { name: cleanName, lastUsedAt: new Date() },
      create: { userId, name: cleanName, email: cleanEmail, iban: cleanIban },
    });
    res.status(201).json(saved);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to save beneficiary', message: error.message });
  }
});

app.delete('/beneficiaries/:id', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    const b = await prisma.beneficiary.findUnique({ where: { id: req.params.id } });
    if (!b || b.userId !== userId) return res.status(404).json({ error: 'Beneficiary not found' });
    await prisma.beneficiary.delete({ where: { id: b.id } });
    res.status(204).end();
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete beneficiary', message: error.message });
  }
});

app.get('/goals', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    let goals = await prisma.savingsGoal.findMany({
      where: { userId }
    });

    // No demo goals: they were "saved" money nobody paid in, re-created after
    // every delete (#137). A new user simply has no goals yet.
    res.status(200).json(goals);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve goals', message: error.message });
  }
});

app.post('/goals', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { name, target, hue, icon, due } = req.body;
  try {
    const goal = await prisma.savingsGoal.create({
      data: {
        userId,
        name,
        target: parseFloat(target),
        saved: 0.0,
        hue: parseInt(hue) || 12,
        icon: icon || 'plane',
        due: due || 'No date'
      }
    });
    res.status(201).json(goal);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create goal', message: error.message });
  }
});

app.post('/goals/:id/fund', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { amount } = req.body;
  const fundAmount = parseFloat(amount);

  if (isNaN(fundAmount) || fundAmount <= 0) {
    return res.status(400).json({ error: 'Invalid fund amount' });
  }

  try {
    const goal = await prisma.savingsGoal.findFirst({
      where: { id, userId }
    });
    if (!goal) {
      return res.status(404).json({ error: 'Savings goal not found' });
    }

    const wallet = await prisma.wallet.findFirst({
      where: { userId, type: 'checking', status: 'active' }
    });
    if (!wallet) {
      return res.status(400).json({ error: 'No active checking wallet found' });
    }

    if (wallet.balance < fundAmount) {
      return res.status(400).json({ error: 'Insufficient balance' });
    }

    const newWalletBalance = parseFloat((wallet.balance - fundAmount).toFixed(2));
    const newGoalSaved = parseFloat((goal.saved + fundAmount).toFixed(2));

    const savingsWallet = await prisma.wallet.findFirst({
      where: { userId, type: 'savings', status: 'active' }
    });
    if (!savingsWallet) {
      return res.status(400).json({ error: 'No active savings wallet found' });
    }

    const newSavingsBalance = parseFloat((savingsWallet.balance + fundAmount).toFixed(2));

    const [updatedWallet, updatedGoal, updatedSavingsWallet, savingsHistoryRecord, checkingHistoryRecord, transaction] = await prisma.$transaction([
      prisma.wallet.update({
        where: { id: wallet.id },
        data: { balance: newWalletBalance }
      }),
      prisma.savingsGoal.update({
        where: { id },
        data: { saved: newGoalSaved }
      }),
      prisma.wallet.update({
        where: { id: savingsWallet.id },
        data: { balance: newSavingsBalance }
      }),
      prisma.balanceHistory.create({
        data: {
          walletId: savingsWallet.id,
          amount: fundAmount,
          balanceAfter: newSavingsBalance,
          reason: `Stashed to ${goal.name}`
        }
      }),
      prisma.balanceHistory.create({
        data: {
          walletId: wallet.id,
          amount: -fundAmount,
          balanceAfter: newWalletBalance,
          reason: `Stashed to ${goal.name}`
        }
      }),
      prisma.transaction.create({
        data: {
          reference: `GOAL-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
          senderWalletId: wallet.id,
          receiverWalletId: savingsWallet.id,
          amount: fundAmount,
          currency: 'EUR',
          status: 'confirmed',
          type: 'transfer',
          description: `Stashed to ${goal.name}`
        }
      })
    ]);

    await publishWalletEvent({
      type: 'balance.updated',
      payload: {
        walletId: wallet.id,
        userId,
        balance: newWalletBalance,
        currency: wallet.currency
      }
    });

    await publishWalletEvent({
      type: 'balance.updated',
      payload: {
        walletId: savingsWallet.id,
        userId,
        balance: newSavingsBalance,
        currency: savingsWallet.currency
      }
    });

    await publishWalletEvent({
      type: 'transaction.created',
      payload: {
        transactionId: transaction.id,
        userId,
        amount: fundAmount,
        type: 'transfer',
        description: transaction.description
      }
    });

    res.status(200).json({ wallet: updatedWallet, goal: updatedGoal, transaction });
  } catch (error: any) {
    console.error('Goal funding error:', error);
    res.status(500).json({ error: 'Failed to fund savings goal', message: error.message });
  }
});

app.put('/goals/:id', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { name, target, hue, icon, due } = req.body;

  try {
    const existingGoal = await prisma.savingsGoal.findFirst({
      where: { id, userId }
    });
    if (!existingGoal) {
      return res.status(404).json({ error: 'Savings goal not found' });
    }

    const updatedGoal = await prisma.savingsGoal.update({
      where: { id },
      data: {
        name: name !== undefined ? name : existingGoal.name,
        target: target !== undefined ? parseFloat(target) : existingGoal.target,
        hue: hue !== undefined ? parseInt(hue) : existingGoal.hue,
        icon: icon !== undefined ? icon : existingGoal.icon,
        due: due !== undefined ? due : existingGoal.due
      }
    });

    res.status(200).json(updatedGoal);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update goal', message: error.message });
  }
});

app.delete('/goals/:id', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;

  try {
    const existingGoal = await prisma.savingsGoal.findFirst({
      where: { id, userId }
    });
    if (!existingGoal) {
      return res.status(404).json({ error: 'Savings goal not found' });
    }

    const savedAmount = existingGoal.saved;
    if (savedAmount > 0) {
      const checkingWallet = await prisma.wallet.findFirst({
        where: { userId, type: 'checking', status: 'active' }
      });
      const savingsWallet = await prisma.wallet.findFirst({
        where: { userId, type: 'savings', status: 'active' }
      });

      if (checkingWallet && savingsWallet) {
        // Never more than savings really holds: the old clamp at 0 credited
        // checking with the difference, i.e. created money (#137).
        const refund = goalRefundAmount(savedAmount, savingsWallet.balance);
        const newCheckingBalance = parseFloat((checkingWallet.balance + refund).toFixed(2));
        const newSavingsBalance = parseFloat((savingsWallet.balance - refund).toFixed(2));

        await prisma.$transaction([
          prisma.wallet.update({
            where: { id: checkingWallet.id },
            data: { balance: newCheckingBalance }
          }),
          prisma.wallet.update({
            where: { id: savingsWallet.id },
            data: { balance: newSavingsBalance }
          }),
          prisma.balanceHistory.create({
            data: {
              walletId: checkingWallet.id,
              amount: refund,
              balanceAfter: newCheckingBalance,
              reason: `Refund from deleted goal: ${existingGoal.name}`
            }
          }),
          prisma.balanceHistory.create({
            data: {
              walletId: savingsWallet.id,
              amount: -refund,
              balanceAfter: newSavingsBalance,
              reason: `Goal deleted: ${existingGoal.name}`
            }
          }),
          prisma.transaction.create({
            data: {
              reference: `REFUND-${Math.random().toString(36).substring(2, 9).toUpperCase()}`,
              senderWalletId: savingsWallet.id,
              receiverWalletId: checkingWallet.id,
              amount: refund,
              currency: 'EUR',
              status: 'confirmed',
              type: 'transfer',
              description: `Refund from deleted goal: ${existingGoal.name}`
            }
          }),
          prisma.savingsGoal.delete({
            where: { id }
          })
        ]);

        await publishWalletEvent({
          type: 'balance.updated',
          payload: {
            walletId: checkingWallet.id,
            userId,
            balance: newCheckingBalance,
            currency: checkingWallet.currency
          }
        });

        await publishWalletEvent({
          type: 'balance.updated',
          payload: {
            walletId: savingsWallet.id,
            userId,
            balance: newSavingsBalance,
            currency: savingsWallet.currency
          }
        });
      } else {
        await prisma.savingsGoal.delete({
          where: { id }
        });
      }
    } else {
      await prisma.savingsGoal.delete({
        where: { id }
      });
    }

    res.status(200).json({ status: 'deleted' });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete goal', message: error.message });
  }
});

// =============================================
// Scheduled Payments
// =============================================
app.get('/scheduled-payments', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    const payments = await prisma.scheduledPayment.findMany({
      where: { userId },
      orderBy: { nextRunAt: 'asc' }
    });
    res.status(200).json(payments);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve scheduled payments', message: error.message });
  }
});

// ── Scheduled-payment runner (#140, audit B11) ────────────────────────────
// Payments used to be listed as ACTIVE and never run. Hourly (and shortly
// after boot) every due payment goes through executeTransfer(), the same path
// as a transfer the customer sends by hand. A payment is claimed first — its
// next run moved forward in one conditional update — so two overlapping runs
// can never pay it twice. A failed run (e.g. insufficient balance) is skipped
// until the next period and the customer is told; a one-time payment that
// fails is marked failed.
export async function runScheduledPayments(now = new Date()): Promise<{ paid: number; failed: number }> {
  let paid = 0, failed = 0;
  const due = await prisma.scheduledPayment.findMany({
    where: { status: 'active', nextRunAt: { lte: now } },
    orderBy: { nextRunAt: 'asc' },
    take: 200,
  });
  for (const p of due) {
    const next = nextFutureRun(p.nextRunAt, p.frequency, now);
    const claimed = await prisma.scheduledPayment.updateMany({
      where: { id: p.id, status: 'active', nextRunAt: p.nextRunAt },
      data: next ? { nextRunAt: next, lastRunAt: now } : { status: 'completed', lastRunAt: now },
    });
    if (claimed.count === 0) continue; // another run took it

    const label = p.targetName || p.targetEmail || p.targetIban || 'payee';
    let result: Awaited<ReturnType<typeof executeTransfer>>;
    try {
      result = await executeTransfer({
        userId: p.userId,
        senderEmail: p.ownerEmail || 'scheduled payment',
        senderWalletId: p.sourceWalletId,
        receiverEmail: p.targetEmail || undefined,
        receiverIban: p.targetEmail ? undefined : p.targetIban || undefined,
        amount: p.amount,
        description: p.description || `To ${label}`,
      });
    } catch (err: any) {
      result = { ok: false, status: 500, error: err.message || 'Transfer failed' };
    }

    if (result.ok) {
      paid++;
      await prisma.notification.create({
        data: { userId: p.userId, title: 'Scheduled payment sent', body: `${p.amount.toFixed(2)} ${p.currency} to ${label}.` },
      }).catch(() => {});
    } else {
      failed++;
      if (!next) await prisma.scheduledPayment.update({ where: { id: p.id }, data: { status: 'failed' } }).catch(() => {});
      const body = `${p.amount.toFixed(2)} ${p.currency} to ${label} could not be sent: ${result.error}.${next ? ' We will try again at the next date.' : ''}`;
      await prisma.notification.create({ data: { userId: p.userId, title: 'Scheduled payment failed', body } }).catch(() => {});
      sendPushNotification(p.userId, 'Scheduled payment failed', body);
    }
  }
  return { paid, failed };
}

app.post('/scheduled-payments', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { sourceWalletId, targetEmail, targetIban, targetName, amount, currency, description, frequency, nextRunAt } = req.body;

  if (!sourceWalletId || !amount || amount <= 0 || !frequency || !nextRunAt) {
    return res.status(400).json({ error: 'sourceWalletId, amount, frequency, and nextRunAt are required' });
  }
  if (!targetEmail && !targetIban) {
    return res.status(400).json({ error: 'Either targetEmail or targetIban is required' });
  }
  if (!['once', 'daily', 'weekly', 'monthly'].includes(frequency)) {
    return res.status(400).json({ error: 'frequency must be one of: once, daily, weekly, monthly' });
  }

  try {
    const wallet = await prisma.wallet.findUnique({ where: { id: sourceWalletId } });
    if (!wallet || wallet.userId !== userId) {
      return res.status(404).json({ error: 'Source wallet not found' });
    }

    const payment = await prisma.scheduledPayment.create({
      data: {
        userId,
        sourceWalletId,
        targetEmail: targetEmail || null,
        targetIban: targetIban || null,
        targetName: targetName || '',
        amount,
        currency: currency || 'EUR',
        description: description || '',
        frequency,
        nextRunAt: new Date(nextRunAt),
        ownerEmail: (req as any).user.email || ''
      }
    });
    res.status(201).json(payment);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create scheduled payment', message: error.message });
  }
});

app.put('/scheduled-payments/:id', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { status } = req.body;

  // `cancelled` is what the customer chose; `completed` means it ran (#146).
  if (!status || !['active', 'paused', 'completed', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'status must be one of: active, paused, completed, cancelled' });
  }

  try {
    const existing = await prisma.scheduledPayment.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) {
      return res.status(404).json({ error: 'Scheduled payment not found' });
    }

    const updated = await prisma.scheduledPayment.update({
      where: { id },
      data: { status }
    });
    res.status(200).json(updated);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to update scheduled payment', message: error.message });
  }
});

app.delete('/scheduled-payments/:id', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;

  try {
    const existing = await prisma.scheduledPayment.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) {
      return res.status(404).json({ error: 'Scheduled payment not found' });
    }

    await prisma.scheduledPayment.delete({ where: { id } });
    res.status(200).json({ status: 'deleted' });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete scheduled payment', message: error.message });
  }
});

// =============================================
// Budgets
// =============================================
app.get('/budgets', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const month = (req.query.month as string) || new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ error: 'month must be YYYY-MM' });
  }
  try {
    const budgets = await prisma.budget.findMany({
      where: { userId, month },
      orderBy: { category: 'asc' }
    });
    const { mine, txs } = await spendingThisMonth(userId, month);
    const byCategory = spendByCategory(txs, mine);
    res.status(200).json(budgets.map(b => ({ ...b, currentSpend: byCategory.get(b.category as BudgetCategory) ?? 0 })));
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve budgets', message: error.message });
  }
});

app.post('/budgets', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { category, monthlyLimit, alertThreshold, month } = req.body;

  if (!category || !monthlyLimit || monthlyLimit <= 0) {
    return res.status(400).json({ error: 'category and a positive monthlyLimit are required' });
  }

  const budgetMonth = month || new Date().toISOString().slice(0, 7);

  try {
    const budget = await prisma.budget.upsert({
      where: { userId_category_month: { userId, category, month: budgetMonth } },
      update: { monthlyLimit, alertThreshold: alertThreshold ?? 0.8 },
      create: {
        userId,
        category,
        monthlyLimit,
        alertThreshold: alertThreshold ?? 0.8,
        month: budgetMonth
      }
    });
    res.status(201).json(budget);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create/update budget', message: error.message });
  }
});

app.delete('/budgets/:id', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  try {
    const existing = await prisma.budget.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) {
      return res.status(404).json({ error: 'Budget not found' });
    }
    await prisma.budget.delete({ where: { id } });
    res.status(200).json({ status: 'deleted' });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to delete budget', message: error.message });
  }
});

// =============================================
// Notifications
// =============================================
app.get('/notifications', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    const notifications = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    res.status(200).json(notifications);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve notifications', message: error.message });
  }
});

app.put('/notifications/:id/read', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  try {
    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing || existing.userId !== userId) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    const updated = await prisma.notification.update({
      where: { id },
      data: { read: true }
    });
    res.status(200).json(updated);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to mark notification as read', message: error.message });
  }
});

app.put('/notifications/read-all', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    await prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true }
    });
    res.status(200).json({ status: 'all read' });
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to mark all as read', message: error.message });
  }
});

// =============================================
// Disputes
// =============================================
app.get('/disputes', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  try {
    const disputes = await prisma.dispute.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' }
    });
    res.status(200).json(disputes);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to retrieve disputes', message: error.message });
  }
});

app.post('/disputes', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { transactionId, reason } = req.body;

  if (!transactionId || !reason) {
    return res.status(400).json({ error: 'transactionId and reason are required' });
  }

  try {
    const wallets = await prisma.wallet.findMany({ where: { userId } });
    const walletIds = wallets.map(w => w.id);
    const tx = await prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!tx || (!walletIds.includes(tx.senderWalletId || '') && !walletIds.includes(tx.receiverWalletId || ''))) {
      return res.status(404).json({ error: 'Transaction not found' });
    }

    const existing = await prisma.dispute.findFirst({ where: { transactionId, userId } });
    if (existing) {
      return res.status(409).json({ error: 'A dispute already exists for this transaction' });
    }

    const dispute = await prisma.dispute.create({
      data: { userId, transactionId, reason }
    });

    await prisma.notification.create({
      data: {
        userId,
        title: 'Dispute opened',
        body: `Your dispute for transaction ${tx.reference} has been received and is under review.`
      }
    });

    res.status(201).json(dispute);
  } catch (error: any) {
    res.status(500).json({ error: 'Failed to create dispute', message: error.message });
  }
});

// =============================================
// FX Exchange
// =============================================
app.get('/fx/rates', requireAuth, async (_req, res) => {
  res.status(200).json(rateTable());
});

// This month's exchange volume (FX- and FXFEE- payments from the user's wallets), in EUR (#168).
async function exchangedThisMonthEur(userId: string, now = new Date()): Promise<number> {
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const mine = (await prisma.wallet.findMany({ where: { userId }, select: { id: true } })).map(w => w.id);
  const payments = await prisma.transaction.findMany({
    where: { reference: { startsWith: 'FX' }, createdAt: { gte: monthStart }, senderWalletId: { in: mine } },
    select: { amount: true, currency: true },
  });
  return exchangedEur(payments);
}

// What an exchange would cost and buy, before the customer confirms (#168).
app.get('/fx/quote', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { fromWalletId, toWalletId, toCurrency } = req.query as Record<string, string>;
  const amount = Number(req.query.amount);
  try {
    const [fromWallet, found] = await Promise.all([
      fromWalletId ? prisma.wallet.findUnique({ where: { id: fromWalletId } }) : null,
      toWalletId ? prisma.wallet.findUnique({ where: { id: toWalletId } }) : null,
    ]);
    // Without a wallet yet (the pocket opens with the first exchange), quote by currency.
    const toWallet = found ?? (!toWalletId && toCurrency ? { id: 'new', userId, currency: String(toCurrency).toUpperCase(), balance: 0, status: 'active' } : null);
    const problem = fxProblem({ userId, from: fromWallet, to: toWallet, amount });
    if (problem && problem.error !== 'Insufficient balance') return res.status(problem.status).json({ error: problem.error });
    const plan = await planOf(userId);
    if (!plan) return res.status(503).json(PLAN_UNAVAILABLE);
    const quote = fxQuote({ plan, amount, from: fromWallet!.currency, to: toWallet!.currency, usedEur: await exchangedThisMonthEur(userId) });
    if (!quote) return res.status(400).json({ error: 'Exchange rate not available' });
    res.status(200).json({ ...quote, plan, fromCurrency: fromWallet!.currency, toCurrency: toWallet!.currency });
  } catch (error: any) {
    res.status(500).json({ error: 'Quote failed', message: error.message });
  }
});

app.post('/fx/exchange', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { fromWalletId, toWalletId, amount, fromCurrency, toCurrency } = req.body;

  if (!fromWalletId || !toWalletId) {
    return res.status(400).json({ error: 'fromWalletId and toWalletId are required' });
  }

  try {
    const [fromWallet, toWallet] = await Promise.all([
      prisma.wallet.findUnique({ where: { id: fromWalletId } }),
      prisma.wallet.findUnique({ where: { id: toWalletId } }),
    ]);

    // The wallets, not the request, decide the currencies (lib: fx.ts).
    const problem = fxProblem({ userId, from: fromWallet, to: toWallet, amount, fromCurrency, toCurrency });
    if (problem || !fromWallet || !toWallet) return res.status(problem?.status ?? 404).json({ error: problem?.error ?? 'Wallet not found' });

    // The plan's fee-free allowance decides the fee (#168); it comes out of `amount`.
    const plan = await planOf(userId);
    if (!plan) return res.status(503).json(PLAN_UNAVAILABLE);
    const quote = fxQuote({ plan, amount, from: fromWallet.currency, to: toWallet.currency, usedEur: await exchangedThisMonthEur(userId) });
    if (!quote || quote.toAmount <= 0) return res.status(400).json({ error: 'This amount is too small to exchange' });
    const { rate, fee, netAmount } = quote;
    const convertedAmount = quote.toAmount;
    const ref = `FX-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;

    await prisma.$transaction(async (tx) => {
      // Conditional debit: two exchanges at once can't both spend the same balance.
      const debit = await tx.wallet.updateMany({ where: { id: fromWallet.id, balance: { gte: amount } }, data: { balance: { decrement: amount } } });
      if (debit.count !== 1) throw new Error('Insufficient balance');
      const credited = await tx.wallet.update({ where: { id: toWallet.id }, data: { balance: { increment: convertedAmount } } });
      const debited = await tx.wallet.findUniqueOrThrow({ where: { id: fromWallet.id } });
      await tx.transaction.create({
        data: {
          reference: ref,
          senderWalletId: fromWallet.id,
          receiverWalletId: toWallet.id,
          amount: netAmount,
          currency: fromWallet.currency,
          status: 'confirmed',
          type: 'transfer',
          description: `FX exchange: ${netAmount} ${fromWallet.currency} → ${convertedAmount} ${toWallet.currency} @ ${rate}`
        }
      });
      if (fee > 0) {
        await tx.transaction.create({
          data: {
            reference: `FXFEE-${ref.slice(3)}`,
            senderWalletId: fromWallet.id,
            receiverWalletId: null,
            amount: fee,
            currency: fromWallet.currency,
            status: 'confirmed',
            type: 'payment',
            description: `Exchange fee (${plan} plan, above the fee-free allowance)`
          }
        });
      }
      await tx.balanceHistory.create({ data: { walletId: fromWallet.id, amount: -amount, balanceAfter: debited.balance, reason: `FX exchange to ${toWallet.currency}` } });
      await tx.balanceHistory.create({ data: { walletId: toWallet.id, amount: convertedAmount, balanceAfter: credited.balance, reason: `FX exchange from ${fromWallet.currency}` } });
    });

    res.status(200).json({ reference: ref, rate, fromAmount: amount, fee, netAmount, toAmount: convertedAmount, freeLeftEur: quote.freeLeftEur, fromCurrency: fromWallet.currency, toCurrency: toWallet.currency });
  } catch (error: any) {
    res.status(500).json({ error: 'Exchange failed', message: error.message });
  }
});

// =============================================
// Round-up Savings
// =============================================
app.post('/goals/:id/round-up', requireAuth, async (req, res) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const { transactionAmount } = req.body;

  if (!transactionAmount || transactionAmount <= 0) {
    return res.status(400).json({ error: 'transactionAmount is required' });
  }

  const roundUp = parseFloat((Math.ceil(transactionAmount) - transactionAmount).toFixed(2));
  if (roundUp === 0) {
    return res.status(200).json({ roundUp: 0, message: 'No round-up needed' });
  }

  try {
    const goal = await prisma.savingsGoal.findUnique({ where: { id } });
    if (!goal || goal.userId !== userId) return res.status(404).json({ error: 'Goal not found' });

    const checkingWallet = await prisma.wallet.findFirst({ where: { userId, type: 'checking', status: 'active' } });
    const savingsWallet = await prisma.wallet.findFirst({ where: { userId, type: 'savings', status: 'active' } });
    if (!checkingWallet || !savingsWallet) return res.status(400).json({ error: 'Checking or savings wallet not found' });
    if (checkingWallet.balance < roundUp) return res.status(400).json({ error: 'Insufficient balance for round-up' });

    const newCheckBal = parseFloat((checkingWallet.balance - roundUp).toFixed(2));
    const newSavBal = parseFloat((savingsWallet.balance + roundUp).toFixed(2));
    const newSaved = parseFloat((goal.saved + roundUp).toFixed(2));

    await prisma.$transaction([
      prisma.wallet.update({ where: { id: checkingWallet.id }, data: { balance: newCheckBal } }),
      prisma.wallet.update({ where: { id: savingsWallet.id }, data: { balance: newSavBal } }),
      prisma.savingsGoal.update({ where: { id }, data: { saved: newSaved } }),
      prisma.balanceHistory.create({ data: { walletId: checkingWallet.id, amount: -roundUp, balanceAfter: newCheckBal, reason: `Round-up to ${goal.name}` } }),
      prisma.balanceHistory.create({ data: { walletId: savingsWallet.id, amount: roundUp, balanceAfter: newSavBal, reason: `Round-up to ${goal.name}` } }),
    ]);

    res.status(200).json({ roundUp, newSaved, goalTarget: goal.target });
  } catch (error: any) {
    res.status(500).json({ error: 'Round-up failed', message: error.message });
  }
});

async function startRabbitConsumer() {
  try {
    const queueName = 'wallet_service_queue';
    const topics = ['events.account.created', 'events.account.frozen'];
    
    await consumeRabbitQueue(queueName, topics, async (envelope) => {
      console.log(`[Wallet Service RabbitMQ] Processing dynamic queue message: ${envelope.event.type}`);
      
      const { type, payload } = envelope.event;
      
      if (type === 'account.created') {
        const { userId, email } = payload as any;
        try {
          await createDefaultWalletsAndCardsForUser(userId, email);
          console.log(`[Wallet Service RabbitMQ] Successfully handled account.created for user ${userId}`);
        } catch (error: any) {
          console.error(`[Wallet Service RabbitMQ] Failed to process account.created:`, error.message);
        }
      } else if (type === 'account.frozen') {
        const { userId } = payload as any;
        await prisma.wallet.updateMany({
          where: { userId },
          data: { status: 'frozen' }
        });
        console.log(`[Wallet Service RabbitMQ] Frozen all wallets for user ${userId}`);
      }
    });
  } catch (error: any) {
    console.error('[Wallet Service RabbitMQ] Failed to start RabbitMQ consumer:', error.message);
  }
}

async function healSeedAccountsWithRetry(retries = 10, delayMs = 3000) {
  const seedEmails = ['admin@finvault.com', 'test@finvault.com'];
  for (const email of seedEmails) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        const res = await fetch(`${ACCOUNT_SERVICE_URL}/users/profile-by-email?email=${encodeURIComponent(email)}`, { headers: { 'X-Service-Secret': SERVICE_SECRET } });
        if (res.ok) {
          const user = await res.json();
          console.log(`[Wallet Service Startup] Reconciling seed account wallets/cards for ${email}`);
          await createDefaultWalletsAndCardsForUser(user.id, email);
          break;
        } else if (res.status === 404) {
          console.log(`[Wallet Service Startup] Seed account ${email} not found in account-service (Attempt ${attempt}/${retries})`);
        }
      } catch (err: any) {
        console.error(`[Wallet Service Startup] Error connecting to account-service for ${email} (Attempt ${attempt}/${retries}):`, err.message);
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

const interestDeps: InterestDeps = {
  savingsWallets: () => prisma.wallet.findMany({ where: { type: 'savings', status: 'active' } }),
  planOf,
  alreadyPaid: async reference => !!(await prisma.transaction.findUnique({ where: { reference } })),
  pay: async (wallet, amount, reference, description) => {
    const integrityHash = computeTransactionHash({ senderWalletId: 'FINVAULT-INTEREST', receiverWalletId: wallet.id, amount, reference, currency: wallet.currency });
    const balance = await prisma.$transaction(async tx => {
      const credited = await tx.wallet.update({ where: { id: wallet.id }, data: { balance: { increment: amount } } });
      await tx.transaction.create({ data: { reference, senderWalletId: null, receiverWalletId: wallet.id, amount, currency: wallet.currency, status: 'confirmed', type: 'deposit', description, integrityHash } });
      await tx.balanceHistory.create({ data: { walletId: wallet.id, amount, balanceAfter: credited.balance, reason: description } });
      await tx.notification.create({ data: { userId: wallet.userId, title: 'Interest paid', body: `${description}: €${amount.toFixed(2)} was added to your savings.` } });
      return credited.balance;
    });
    await publishWalletEvent({ type: 'balance.updated', payload: { walletId: wallet.id, userId: wallet.userId, balance, currency: wallet.currency } });
  },
};

let walletRetries = 8;
const startWallet = () => {
  const srv = app.listen(PORT, () => {
    console.log(`[Wallet & Transaction Service] running on http://localhost:${PORT}`);
    startRabbitConsumer();
    healSeedAccountsWithRetry();
    // Scheduled payments (#140): hourly, and once shortly after boot.
    const runScheduled = () => runScheduledPayments()
      .then(r => { if (r.paid || r.failed) console.log(`[Wallet Service] Scheduled payments: ${r.paid} paid, ${r.failed} failed`); })
      .catch((err: any) => console.error('[Wallet Service] Scheduled-payment run failed:', err.message));
    setTimeout(runScheduled, 30_000).unref();
    setInterval(runScheduled, 60 * 60 * 1000).unref();

    // Savings interest (#167): hourly; each month is paid once, early on the 1st.
    const runInterest = () => runMonthlyInterest(interestDeps)
      .then(r => { if (r.paid || r.skipped) console.log(`[Wallet Service] Interest: ${r.paid} paid, ${r.skipped} left for the next run`); })
      .catch((err: any) => console.error('[Wallet Service] Interest run failed:', err.message));
    setTimeout(runInterest, 45_000).unref();
    setInterval(runInterest, 60 * 60 * 1000).unref();

    // Wallets from before #98 hold account numbers the validator rejects.
    repairInvalidIbans(prisma as unknown as IbanRepairClient)
      .then((r) => {
        if (r.wallets > 0) {
          console.log(`[Wallet Service] ${r.wallets} wallet(s) had an invalid IBAN and were given a valid one (${r.beneficiaries} saved payee(s) and ${r.scheduledPayments} scheduled payment(s) followed).`);
        }
      })
      .catch((err: any) => console.error('[Wallet Service] Repairing invalid IBANs failed:', err.message));
  });
  srv.once('error', (e: any) => {
    srv.close();
    if (e.code === 'EADDRINUSE' && walletRetries-- > 0) {
      console.log(`[Wallet Service] port ${PORT} busy, retrying in 600ms...`);
      setTimeout(startWallet, 600);
    } else { console.error(e); process.exit(1); }
  });
  const shutdown = () => {
    (srv as any).closeAllConnections?.();
    srv.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500);
  };
  process.removeAllListeners('SIGTERM');
  process.removeAllListeners('SIGINT');
  process.on('SIGTERM', shutdown);
  process.on('SIGINT',  shutdown);
};
startWallet();
