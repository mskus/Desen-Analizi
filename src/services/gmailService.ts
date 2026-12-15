import { collection, doc, onSnapshot, orderBy, query, setDoc, limit } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { GmailMessageSummary, MailLogRecord } from '../types';

export class GmailAuthExpiredError extends Error {
  constructor(message = 'Gmail oturum süresi doldu. Lütfen yeniden bağlanın.') {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

export interface EmailTemplatePayload {
  to: string;
  subject: string;
  bodyText: string;
  templateType: MailLogRecord['templateType'];
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeRfc2047Subject(subject: string): string {
  const bytes = new TextEncoder().encode(subject);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildHtmlEmailWrapper(subject: string, bodyText: string): string {
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map(
      (block) =>
        `<p style="margin:0 0 14px;color:#e2e8f0;font-size:14px;line-height:1.65;">${escapeHtml(block).replace(
          /\n/g,
          '<br/>'
        )}</p>`
    )
    .join('');

  return `<!doctype html>
<html lang="tr">
<body style="margin:0;padding:24px;background:#070a12;font-family:Arial,Helvetica,sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#0f172a;border:1px solid #1e293b;border-radius:12px;overflow:hidden;">
    <div style="padding:18px 24px;border-bottom:1px solid #1e293b;background:#0b1120;">
      <div style="font-size:16px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">WARPKNITT CAD · TMK TEKSTİL</div>
      <div style="font-size:12px;color:#38bdf8;margin-top:4px;">${escapeHtml(subject)}</div>
    </div>
    <div style="padding:24px;">
      ${paragraphs}
    </div>
    <div style="padding:14px 24px;border-top:1px solid #1e293b;background:#0b1120;font-size:11px;color:#64748b;">
      Bu e-posta WARPKNITT CAD Yönetici İletişim Merkezi üzerinden gönderilmiştir.
    </div>
  </div>
</body>
</html>`;
}

function buildMimeMessage(to: string, subject: string, bodyText: string): string {
  const boundary = `warpknitt_${Date.now().toString(36)}`;
  const html = buildHtmlEmailWrapper(subject, bodyText);
  const lines = [
    `To: ${to.trim()}`,
    `Subject: ${encodeRfc2047Subject(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    bodyText,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    html,
    '',
    `--${boundary}--`,
  ];
  return encodeBase64UrlUtf8(lines.join('\r\n'));
}

export function generateEmailTemplate(
  type: MailLogRecord['templateType'],
  context: {
    recipientName?: string;
    planLabel?: string;
    roleLabel?: string;
    expiresAtText?: string;
    appUrl?: string;
  }
): { subject: string; bodyText: string } {
  const name = context.recipientName?.trim() || 'Değerli Kullanıcı';
  const appUrl = context.appUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const plan = context.planLabel || 'Profesyonel 3D CAD';
  const role = context.roleLabel || 'Pro Tasarımcı';

  switch (type) {
    case 'invite':
      return {
        subject: 'WARPKNITT CAD Hesap Davetiniz ve Ön Yetkilendirmeniz Hazır',
        bodyText: `Merhaba ${name},\n\nWARPKNITT CAD (TMK TEKSTİL) çözgülü örme tasarım platformuna davet edildiniz.\n\nAtanan Rol: ${role}\nTanımlı Paket: ${plan}\n\nAşağıdaki bağlantı üzerinden Google hesabınızla veya bu e-posta adresinizle kayıt olduğunuzda yetkileriniz otomatik olarak tanımlanacaktır:\n${appUrl}\n\nİyi çalışmalar dileriz,\nWARPKNITT CAD Yönetimi`,
      };
    case 'activation':
      return {
        subject: `WARPKNITT CAD Üyeliğiniz Aktifleştirildi (${plan})`,
        bodyText: `Merhaba ${name},\n\nÖdeme/abonelik talebiniz yönetici tarafından onaylanmıştır.\n\nAktif Paket: ${plan}\nRol: ${role}${
          context.expiresAtText ? `\nGeçerlilik Tarihi: ${context.expiresAtText}` : ''
        }\n\nŞimdi platforma giriş yaparak çözgülü örme desen simülasyonu, Hedef Tel & Taar Planlayıcı ve bulut kütüphane özelliklerini kullanabilirsiniz:\n${appUrl}\n\nİyi çalışmalar dileriz,\nWARPKNITT Yönetimi`,
      };
    case 'role_update':
      return {
        subject: 'WARPKNITT CAD Hesap Yetkileriniz Güncellendi',
        bodyText: `Merhaba ${name},\n\nWARPKNITT CAD hesabınızın rol ve modül yetkileri yönetici tarafından güncellenmiştir.\n\nYeni Rol: ${role}\nPaket: ${plan}\n\nDeğişiklikler hesabınıza anlık olarak yansıtılmıştır:\n${appUrl}\n\nİyi çalışmalar,\nWARPKNITT CAD Yönetimi`,
      };
    case 'security_alert':
      return {
        subject: 'WARPKNITT CAD Güvenlik Bildirimi',
        bodyText: `Merhaba ${name},\n\nHesabınız veya sistem oturumunuzla ilgili bir güvenlik işlemi gerçekleştirildi. Bu işlem sizin bilginiz dışında gerçekleştiyse lütfen derhal yönetici ile iletişime geçin ve parolanızı güncelleyin.\n\nPlatform Adresi: ${appUrl}\n\nWARPKNITT CAD Güvenlik Ekibi`,
      };
    case 'custom':
    default:
      return {
        subject: 'WARPKNITT CAD Bilgilendirme',
        bodyText: `Merhaba ${name},\n\n\n\nSaygılarımızla,\nWARPKNITT CAD Yönetimi`,
      };
  }
}

export async function sendGmailNotification(
  accessToken: string,
  senderEmail: string,
  payload: EmailTemplatePayload
): Promise<{ messageId: string }> {
  const raw = buildMimeMessage(payload.to, payload.subject, payload.bodyText);
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (res.status === 401 || res.status === 403) {
    throw new GmailAuthExpiredError();
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gmail gönderimi başarısız (${res.status}): ${errText.slice(0, 160)}`);
  }

  const data = (await res.json()) as { id?: string };
  const messageId = data.id || `msg_${Date.now()}`;

  // Record audit log in Firestore mail_logs
  const logId = `mail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record: MailLogRecord = {
    id: logId,
    to: payload.to.trim(),
    subject: payload.subject.trim(),
    templateType: payload.templateType,
    sentBy: senderEmail,
    sentAt: new Date().toISOString(),
    gmailMessageId: messageId,
    summary: payload.bodyText.slice(0, 180),
  };

  try {
    await setDoc(doc(db, 'mail_logs', logId), record);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `mail_logs/${logId}`);
  }

  return { messageId };
}

export async function fetchRecentGmailMessages(
  accessToken: string,
  searchQuery = '',
  maxResults = 15
): Promise<GmailMessageSummary[]> {
  const params = new URLSearchParams({ maxResults: String(maxResults) });
  if (searchQuery.trim()) {
    params.set('q', searchQuery.trim());
  }

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (listRes.status === 401 || listRes.status === 403) {
    throw new GmailAuthExpiredError();
  }
  if (!listRes.ok) {
    throw new Error(`Gmail mesaj listesi alınamadı (${listRes.status})`);
  }

  const listData = (await listRes.json()) as { messages?: { id: string; threadId: string }[] };
  const items = listData.messages || [];
  if (items.length === 0) return [];

  const details = await Promise.all(
    items.slice(0, maxResults).map(async (item): Promise<GmailMessageSummary | null> => {
      try {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );
        if (!msgRes.ok) return null;
        const msgData = (await msgRes.json()) as {
          id: string;
          threadId: string;
          snippet?: string;
          labelIds?: string[];
          payload?: { headers?: { name: string; value: string }[] };
        };
        const headers = msgData.payload?.headers || [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

        return {
          id: msgData.id,
          threadId: msgData.threadId,
          from: getHeader('From'),
          to: getHeader('To'),
          subject: getHeader('Subject') || '(Konusuz)',
          date: getHeader('Date'),
          snippet: msgData.snippet || '',
          labelIds: msgData.labelIds || [],
        };
      } catch {
        return null;
      }
    })
  );

  return details.filter((m): m is GmailMessageSummary => m !== null);
}

export function subscribeToMailLogs(callback: (logs: MailLogRecord[]) => void): () => void {
  const q = query(collection(db, 'mail_logs'), orderBy('sentAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => d.data() as MailLogRecord));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'mail_logs');
      callback([]);
    }
  );
}
