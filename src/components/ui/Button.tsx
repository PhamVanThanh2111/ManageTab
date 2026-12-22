import type { ButtonHTMLAttributes } from 'react';
import {
  cn,
  uiButtonBase,
  uiButtonSizes,
  uiButtonVariants,
  type ButtonSize,
  type ButtonVariant,
} from './styles';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

/**
 * Nút bấm chuẩn dùng chung cho toàn bộ các công cụ trên ManageTab.
 * Tự động chuẩn hóa màu sắc, bo góc, kích thước chạm và trạng thái hover/disabled cho cả Light & Dark Mode.
 */
export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        uiButtonBase,
        uiButtonVariants[variant],
        uiButtonSizes[size],
        className,
      )}
      {...props}
    />
  );
}
