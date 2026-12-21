# ManageTab Companion Extension (Manifest V3)

Tiện ích mở rộng cho **Google Chrome** và **Microsoft Edge** giúp web app **ManageTab** mở hàng loạt link không bị chặn pop-up và tự động gom nhóm bằng **Tab Groups**.

## Cách cài đặt (Load Unpacked)

### Trên Google Chrome
1. Mở trình duyệt Chrome và truy cập `chrome://extensions/`.
2. Bật công tắc **Developer mode** (Chế độ dành cho nhà phát triển) ở góc trên bên phải.
3. Nhấn nút **Load unpacked** (Tải tiện ích đã giải nén).
4. Chọn đúng thư mục `extension/` trong dự án này (thư mục chứa file `manifest.json`).
5. Quay lại tab web **ManageTab** (`http://localhost:5173` hoặc trang Cloudflare `*.pages.dev` / `*.workers.dev` đã deploy) và nhấn **F5** để tải lại trang.
6. Khi thấy nhãn xanh **Đã kết nối Extension**, tính năng **Tab Groups** đã sẵn sàng!

### Trên Microsoft Edge
1. Mở Edge và truy cập `edge://extensions/`.
2. Bật **Developer mode** ở thanh bên trái.
3. Nhấn **Load unpacked** và chọn thư mục `extension/`.
4. Tải lại tab web **ManageTab** (`F5`).

## Thêm domain tùy chỉnh (nếu deploy lên tên miền riêng)
Mở file `extension/manifest.json` và thêm domain của bạn vào mảng `content_scripts[0].matches`, ví dụ:
```json
"https://tools.tenmiencuaban.com/*"
```
Sau đó bấm nút **Reload (↻)** trên thẻ Extension tại `chrome://extensions/`.

## Quyền sử dụng
- `tabs`: mở danh sách link và rã nhóm tab (`chrome.tabs.create`, `chrome.tabs.group`, `chrome.tabs.ungroup`).
- `tabGroups`: kiểm tra nhóm còn tồn tại, đặt tên và chọn màu cho Tab Group (`chrome.tabGroups.get`, `chrome.tabGroups.update`).
- Hoạt động 100% cục bộ, không thu thập hay gửi dữ liệu ra ngoài.
