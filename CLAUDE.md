# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Tổng quan dự án
**Nexa** là ứng dụng mạng xã hội được xây dựng theo kiến trúc **Web SPA Vanilla ES Module không bước build (zero-build)** tại `WebApp/`, kết nối trực tiếp tới **Node.js REST API Server** (`Server/api-server.js` trên MySQL 8.4 LTS + Redis 8.10 Cache) kết hợp dự phòng Firebase REST. Một **WinForms Host trên .NET Framework 4.8** (`Program.cs` + `Host/*.cs`) chạy HTTP server nội bộ bằng `TcpListener` để phục vụ `WebApp/` và mở Chromium/Edge ở chế độ `--app`.

**Design System:** Deep Purple → Coral Gradient Spectrum (#523BE0 → #FF7A66) với glassmorphism surfaces (xem chi tiết tại `docs/BRAND_GUIDELINES.md`).

## Cấu trúc thư mục

```text
├── Program.cs                              # Điểm vào ứng dụng WinForms (cấu hình DPI & khởi chạy Host)
├── App.config                              # Cấu hình runtime .NET
├── Nexa.csproj                             # File dự án C# .NET Framework 4.8
├── Nexa.sln                                # Solution Visual Studio
├── Host/
│   ├── EmbeddedWebServer.cs                # HTTP server TcpListener đa luồng có ETag & security headers
│   └── HostLauncherForm.cs                 # Bảng điều khiển WinForms gradient & trình mở Chromium/Edge --app
├── Properties/
│   └── AssemblyInfo.cs                     # Thông tin assembly dự án
├── Database/
│   └── schema.sql                          # Lược đồ cơ sở dữ liệu MySQL 8.4 LTS
├── Server/
│   ├── api-server.js                       # Node.js REST API Server (xác thực token, MySQL + Redis)
│   ├── security.js                         # Module bảo mật (scrypt, HMAC token, magic-bytes, rate limiting)
│   ├── security.test.js                    # Bộ kiểm thử bảo mật tự động độc lập
│   ├── config.example.json                 # Cấu hình mẫu cho MySQL, Redis & Server
│   └── package.json                        # Khai báo dependency backend (mysql2, ioredis, ...)
└── WebApp/
    ├── index.html                          # Khung DOM của SPA (Auth, bố cục 3 cột, views, flyouts, modals)
    ├── css/
    │   ├── styles.css                      # File manifest CSS (@import giữ đúng thứ tự cascade)
    │   ├── base/                           # tokens.css, utilities.css, polish-animations.css
    │   ├── layout/                         # app-shell.css (lưới 3 cột), responsive.css (breakpoints)
    │   └── components/                     # CSS theo từng phân hệ: auth, stories, feed-posts, post-composer, explore-reels, chat-notifications
    └── js/
        ├── app.js                          # Bootstrapper chính của SPA (khởi tạo mọi module khi DOMContentLoaded)
        ├── firebase-service.js             # Facade hợp nhất FirebaseService & Node.js backend
        ├── services/
        │   ├── firebase-config.js          # Cấu hình kết nối & bộ nhớ đệm LRU/TTL
        │   ├── crypto-security.js          # Băm SHA-256, so sánh thời gian hằng, làm sạch key/path/URL
        │   ├── firebase-client.js          # REST CRUD, gộp request trùng (coalescing), polling theo Page Visibility
        │   ├── media-storage.js            # Nén ảnh bằng Canvas, upload server an toàn
        │   └── social-bundle.js            # Kết nối đồ thị xã hội song song O(1) & tạo dữ liệu mẫu (seed)
        ├── core/
        │   ├── state.js                    # Kho trạng thái trung tâm AppState, hằng số cảm xúc, StoryAudioEngine
        │   ├── dom-utils.js                # Gom nhóm icon Lucide qua rAF, gắn media, định dạng thời gian, giới hạn tốc độ đăng nhập
        │   └── router-ux.js                # Bộ định tuyến hash, điều khiển giao diện sáng/tối, phím tắt toàn cục
        └── features/
            ├── auth.js                     # Đăng nhập, đăng ký, khôi phục mật khẩu, đăng nhập nhanh Google
            ├── navigation.js               # Điều khiển thanh bên, chuyển tab, điều phối luồng dữ liệu thời gian thực
            ├── stories.js                  # Thanh tin 24h, trình tạo tin, trình xem tin tương tác
            ├── feed.js                     # Bảng tin chính, thẻ bài viết đa phương tiện, modal chi tiết chia đôi màn hình
            ├── post-interactions.js        # Cảm xúc, lưu bài, chia sẻ, báo cáo, chỉnh sửa, hộp đèn xem ảnh (lightbox)
            ├── explore-search.js           # Lưới Khám phá, tìm kiếm hợp nhất, đồ thị theo dõi/chặn
            ├── profile-settings.js         # Trang cá nhân, danh sách người theo dõi/đang theo dõi, cài đặt tài khoản
            ├── messenger.js                # Nhắn tin thời gian thực, thanh chat thu nhỏ nổi, bảng thông báo
            ├── reels.js                    # Trình phát video ngắn dọc Reels & điều hướng cuộn
            └── post-composer.js            # Modal tạo bài viết & album nhiều bước kiểu Instagram
```

## Lệnh Build, Chạy & Kiểm tra

Dự án không dùng npm, bundler, linter hay bộ kiểm thử tự động cho frontend. SPA chạy trực tiếp từ các file ES module và CSS `@import` nguyên bản trong `WebApp/`.

- **Biên dịch & khởi chạy (file batch Windows — quy trình chính)**:
  ```cmd
  start-nexa.bat
  ```
  Đóng tiến trình `Nexa.exe` đang chạy, sao chép `WebApp/*` sang `bin/Debug/WebApp/`, biên dịch `Program.cs` và `Host\*.cs` bằng `csc.exe` của .NET Framework 4.0 ra `Nexa.exe`, rồi mở ứng dụng desktop (tự động chuyển sang `python -m http.server 5173` nếu biên dịch thất bại).
- **Chạy trực tiếp SPA không cần biên dịch C# (nhanh nhất khi sửa giao diện)**:
  ```bash
  python -m http.server 5173 --directory WebApp
  ```
  Mở `http://127.0.0.1:5173/`. Vì `EmbeddedWebServer.ResolveWebAppPath()` ưu tiên tìm `../../WebApp` tính từ `bin/Debug/`, mọi chỉnh sửa trong `WebApp/` đều có hiệu lực ngay khi tải lại trình duyệt kể cả khi đang chạy file `.exe`.
- **Biên dịch bằng Visual Studio / MSBuild**:
  Mở `Nexa.sln` và nhấn `F5`, hoặc build `Nexa.csproj` (nhắm tới `.NETFramework,Version=v4.8`, không phụ thuộc gói NuGet nào).
- **Kiểm tra cú pháp module JavaScript**:
  ```bash
  node --check WebApp/js/app.js
  node --check WebApp/js/firebase-service.js
  node --check Server/api-server.js
  node --check Server/security.js
  ```
- **Chạy kiểm thử bảo mật Backend**:
  ```bash
  node --test Server/security.test.js
  ```

## Kiến trúc tổng thể

### 1. C# Desktop Host & Máy chủ tĩnh nhúng (`Program.cs` + `Host/*.cs`)
- `EmbeddedWebServer.cs` khởi tạo `TcpListener` trên `127.0.0.1` tại cổng trống đầu tiên trong `[5173, 5174, 5175, 5176, 5177, 8080]`, phục vụ file tĩnh từ `WebApp/` kèm hỗ trợ `ETag` / `304 Not Modified`, `Cache-Control: no-cache, must-revalidate` và các header bảo mật (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`).
- `HostLauncherForm.cs` hiển thị bảng điều khiển trạng thái server và mở Microsoft Edge hoặc Google Chrome với tham số `--app=<url> --window-size=1400,900`.
- **Khi thêm class C# mới trong `Host/`, bắt buộc khai báo file đó ở cả `start-nexa.bat` và `Nexa.csproj`.**

### 2. Tầng Dữ liệu & Phương tiện Backend (`Server/api-server.js` + `WebApp/js/services/*.js`)
- **Backend Node.js REST API (`Server/api-server.js`)**: Cung cấp API endpoints tốc độ cao trên MySQL 8.4 LTS và Redis 8.10 Cache (port 5179), xác thực Stateless Bearer Token (HMAC-SHA256).
- **Module Bảo mật (`Server/security.js`)**: Mã hóa mật khẩu `scrypt` kèm salt 16-byte ngẫu nhiên, so sánh hằng thời gian `timingSafeEqual`, kiểm tra chữ ký nhị phân Magic-Bytes chặn mã độc upload, rate limiting brute-force và kẹp dải phân đoạn HTTP Range Streaming.
- **Client thuần REST (`WebApp/js/services/firebase-client.js`)**: Giao tiếp REST qua `fetch` (`get`, `set`, `update`, `push`, `remove`) có cơ chế gộp các yêu cầu GET đang bay (`inflightGets`) và bộ nhớ đệm đọc TTL ngắn (`1200ms`).
- **Kết nối gói dữ liệu xã hội song song $O(1)$ (`WebApp/js/services/social-bundle.js`)**: `fetchSocialBundle` tải dữ liệu xã hội trong một lệnh gộp có gửi kèm Bearer Token (Zero-Trust IDOR protection) để bảo vệ các mục riêng tư (`SavedPosts`, `BlockedUsers`).
- **Lưu trữ đa phương tiện (`WebApp/js/services/media-storage.js`)**: Nén ảnh phía client qua `<canvas>` (`320px` cho avatar, `1024px` cho bài đăng ở JPEG `0.82`) rồi upload qua server backend an toàn có kiểm tra magic bytes.

### 3. Kiến trúc Frontend SPA dạng Module (`WebApp/js/core/*` + `WebApp/js/features/*`)
- `js/core/state.js` xuất kho trạng thái trung tâm `AppState`, bảng hằng số cảm xúc và bộ tổng hợp âm thanh `StoryAudioEngine`.
- `js/core/dom-utils.js` xuất `refreshIcons()`, `showToast()`, `escapeHtml()`, `bindAvatar()`, `bindMediaImage()`, các hàm định dạng thời gian và `loginRateLimiter`.
- Mỗi phân hệ tính năng nằm độc lập trong `js/features/` và xuất hàm khởi tạo `init*Listeners()` được `js/app.js` gọi khi `DOMContentLoaded`. Phiên đăng nhập được xác thực mã hóa với server qua Bearer Token `nexa_auth_token`.

## Kỹ năng chuyên biệt của dự án (Project Skills)
Tham khảo các tài liệu kỹ năng sau khi chỉnh sửa từng phân hệ cụ thể:
- [`.claude/skills/firebase-backend/SKILL.md`](.claude/skills/firebase-backend/SKILL.md) — Các endpoint Firebase, lược đồ dữ liệu RTDB và quy tắc tối ưu hiệu năng.
- [`.claude/skills/feature-modules/SKILL.md`](.claude/skills/feature-modules/SKILL.md) — Đặc tả chức năng cho Auth, Stories, các chế độ Bảng tin, Cảm xúc & Bình luận 2 cấp, Đồ thị Theo dõi/Chặn, Messenger và Trang cá nhân/Báo cáo.
- [`.claude/skills/ui-design-system/SKILL.md`](.claude/skills/ui-design-system/SKILL.md) — Bảng màu Youthful Gradient, token bề mặt kính mờ (glassmorphism) và quy ước bố cục 3 cột trong `WebApp/css/`.
