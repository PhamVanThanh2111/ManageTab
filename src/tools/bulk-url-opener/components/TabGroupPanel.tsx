import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FolderKanban,
  Link2Off,
  Loader2,
  Puzzle,
  RefreshCw,
  Ungroup,
  X,
} from 'lucide-react';
import type { DeviceInfo } from '../../../utils/device';
import {
  getTabGroupColorMeta,
  TAB_GROUP_COLORS,
  type ExtensionStatus,
  type TabGroupColor,
} from '../../../utils/extensionBridge';
import type { ExtensionNotice } from '../types';

interface TabGroupPanelProps {
  device: DeviceInfo;
  extensionStatus: ExtensionStatus;
  tabGroupEnabled: boolean;
  tabGroupTitle: string;
  tabGroupColor: TabGroupColor;
  openInBackground: boolean;
  activeGroupId: number | null;
  isUngrouping: boolean;
  notice: ExtensionNotice | null;
  onRecheckExtension: () => void;
  onToggleTabGroup: (enabled: boolean) => void;
  onChangeGroupTitle: (title: string) => void;
  onChangeGroupColor: (color: TabGroupColor) => void;
  onToggleOpenInBackground: (inBackground: boolean) => void;
  onDetachGroup: () => void;
  onUngroupBrowser: () => void;
  onDismissNotice: () => void;
}

