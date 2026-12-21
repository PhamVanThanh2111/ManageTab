import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Info,
  Monitor,
  Smartphone,
} from 'lucide-react';
import type { DeviceInfo } from '../../../utils/device';

interface DevicePopupHintProps {
  device: DeviceInfo;
}

export function DevicePopupHint({ device }: DevicePopupHintProps) {
  // Trên thiết bị di động mặc định mở gọn hướng dẫn vì pop-up bị siết chặt hơn Desktop
  const [expanded, setExpanded] = useState<boolean>(device.isMobile);

  const isIOS = device.platform === 'ios';
  const isAndroid = device.platform === 'android';

  const title = isIOS
    ? 'Gợi ý cho iPhone / iPad (iOS)'
    : isAndroid
      ? 'Gợi ý cho Android'
      : 'Gợi ý bật quyền Pop-up trên Desktop';

  const subtitle = isIOS
    ? 'Khuyên dùng chế độ Danh sách bấm nhanh (Checklist) để mở mượt mà không bị Safari chặn.'
    : isAndroid
      ? 'Khuyên dùng Checklist hoặc Mở theo lô (5 link/lần) để tránh bị trình duyệt chặn pop-up.'
      : 'Nếu chỉ mở được 1 tab đầu tiên, hãy cấp quyền Pop-up cho trang này trên thanh địa chỉ.';

  return (
    <section
      aria-label="Hướng dẫn bật quyền Pop-up theo thiết bị"
      className="rounded-2xl border border-indigo-200/70 bg-indigo-50/70 p-3.5 transition sm:p-4 dark:border-indigo-500/25 dark:bg-indigo-950/30"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300">
            {device.isMobile ? (
              <Smartphone className="h-4.5 w-4.5" />
            ) : (
              <Monitor className="h-4.5 w-4.5" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {title}
              </h2>
              <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                {device.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {subtitle}
            </p>
          </div>
        </div>

        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-indigo-100/80 dark:text-slate-400 dark:hover:bg-indigo-900/40">
          {expanded ? (
            <ChevronUp className="h-4.5 w-4.5" />
          ) : (
            <ChevronDown className="h-4.5 w-4.5" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="mt-3 border-t border-indigo-200/70 pt-3 text-xs leading-relaxed text-slate-700 dark:border-indigo-500/20 dark:text-slate-300">
          {isIOS && (
            <ul className="space-y-1.5">
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                <span>
                  <strong>Safari iOS:</strong> Mở{' '}
                  <span className="font-medium text-slate-900 dark:text-white">
                    Cài đặt (Settings) &rarr; Safari &rarr; Tắt &ldquo;Chặn cửa sổ bật lên&rdquo; (Block Pop-ups)
                  </span>{' '}
                  nếu muốn dùng chế độ Mở tất cả / Mở theo lô.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                <span>
                  <strong>Chrome iOS:</strong> Bấm <strong>⋯ &rarr; Cài đặt &rarr; Cài đặt nội dung &rarr; Chặn cửa sổ bật lên &rarr; Tắt</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>
                  <strong>Mẹo nhanh nhất:</strong> Chuyển sang chế độ{' '}
                  <strong>Danh sách bấm nhanh (Checklist)</strong> để chạm mở từng link ngay lập tức mà không cần đổi cài đặt máy.
                </span>
              </li>
            </ul>
          )}

          {isAndroid && (
            <ul className="space-y-1.5">
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                <span>
                  <strong>Chrome Android:</strong> Khi thấy thanh thông báo{' '}
                  <em>&ldquo;Đã chặn cửa sổ bật lên&rdquo;</em> ở cuối màn hình, bấm{' '}
                  <strong>Luôn hiển thị</strong>. Hoặc vào{' '}
                  <strong>⋮ &rarr; Cài đặt &rarr; Cài đặt trang web &rarr; Cửa sổ bật lên &rarr; Cho phép</strong>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                <span>
                  <strong>Gợi ý:</strong> Dùng <strong>Checklist Mode</strong> để lướt chạm mượt mà, hoặc <strong>Batch Mode (5 link/lần)</strong> để tránh lag trình duyệt.
                </span>
              </li>
            </ul>
          )}

          {!isIOS && !isAndroid && (
            <ul className="space-y-1.5">
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                <span>
                  <strong>Chrome / Edge:</strong> Nhấn vào biểu tượng{' '}
                  <span className="font-medium text-slate-900 dark:text-white">
                    Chặn pop-up (có dấu đỏ)
                  </span>{' '}
                  ở góc phải thanh địa chỉ &rarr; chọn{' '}
                  <strong>Luôn cho phép cửa sổ bật lên và chuyển hướng</strong> &rarr; Xong.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-500" />
                <span>
                  <strong>Firefox / Safari Desktop:</strong> Chọn{' '}
                  <strong>Cho phép cửa sổ bật lên cho trang này</strong> trên thanh cảnh báo phía trên.
                </span>
              </li>
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
