import type {
  InvalidUrlItem,
  ParsedUrlItem,
  ParseUrlsResult,
} from '../types';

// Kiểm tra protocol không an toàn cần chặn tuyệt đối
const BLOCKED_PROTOCOL_REGEX = /^(javascript|data|vbscript|file|blob):/i;
const HAS_PROTOCOL_REGEX = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//;
const IPV4_REGEX = /^(\d{1,3}\.){3}\d{1,3}$/;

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

  // Domain phải chứa dấu chấm, không bắt đầu/kết thúc bằng dấu chấm hoặc gạch ngang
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
 * Làm sạch ký tự bọc ngoài hay gặp khi copy từ chat/tài liệu (ngoặc kép, <url>, dấu chấm phẩy cuối)
 */
function sanitizeToken(token: string): string {
  return token
    .trim()
    .replace(/^["'`(<[{]+/, '')
    .replace(/["'`>\]};]+$/, '');
}

/**
 * Chuẩn hóa một token thành URL hợp lệ:
 * - Tự động thêm `https://` nếu thiếu protocol
 * - Chỉ chấp nhận `http:` và `https:`
 */
export function normalizeUrl(
  rawToken: string,
): { url: URL; normalized: string } | { error: string } {
  const cleaned = sanitizeToken(rawToken);
  if (!cleaned) {
    return { error: 'Chuỗi trống' };
  }

  if (BLOCKED_PROTOCOL_REGEX.test(cleaned)) {
    return { error: 'Giao thức không được hỗ trợ' };
  }

  // Bắt các trường hợp viết sai kiểu `mailto:a@b.com` hay `ftp:abc`
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(cleaned) && !HAS_PROTOCOL_REGEX.test(cleaned)) {
    // Cho phép dạng `localhost:3000` hoặc `127.0.0.1:8080` hoặc `example.com:8443`
    const looksLikeHostPort =
      /^(localhost|(\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+(\.[a-z0-9-]+)+):\d{1,5}(\/|$)/i.test(
        cleaned,
      );
    if (!looksLikeHostPort) {
      return { error: 'Giao thức không hợp lệ (chỉ hỗ trợ http/https)' };
    }
  }

  const candidate = HAS_PROTOCOL_REGEX.test(cleaned)
    ? cleaned
    : `https://${cleaned}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { error: 'Chỉ hỗ trợ giao thức http:// hoặc https://' };
    }

    if (!isValidHostname(parsed.hostname)) {
      return { error: 'Tên miền không hợp lệ' };
    }

    return { url: parsed, normalized: parsed.href };
  } catch {
    return { error: 'Định dạng URL không hợp lệ' };
  }
}

/**
 * Tách và phân tích danh sách URL từ nội dung textarea.
 * Hỗ trợ phân tách bằng xuống dòng, dấu phẩy hoặc khoảng trắng.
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
  const seenUrls = new Map<string, number>();
  let duplicateCount = 0;

  for (const token of tokens) {
    const result = normalizeUrl(token);
    if ('error' in result) {
      invalidItems.push({ raw: token, reason: result.error });
      continue;
    }

    const { url, normalized } = result;
    const count = seenUrls.get(normalized) ?? 0;

    if (count > 0) {
      duplicateCount += 1;
      if (removeDuplicates) {
        continue;
      }
    }

    seenUrls.set(normalized, count + 1);

    const pathPart = `${url.pathname === '/' ? '' : url.pathname}${url.search}${url.hash}`;

    validItems.push({
      id: `${normalized}::${count}`,
      url: normalized,
      hostname: url.hostname.replace(/^www\./, ''),
      displayPath: pathPart || '/',
      raw: token,
    });
  }

  return {
    validItems,
    invalidItems,
    duplicateCount,
    totalTokens: tokens.length,
  };
}