export function TabGroupPanel({
  device,
  extensionStatus,
  tabGroupEnabled,
  tabGroupTitle,
  tabGroupColor,
  openInBackground,
  activeGroupId,
  isUngrouping,
  notice,
  onRecheckExtension,
  onToggleTabGroup,
  onChangeGroupTitle,
  onChangeGroupColor,
  onToggleOpenInBackground,
  onDetachGroup,
  onUngroupBrowser,
  onDismissNotice,
}: TabGroupPanelProps) {
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  // Trên thiết bị di động (iOS / Android) không hỗ trợ Chrome Extension => ẩn gọn để giữ UI sạch
  if (!extensionStatus.connected && device.isMobile) {
    return null;
  }

  // Trạng thái Desktop chưa cài / chưa kết nối Extension
  if (!extensionStatus.connected) {
    return (
      <section
        aria-label="Trạng thái kết nối ManageTab Extension"
        className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs sm:p-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Puzzle className="h-4.5 w-4.5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  ManageTab Extension (Tùy chọn)
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                  {extensionStatus.checking ? 'Đang kiểm tra...' : 'Chưa kết nối'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cài Extension trên Chrome/Edge để mở khóa <strong>Tab Groups</strong> tự động và bỏ giới hạn chặn Pop-up.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={extensionStatus.checking}
              onClick={onRecheckExtension}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${extensionStatus.checking ? 'animate-spin' : ''}`}
              />
              <span>Kiểm tra lại</span>
            </button>

            <button
              type="button"
              onClick={() => setShowInstallGuide((prev) => !prev)}
              aria-expanded={showInstallGuide}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
            >
              <span>Hướng dẫn cài</span>
              {showInstallGuide ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {showInstallGuide && (
          <ol className="mt-3 list-decimal space-y-1.5 border-t border-slate-100 pt-3 pl-5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
            <li>
              Mở{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                chrome://extensions
              </code>{' '}
              (hoặc{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                edge://extensions
              </code>
              ) và bật <strong>Developer mode</strong>.
            </li>
            <li>
              Bấm <strong>Load unpacked</strong> và chọn thư mục{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] dark:bg-slate-800">
                extension/
              </code>{' '}
              trong dự án ManageTab.
            </li>
            <li>
              Tải lại trang này (<strong>F5</strong>) hoặc bấm <strong>Kiểm tra lại</strong> để kết nối.
            </li>
          </ol>
        )}
      </section>
    );
  }

  const activeColorMeta = getTabGroupColorMeta(tabGroupColor);
  const effectiveTitle = tabGroupTitle.trim() || 'ManageTab Batch';

  const noticeToneClasses: Record<ExtensionNotice['tone'], string> = {
    success:
      'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200',
    info:
      'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-500/30 dark:bg-sky-950/40 dark:text-sky-200',
    warning:
      'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200',
    error:
      'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200',
  };

  return (
    <section
      aria-label="Cấu hình gom nhóm Tab Groups qua Extension"
      className="rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-2xs sm:p-5 dark:border-emerald-500/25 dark:bg-slate-900"
    >
      {/* Header trạng thái đã kết nối Extension */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300">
            <FolderKanban className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-white">
                Gom nhóm Tab Groups
              </h2>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Đã kết nối Extension
                {extensionStatus.version ? ` v${extensionStatus.version}` : ''}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Mở link trực tiếp qua Chrome/Edge API — không bị chặn pop-up và tự động tổ chức thành nhóm gọn gàng.
            </p>
          </div>
        </div>
      </div>

      {/* 2 Toggle chính: Bật gom nhóm & Mở chế độ nền */}
      <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 dark:border-slate-800">
        <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 select-none dark:border-slate-800 dark:bg-slate-800/40">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
              Tự động gom vào nhóm
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              {tabGroupEnabled
                ? 'Đang bật — gom các tab mở ra vào Tab Group'
                : 'Đang tắt — các link tiếp theo mở thành tab rời'}
            </span>
          </span>
          <span className="relative inline-flex shrink-0 items-center">
            <input
              type="checkbox"
              checked={tabGroupEnabled}
              onChange={(e) => onToggleTabGroup(e.target.checked)}
              className="peer sr-only"
            />
            <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 dark:bg-slate-700 dark:peer-focus-visible:ring-offset-slate-900" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition peer-checked:translate-x-5" />
          </span>
        </label>

        <label className="flex min-h-[48px] cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 select-none dark:border-slate-800 dark:bg-slate-800/40">
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
              Mở tab ở chế độ nền
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              Giữ nguyên trang ManageTab, tránh giật màn hình
            </span>
          </span>
          <span className="relative inline-flex shrink-0 items-center">
            <input
              type="checkbox"
              checked={openInBackground}
              onChange={(e) => onToggleOpenInBackground(e.target.checked)}
              className="peer sr-only"
            />
            <span className="h-6 w-11 rounded-full bg-slate-300 transition peer-checked:bg-indigo-600 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-2 dark:bg-slate-700 dark:peer-focus-visible:ring-offset-slate-900" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition peer-checked:translate-x-5" />
          </span>
        </label>
      </div>

      {/* Tùy chỉnh Tên nhóm & 9 Màu chuẩn Chrome tabGroups */}
      {tabGroupEnabled && (
        <div className="mt-3.5 grid grid-cols-1 gap-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-3.5 md:grid-cols-2 dark:border-slate-800 dark:bg-slate-950/40">
          <div>
            <label
              htmlFor="tab-group-title-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Tên nhóm (Tab Group)
            </label>
            <input
              id="tab-group-title-input"
              type="text"
              maxLength={64}
              value={tabGroupTitle}
              onChange={(e) => onChangeGroupTitle(e.target.value)}
              placeholder="ManageTab Batch"
              className="mt-1.5 block min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Màu nhóm (9 màu Chrome)
              </span>
              <span className="font-medium text-slate-500 dark:text-slate-400">
                {activeColorMeta.label}
              </span>
            </div>
            <div
              role="radiogroup"
              aria-label="Chọn màu Tab Group"
              className="mt-2 flex flex-wrap items-center gap-2"
            >
              {TAB_GROUP_COLORS.map((color) => {
                const isSelected = tabGroupColor === color.id;
                return (
                  <button
                    key={color.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    aria-label={`Màu ${color.label}`}
                    title={color.label}
                    onClick={() => onChangeGroupColor(color.id)}
                    className={`flex h-8 w-8 items-center justify-center rounded-full transition active:scale-90 ${color.swatchClass} ${
                      isSelected
                        ? 'ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900'
                        : 'opacity-80 hover:scale-105 hover:opacity-100'
                    }`}
                  >
                    {isSelected && (
                      <Check className="h-4 w-4 stroke-[3] text-white drop-shadow-xs" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Trạng thái nhóm đang gắn (activeGroupId) + 2 nút Ngắt kết nối & Rã nhóm */}
      {activeGroupId !== null && (
        <div className="mt-3.5 flex flex-col gap-3 rounded-xl border border-indigo-200/80 bg-indigo-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-indigo-500/30 dark:bg-indigo-950/30">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${activeColorMeta.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${activeColorMeta.swatchClass}`} />
                <span className="max-w-[180px] truncate">{effectiveTitle}</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Group #{activeGroupId}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              {tabGroupEnabled
                ? 'Batch tiếp theo sẽ tự động nối vào đúng nhóm này (nếu bạn lỡ đóng nhóm, Extension sẽ tự tạo nhóm mới).'
                : 'Chế độ tự gom đang tắt — các link mở tiếp sẽ là tab rời, nhưng bạn vẫn có thể rã nhóm này bên phải.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onDetachGroup}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Link2Off className="h-3.5 w-3.5" />
              <span>Ngắt kết nối nhóm</span>
            </button>

            <button
              type="button"
              disabled={isUngrouping}
              onClick={onUngroupBrowser}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 active:scale-95 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-950/70"
            >
              {isUngrouping ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Ungroup className="h-3.5 w-3.5" />
              )}
              <span>Rã nhóm trên trình duyệt</span>
            </button>
          </div>
        </div>
      )}

      {/* Thông báo phản hồi từ Extension */}
      {notice && (
        <div
          role="status"
          className={`mt-3.5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${noticeToneClasses[notice.tone]}`}
        >
          <span>{notice.message}</span>
          <button
            type="button"
            onClick={onDismissNotice}
            aria-label="Đóng thông báo"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg opacity-75 transition hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </section>
  );
}
