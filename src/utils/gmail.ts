import { parseRichBlocks, type InlineToken } from './richTextFormat';

export interface GmailCtaButton {
  label: string;
  url: string;
  variant?: 'primary' | 'secondary' | 'danger';
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function toBase64UrlUtf8(str: string): string {
  return toBase64Utf8(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sanitizeActionUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function renderEmailTokens(tokens: InlineToken[]): string {
  return tokens
    .map((tk) => {
      let out = escapeHtml(tk.text);
      if (tk.underline) out = `<u>${out}</u>`;
      if (tk.italic) out = `<em>${out}</em>`;
      if (tk.bold) out = `<strong>${out}</strong>`;
      return out;
    })
    .join('');
}

function renderCtaButtonsHtml(ctaButtons?: GmailCtaButton[]): string {
  if (!ctaButtons || ctaButtons.length === 0) return '';
  const validButtons = ctaButtons
    .map((btn) => {
      const safeUrl = sanitizeActionUrl(btn.url);
      return safeUrl ? { ...btn, url: safeUrl } : null;
    })
    .filter((b): b is GmailCtaButton => b !== null);

  if (validButtons.length === 0) return '';

  const buttonsHtml = validButtons
    .map((btn) => {
      const bg =
        btn.variant === 'danger'
          ? '#b91c1c'
          : btn.variant === 'secondary'
          ? '#ffffff'
          : '#1e3a8a';
      const color = btn.variant === 'secondary' ? '#0f172a' : '#ffffff';
      const border = btn.variant === 'secondary' ? '1px solid #cbd5e1' : `1px solid ${bg}`;
      return `<a href="${escapeHtml(btn.url)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:6px 8px 6px 0;padding:12px 22px;background-color:${bg};color:${color};border:${border};border-radius:8px;font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.01em;">${escapeHtml(btn.label)}</a>`;
    })
    .join('');

  const fallbackLinksHtml = validButtons
    .map(
      (btn) =>
        `<div style="margin-top:6px;font-size:11px;color:#64748b;word-break:break-all;">${escapeHtml(btn.label)}: <a href="${escapeHtml(btn.url)}" style="color:#1e3a8a;text-decoration:underline;">${escapeHtml(btn.url)}</a></div>`
    )
    .join('');

  return `
    <div style="margin:22px 0 12px;padding:18px 20px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
      <div style="margin-bottom:4px;">${buttonsHtml}</div>
      ${fallbackLinksHtml}
    </div>
  `;
}

function formatSimpleMarkdownToEmailHtml(
  bodyText: string,
  companyName: string,
  ctaButtons?: GmailCtaButton[]
): string {
  const blocks = parseRichBlocks(bodyText);
  const formatted = blocks
    .map((block) => {
      if (block.kind === 'blank') return '<div style="height:8px;"></div>';
      if (block.kind === 'divider') {
        return '<hr style="border:none;border-top:1px solid #cbd5e1;margin:12px 0;" />';
      }
      if (block.kind === 'heading') {
        const size = block.level === 1 ? '16px' : block.level === 2 ? '15px' : '14px';
        return `<div style="font-size:${size};font-weight:700;color:#0f172a;text-align:${block.align};margin:12px 0 6px;">${renderEmailTokens(block.tokens)}</div>`;
      }
      if (block.kind === 'quote') {
        return `<div style="margin:8px 0;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;color:#334155;font-style:italic;text-align:${block.align};">${renderEmailTokens(block.tokens)}</div>`;
      }
      if (block.kind === 'bullet') {
        return `<div style="margin:4px 0;padding-left:16px;text-align:${block.align};">&bull;&nbsp; ${renderEmailTokens(block.tokens)}</div>`;
      }
      if (block.kind === 'numbered') {
        return `<div style="margin:4px 0;padding-left:16px;text-align:${block.align};"><strong>${escapeHtml(block.marker)}</strong>&nbsp; ${renderEmailTokens(block.tokens)}</div>`;
      }
      return `<p style="margin:0 0 10px;text-align:${block.align};">${renderEmailTokens(block.tokens)}</p>`;
    })
    .join('');

  const actionsHtml = renderCtaButtonsHtml(ctaButtons);

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
      <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
        <div style="font-size:16px;font-weight:700;letter-spacing:-0.01em;">${escapeHtml(companyName || 'Lexylabora')}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Notificação Oficial · Compliance &amp; Gestão Disciplinar (Conforme Legislação Laboral Vigente)</div>
      </div>
      <div style="padding:24px;font-size:14px;line-height:1.65;color:#1e293b;">
        ${formatted}
        ${actionsHtml}
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        Enviado através da plataforma Lexylabora · Confidencial
      </div>
    </div>
  </body>
</html>`;
}

export interface GmailAttachment {
  filename: string;
  mimeType: string;
  contentBase64: string;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao preparar ficheiro anexo.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

function wrapBase6476(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += 76) {
    lines.push(clean.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

function sanitizeAttachmentFilename(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 120) || 'Documento_Assinado.pdf'
  );
}

function encodeMimeBytesToBase64Url(mimeStr: string): string {
  const bytes = new TextEncoder().encode(mimeStr);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    let part = '';
    for (let j = 0; j < slice.length; j++) {
      part += String.fromCharCode(slice[j]);
    }
    binary += part;
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendGmailNotification(params: {
  accessToken: string;
  to: string[];
  cc?: string[];
  replyTo?: string;
  subject: string;
  bodyText: string;
  companyName: string;
  ctaButtons?: GmailCtaButton[];
  attachments?: GmailAttachment[];
}): Promise<{ id: string }> {
  const recipients = params.to
    .map((e) => e.replace(/[\r\n]/g, '').trim())
    .filter((e) => e.includes('@'));

  if (recipients.length === 0) {
    throw new Error('Indique pelo menos um endereço de e-mail válido.');
  }

  const ccRecipients = (params.cc || [])
    .map((e) => e.replace(/[\r\n]/g, '').trim())
    .filter((e) => e.includes('@') && !recipients.some((r) => r.toLowerCase() === e.toLowerCase()));

  const safeReplyTo = (params.replyTo || '').replace(/[\r\n]/g, '').trim();

  const encodedSubject = `=?UTF-8?B?${toBase64Utf8(params.subject)}?=`;
  const htmlBody = formatSimpleMarkdownToEmailHtml(
    params.bodyText,
    params.companyName,
    params.ctaButtons
  );
  const htmlBase64 = wrapBase6476(toBase64Utf8(htmlBody));

  const validAttachments = (params.attachments || []).filter(
    (att) => att.filename && att.contentBase64
  );

  const headers: string[] = [`To: ${recipients.join(', ')}`];
  if (ccRecipients.length > 0) {
    headers.push(`Cc: ${ccRecipients.join(', ')}`);
  }
  if (safeReplyTo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeReplyTo)) {
    headers.push(`Reply-To: ${safeReplyTo}`);
  }
  headers.push(`Subject: ${encodedSubject}`, 'MIME-Version: 1.0');

  let rawMime: string;
  if (validAttachments.length === 0) {
    rawMime = [
      ...headers,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      htmlBase64,
    ].join('\r\n');
  } else {
    const boundary = `----=_Lexylabora_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const parts: string[] = [
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      htmlBase64,
    ];

    for (const att of validAttachments) {
      const safeName = sanitizeAttachmentFilename(att.filename);
      const mimeType = att.mimeType || 'application/pdf';
      parts.push(
        `--${boundary}`,
        `Content-Type: ${mimeType}; name="${safeName}"`,
        `Content-Disposition: attachment; filename="${safeName}"`,
        'Content-Transfer-Encoding: base64',
        '',
        wrapBase6476(att.contentBase64)
      );
    }

    parts.push(`--${boundary}--`, '');
    rawMime = [
      ...headers,
      `Content-Type: multipart/mixed; boundary="${boundary}"`,
      '',
      ...parts,
    ].join('\r\n');
  }

  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodeMimeBytesToBase64Url(rawMime),
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg =
      data?.error?.message ||
      `Falha ao enviar e-mail pelo Gmail (HTTP ${response.status}).`;
    throw new Error(errMsg);
  }

  return { id: data.id || 'sent' };
}
