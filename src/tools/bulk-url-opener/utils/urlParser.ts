import type {
  InvalidUrlItem,
  ParsedUrlItem,
  ParseUrlsResult,
} from '../types';

// Kiểm tra protocol không an toàn cần chặn tuyệt đối
const BLOCKED_PROTOCOL_REGEX = /^(javascript|data|vbscript|file|blob):/i;
const HAS_PROTOCOL_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;
const IPV4_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;
const MARKDOWN_LINK_REGEX = /^\[[^\]]*\]\(([^)]+)\)$/;

/**
 * Kiểm tra hostname hợp lệ:
 * - Cho phép `localhost`
 * - Cho phép IPv4 hợp lệ (0-255 mỗi octet)
 * - Cho phép domain có ít nhất 1 dấu chấm và TLD >= 2 ký tự (hỗ trợ punycode `xn--`)
 */
function isValidHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 253) return false;
  if (hostname === 'localhost') return true;

  if (IPV4_REGEX.test(hostname)) {
    return hostname.split('.').every((octet) => {
      const num = Number(octet);
      return num >= 0 && num <= 255;
    });
  }

  if (
    !hostname.includes('.') ||
    hostname.startsWith('.') ||
    hostname.endsWith('.') ||
    hostname.includes('..')
  ) {
    return false;
  }

  const labels = hostname.split('.');
  const tld = labels[labels.length - 1];
  if (!tld || !/^([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(tld)) {
    return false;
  }

  return labels.every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z0-9-]+$/i.test(label) &&
      !label.startsWith('-') &&
      !label.endsWith('-'),
  );
}

/**
 * Làm sạch ký tự bọc ngoài hay gặp khi copy từ chat/tài liệu:
 * - Bóc dạng Markdown `[text](url)`
 * - Bóc dấu ngoặc kép, nháy đơn, `<url>`, `(url)` (chỉ cắt `)` thừa ở cuối khi ngoặc không cân bằng
 *   để vẫn giữ nguyên URL có ngoặc hợp lệ như Wikipedia `.../React_(software)`).
 */
