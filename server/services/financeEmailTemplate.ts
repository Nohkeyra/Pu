import { escapeHtml, type NotifyLang } from '../emailService.js';
import { FINANCE_REQUEST_DAYS } from '../../src/lib/financeEmailApproval.js';
import type { FinanceRequestMail } from './financeEmail.js';

/**
 * Where the page behind the link lives. This server serves the web app too, always in its own
 * version, so the page is there the moment a request can be mailed. The Vercel copy can be older.
 * The token stays after '#', so no server log ever holds it.
 */
function answerUrl(token: string, lang: NotifyLang): string {
  const origin = (process.env.PUBLIC_WEB_ORIGIN || 'https://restoran-wawasan-bio.onrender.com').replace(/\/+$/, '');
  return `${origin}/#/kewangan?t=${token}&l=${lang}`;
}

/** Asks a finance office for its yes. Short: who asks, what comes, one button. */
export function buildFinanceRequestMessage(mail: FinanceRequestMail) {
  const { lang } = mail;
  const bm = lang === 'bm';
  const company = mail.company || (bm ? 'pelanggan kami' : 'our customer');
  const who = mail.requester ? (bm ? `${mail.requester} dari ${company}` : `${mail.requester} of ${company}`) : company;
  const subject = bm
    ? `${mail.isReminder ? 'Ingatan: ' : ''}Boleh kami hantar invois ${company} ke e-mel ini?`
    : `${mail.isReminder ? 'Reminder: ' : ''}May we send the invoices of ${company} here?`;
  const heading = bm ? 'Boleh kami hantar invois ke sini?' : 'May we send the invoices here?';
  const lines = bm
    ? [
        `${who} minta invois katering daripada Restoran Wawasan dihantar terus ke ${mail.to}.`,
        'Tiada invois dihantar ke sini sebelum anda terima.',
      ]
    : [
        `${who} asked Restoran Wawasan to send its catering invoices straight to ${mail.to}.`,
        'No invoice comes here before you accept.',
      ];
  const button = bm ? 'Terima atau tolak' : 'Accept or decline';
  const footer = bm
    ? `Bukan urusan anda? Abaikan e-mel ini. Pautan ini sah selama ${FINANCE_REQUEST_DAYS} hari.${mail.isReminder ? ' Ini ingatan terakhir.' : ''}`
    : `Not for you? Ignore this e-mail. The link works for ${FINANCE_REQUEST_DAYS} days.${mail.isReminder ? ' This is the last reminder.' : ''}`;
  const url = answerUrl(mail.token, lang);
  return {
    subject,
    text: [heading, ...lines, `${button}: ${url}`, footer].join('\n\n'),
    html: `<!DOCTYPE html>
<html lang="${bm ? 'ms' : 'en'}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;background-color:#ffffff;margin:0;padding:20px;color:#0c453c;">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid rgba(246,153,19,0.30);">
    <div style="background-color:#0c453c;padding:24px;text-align:center;border-bottom:3px solid #f69913;">
      <p style="margin:0;font-size:20px;font-weight:700;letter-spacing:0.05em;color:#f69913;">RESTORAN WAWASAN</p>
    </div>
    <div style="padding:28px 24px;">
      <h1 style="margin:0 0 16px 0;font-size:20px;">${escapeHtml(heading)}</h1>
      ${lines.map((line) => `<p style="font-size:15px;line-height:1.6;margin:0 0 12px 0;">${escapeHtml(line)}</p>`).join('\n      ')}
      <p style="margin:24px 0;"><a href="${escapeHtml(url)}" style="display:block;padding:15px 20px;border-radius:12px;background-color:#0c453c;color:#ffffff;font-size:16px;font-weight:700;text-align:center;text-decoration:none;">${escapeHtml(button)}</a></p>
      <p style="font-size:13px;line-height:1.6;margin:0;color:#5d6f6a;">${escapeHtml(footer)}</p>
    </div>
  </div>
</body>
</html>`,
  };
}
