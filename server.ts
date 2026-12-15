import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PLAN_PRICES_TRY: Record<string, { monthly: number; yearly: number; name: string }> = {
  atolye: { monthly: 1490, yearly: 14900, name: 'WARPKNITT Atölye Paketi' },
  pro: { monthly: 2990, yearly: 29900, name: 'WARPKNITT Profesyonel 3D CAD' },
  kurumsal: { monthly: 6490, yearly: 64900, name: 'WARPKNITT Kurumsal Fabrika' },
};

function buildIyzicoAuthHeader(
  apiKey: string,
  secretKey: string,
  uriPath: string,
  requestBodyJson: string,
  randomKey: string
): string {
  const payload = `${randomKey}${uriPath}${requestBodyJson}`;
  const signature = crypto
    .createHmac('sha256', secretKey)
    .update(payload, 'utf8')
    .digest('hex');
  const authString = `apiKey:${apiKey}&randomKey:${randomKey}&signature:${signature}`;
  return `IYZWSv2 ${Buffer.from(authString, 'utf8').toString('base64')}`;
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, serverTimeMs: Date.now() });
  });

  // Authoritative server clock for tamper-resistant 15-minute demo sessions
  app.post('/api/demo/clock', (_req, res) => {
    res.json({ serverTimeMs: Date.now(), demoDurationMs: 15 * 60 * 1000 });
  });

  // Reports Turkish iyzico payment infrastructure readiness without exposing secrets
  app.get('/api/billing/status', (_req, res) => {
    const iyzicoConfigured = Boolean(
      process.env.IYZICO_API_KEY?.trim() && process.env.IYZICO_SECRET_KEY?.trim()
    );
    res.json({
      provider: 'iyzico',
      iyzicoConfigured,
      bankTransferAvailable: true,
    });
  });

  // Server-side iyzico Checkout Form Initialize (3D Secure & Taksit destekli)
  app.post('/api/billing/checkout', async (req, res) => {
    try {
      const { plan, billingCycle, email, fullName, phone, company } = req.body ?? {};
      const safePlan = typeof plan === 'string' && plan in PLAN_PRICES_TRY ? plan : null;
      const safeCycle = billingCycle === 'yearly' ? 'yearly' : 'monthly';
      const safeEmail = typeof email === 'string' ? email.trim() : '';
      const safeName = typeof fullName === 'string' ? fullName.trim() : '';

      if (!safePlan) {
        return res.status(400).json({ error: 'Geçersiz abonelik paketi seçildi.' });
      }
      if (!safeEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
        return res.status(400).json({ error: 'Geçerli bir e-posta adresi girin.' });
      }

      const apiKey = process.env.IYZICO_API_KEY?.trim();
      const secretKey = process.env.IYZICO_SECRET_KEY?.trim();
      const baseUrl = (process.env.IYZICO_BASE_URL?.trim() || 'https://sandbox-api.iyzipay.com').replace(
        /\/+$/,
        ''
      );

      if (!apiKey || !secretKey) {
        return res.status(200).json({
          mode: 'manual_required',
          message:
            'iyzico sanal POS API anahtarları henüz sunucu ortamına tanımlanmamış. Havale / EFT talep formunu kullanarak hızlıca yönetici onayı alabilirsiniz.',
        });
      }

      const planMeta = PLAN_PRICES_TRY[safePlan];
      const priceValue = (safeCycle === 'yearly' ? planMeta.yearly : planMeta.monthly).toFixed(2);
      const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
      const conversationId = `wk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const nameParts = (safeName || 'WARPKNITT Üye').split(/\s+/);
      const firstName = nameParts[0] || 'WARPKNITT';
      const surname = nameParts.slice(1).join(' ') || 'Üye';
      const clientIp =
        (typeof req.headers['x-forwarded-for'] === 'string'
          ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
          : req.socket.remoteAddress) || '85.34.78.112';

      const uriPath = '/payment/iyzipos/checkoutform/initialize/auth/ecom';
      const payloadObj = {
        locale: 'tr',
        conversationId,
        price: priceValue,
        paidPrice: priceValue,
        currency: 'TRY',
        basketId: `B_${safePlan}_${safeCycle}`,
        paymentGroup: 'SUBSCRIPTION',
        callbackUrl: `${appUrl}/api/billing/iyzico-callback`,
        enabledInstallments: [1, 2, 3, 6, 9, 12],
        buyer: {
          id: `BY_${conversationId}`,
          name: firstName,
          surname,
          gsmNumber: typeof phone === 'string' && phone.trim() ? phone.trim() : '+905000000000',
          email: safeEmail,
          identityNumber: '11111111111',
          registrationAddress: company ? `${String(company).slice(0, 120)}, Türkiye` : 'Türkiye',
          ip: clientIp,
          city: 'Istanbul',
          country: 'Turkey',
        },
        shippingAddress: {
          contactName: safeName || 'WARPKNITT Üye',
          city: 'Istanbul',
          country: 'Turkey',
          address: company ? `${String(company).slice(0, 120)}, Türkiye` : 'Türkiye',
        },
        billingAddress: {
          contactName: safeName || 'WARPKNITT Üye',
          city: 'Istanbul',
          country: 'Turkey',
          address: company ? `${String(company).slice(0, 120)}, Türkiye` : 'Türkiye',
        },
        basketItems: [
          {
            id: `WK_${safePlan.toUpperCase()}`,
            name: `${planMeta.name} (${safeCycle === 'yearly' ? 'Yıllık' : 'Aylık'})`,
            category1: 'Yazılım Lisansı',
            itemType: 'VIRTUAL',
            price: priceValue,
          },
        ],
      };

      const bodyJson = JSON.stringify(payloadObj);
      const randomKey = `${Date.now()}${Math.floor(Math.random() * 100000)}`;
      const authHeader = buildIyzicoAuthHeader(apiKey, secretKey, uriPath, bodyJson, randomKey);

      const iyziResp = await fetch(`${baseUrl}${uriPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
          'x-iyzi-rnd': randomKey,
        },
        body: bodyJson,
      });

      const iyziData = (await iyziResp.json()) as {
        status?: string;
        paymentPageUrl?: string;
        token?: string;
        errorMessage?: string;
      };

      if (!iyziResp.ok || iyziData.status !== 'success' || !iyziData.paymentPageUrl) {
        return res.status(502).json({
          error: iyziData.errorMessage || 'iyzico ödeme formu başlatılamadı.',
        });
      }

      return res.json({
        mode: 'iyzico',
        token: iyziData.token,
        paymentPageUrl: iyziData.paymentPageUrl,
      });
    } catch (err) {
      console.error('iyzico checkout error:', err);
      return res.status(500).json({ error: 'iyzico ödeme oturumu başlatılırken hata oluştu.' });
    }
  });

  // iyzico 3D Secure / Checkout Form callback receiver
  app.post('/api/billing/iyzico-callback', async (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const appUrl = (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
    if (!token) {
      return res.redirect(`${appUrl}/?payment=cancelled`);
    }
    const apiKey = process.env.IYZICO_API_KEY?.trim();
    const secretKey = process.env.IYZICO_SECRET_KEY?.trim();
    const baseUrl = (process.env.IYZICO_BASE_URL?.trim() || 'https://sandbox-api.iyzipay.com').replace(
      /\/+$/,
      ''
    );

    if (!apiKey || !secretKey) {
      return res.redirect(`${appUrl}/?payment=pending`);
    }

    try {
      const uriPath = '/payment/iyzipos/checkoutform/auth/ecom/detail';
      const bodyJson = JSON.stringify({ locale: 'tr', token });
      const randomKey = `${Date.now()}${Math.floor(Math.random() * 100000)}`;
      const authHeader = buildIyzicoAuthHeader(apiKey, secretKey, uriPath, bodyJson, randomKey);

      const verifyResp = await fetch(`${baseUrl}${uriPath}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
          'x-iyzi-rnd': randomKey,
        },
        body: bodyJson,
      });
      const result = (await verifyResp.json()) as { status?: string; paymentStatus?: string };
      if (result.status === 'success' && result.paymentStatus === 'SUCCESS') {
        return res.redirect(`${appUrl}/?payment=success`);
      }
      return res.redirect(`${appUrl}/?payment=failed`);
    } catch {
      return res.redirect(`${appUrl}/?payment=error`);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WARPKNITT CAD server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server boot error:', err);
  process.exit(1);
});