function sanitizeToken(token: string): string {
  let cleaned = token.trim();

  const mdMatch = cleaned.match(MARKDOWN_LINK_REGEX);
  if (mdMatch && mdMatch[1]) {
    cleaned = mdMatch[1].trim();
  }

  cleaned = cleaned
    .replace(/^["'`(<[{]+/, '')
    .replace(/["'`>\]};]+$/, '');

  // Cắt dấu `)` dư thừa ở cuối (ví dụ sau khi bóc `(` từ `(http://636963.com/)`)
  while (cleaned.endsWith(')')) {
    const openCount = (cleaned.match(/\(/g) ?? []).length;
    const closeCount = (cleaned.match(/\)/g) ?? []).length;
    if (closeCount > openCount) {
      cleaned = cleaned.slice(0, -1);
    } else {
      break;
    }
  }

  return cleaned.trim();
}

/**
 * Tạo khóa so sánh trùng lặp không phụ thuộc http/https và dấu `/` thừa ở cuối,
 * nhưng VẪN phân biệt chính xác subdomain (`www.` vs không `www.`), port (`:6719` vs `:48102`) và path/query.
 */
function buildDedupeKey(url: URL): string {
  const host = url.hostname.toLowerCase();
  const port = url.port ? `:${url.port}` : '';
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  return `${host}${port}${pathname}${url.search}`;
}

/**
 * Chuẩn hóa một token thành URL hợp lệ:
 * - Tự động thêm `https://` nếu thiếu protocol
 * - Chỉ chấp nhận `http:` và `https:`
 */
export function normalizeUrl(
  rawToken: string,
):
  | { url: URL; normalized: string; hasExplicitProtocol: boolean; dedupeKey: string }
  | { error: string } {
  const cleaned = sanitizeToken(rawToken);
  if (!cleaned) {
    return { error: 'Chuỗi trống' };
  }

  if (BLOCKED_PROTOCOL_REGEX.test(cleaned)) {
    return { error: 'Giao thức không được hỗ trợ' };
  }

  const hasExplicitProtocol = HAS_PROTOCOL_REGEX.test(cleaned);

  // Bắt các trường hợp viết sai kiểu `mailto:a@b.com` hay `ftp:abc`
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(cleaned) && !hasExplicitProtocol) {
    const looksLikeHostPort =
      /^(localhost|(\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+(\.[a-z0-9-]+)+):\d{1,5}(\/|$)/i.test(
        cleaned,
      );
    if (!looksLikeHostPort) {
      return { error: 'Giao thức không hợp lệ (chỉ hỗ trợ http/https)' };
    }
  }

  const candidate = hasExplicitProtocol ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { error: 'Chỉ hỗ trợ giao thức http:// hoặc https://' };
    }

    if (!isValidHostname(parsed.hostname)) {
      return { error: 'Tên miền không hợp lệ' };
    }

    return {
      url: parsed,
      normalized: parsed.href,
      hasExplicitProtocol,
      dedupeKey: buildDedupeKey(parsed),
    };
  } catch {
    return { error: 'Định dạng URL không hợp lệ' };
  }
}

/**
 * Tách và phân tích danh sách URL từ nội dung textarea.
 * - Hỗ trợ phân tách bằng xuống dòng, dấu phẩy hoặc khoảng trắng.
 * - Tự nhận diện và gộp các link trùng nhau viết theo 2 kiểu (VD: `636963.com` và `(http://636963.com/)`).
 * - Khi 1 bản thiếu protocol và bản trùng có protocol rõ ràng (`http://` / `https://`), ưu tiên giữ bản có protocol rõ ràng.
 */
export function parseUrls(
  rawInput: string,
  removeDuplicates: boolean,
): ParseUrlsResult {
  if (!rawInput.trim()) {
    return {
      validItems: [],
      invalidItems: [],
      duplicateCount: 0,
      totalTokens: 0,
    };
  }

  // Tách token theo xuống dòng, dấu phẩy, khoảng trắng và lọc bỏ chuỗi rỗng
  const tokens = rawInput
    .split(/[\r\n,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const validItems: ParsedUrlItem[] = [];
  const invalidItems: InvalidUrlItem[] = [];
  const seenByKey = new Map<
    string,
    { count: number; firstIndex: number; hadExplicitProtocol: boolean }
  >();
  let duplicateCount = 0;

  for (const token of tokens) {
    const result = normalizeUrl(token);
    if ('error' in result) {
      invalidItems.push({ raw: token, reason: result.error });
      continue;
    }

    const { url, normalized, hasExplicitProtocol, dedupeKey } = result;
    const existing = seenByKey.get(dedupeKey);
    const pathPart = `${url.pathname === '/' ? '' : url.pathname}${url.search}${url.hash}`;
    const hostDisplay = url.port ? `${url.hostname}:${url.port}` : url.hostname;

    if (existing) {
      duplicateCount += 1;
      existing.count += 1;

      if (removeDuplicates) {
        // Nếu bản đầu tiên không ghi protocol (VD: `636963.com`) còn bản trùng ghi rõ (VD: `(http://636963.com/)`),
        // cập nhật bản đang giữ sang đúng URL có protocol rõ ràng.
        if (!existing.hadExplicitProtocol && hasExplicitProtocol) {
          validItems[existing.firstIndex] = {
            id: `${dedupeKey}::0`,
            url: normalized,
            hostname: hostDisplay,
            displayPath: pathPart || '/',
            raw: token,
          };
          existing.hadExplicitProtocol = true;
        }
        continue;
      }
    }

    const occurrenceIndex = existing ? existing.count - 1 : 0;
    const item: ParsedUrlItem = {
      id: `${dedupeKey}::${occurrenceIndex}`,
      url: normalized,
      hostname: hostDisplay,
      displayPath: pathPart || '/',
      raw: token,
    };

    const insertedIndex = validItems.push(item) - 1;
    if (!existing) {
      seenByKey.set(dedupeKey, {
        count: 1,
        firstIndex: insertedIndex,
        hadExplicitProtocol: hasExplicitProtocol,
      });
    }
  }

  return {
    validItems,
    invalidItems,
    duplicateCount,
    totalTokens: tokens.length,
  };
}
