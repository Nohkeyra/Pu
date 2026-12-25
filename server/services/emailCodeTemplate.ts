import { escapeHtml, type NotifyLang } from '../emailService.js';

export interface EmailCodeMessage {
  subject: string;
  text: string;
  html: string;
}

/**
 * The sign-in code mail. The code opens the subject, so it can be read from the phone's
 * notification without leaving the order. The words are the same for new and existing
 * customers: this mail must not tell anyone whether an address has an account.
 */
export function buildEmailCodeMessage(code: string | null, lang: NotifyLang, minutes: number): EmailCodeMessage {
  const bm = lang === 'bm';
  const heading = code
    ? (bm ? 'Kod log masuk anda' : 'Your sign-in code')
    : (bm ? 'Akaun pentadbir tidak guna kod e-mel' : 'Administrator accounts do not use e-mail codes');
  const subject = code
    ? (bm ? `${code} ialah kod log masuk Restoran Wawasan` : `${code} is your Restoran Wawasan sign-in code`)
    : `Restoran Wawasan: ${heading}`;
  const lines = code
    ? (bm
      ? [
          `Masukkan kod ini dalam app untuk log masuk. Kod sah selama ${minutes} minit dan boleh diguna sekali sahaja.`,
          'Jangan beri kod ini kepada sesiapa. Restoran Wawasan tidak akan memintanya melalui telefon atau WhatsApp.',
          'Jika anda tidak meminta kod ini, abaikan e-mel ini.',
        ]
      : [
          `Enter this code in the app to sign in. It works once and expires in ${minutes} minutes.`,
          'Do not give this code to anyone. Restoran Wawasan will never ask for it by phone or WhatsApp.',
          'If you did not ask for this code, ignore this e-mail.',
        ])
    : (bm
      ? [
          'Seseorang meminta kod log masuk untuk alamat pentadbir ini. Tiada kod dikeluarkan.',
          'Log masuk dengan Google atau kata laluan anda. Jika bukan anda yang meminta, abaikan e-mel ini.',
        ]
      : [
          'Someone asked for a sign-in code for this administrator address. No code was issued.',
          'Sign in with Google or your password. If this was not you, ignore this e-mail.',
        ]);
  const codeBlock = code
    ? `<p style="margin:0 0 24px 0;padding:18px;text-align:center;background:#f7f3ea;border-radius:12px;font-size:34px;font-weight:700;letter-spacing:0.22em;color:#0c453c;">${escapeHtml(code)}</p>`
    : '';
  return {
    subject,
    text: [heading, ...(code ? [code] : []), ...lines].join('\n\n'),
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
      ${codeBlock}
      ${lines.map((line) => `<p style="font-size:15px;line-height:1.6;margin:0 0 12px 0;">${escapeHtml(line)}</p>`).join('\n      ')}
    </div>
  </div>
</body>
</html>`,
  };
}
