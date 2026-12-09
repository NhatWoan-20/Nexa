# Nexa — All-in-One Social Network

<p align="center">
  <img src="logo.png" alt="Nexa Logo" width="120" height="120" />
</p>

<p align="center">
  <strong>Chia sẻ khoảnh khắc, lướt Reels và trò chuyện trực tuyến với bạn bè, người thân trên nền tảng mạng xã hội đa năng Nexa.</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Design-Purple%20Red%20Orange%20Pink%20Gradient-a855f7?style=for-the-badge&logo=data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMTIgMkM2LjQ4IDIgMiA2LjQ4IDIgMTJzNC40OCAxMCAxMCAxMCAxMC00LjQ4IDEwLTEwUzE3LjUyIDIgMTIgMnoiIGZpbGw9InVybCgjZ3JhZCkiLz48ZGVmcz48bGluZWFyR3JhZGllbnQgaWQ9ImdyYWQiIHgxPSIwIiB5MT0iMCIgeDI9IjI0IiB5Mj0iMjQiPjxzdG9wIG9mZnNldD0iMCUiIHN0b3AtY29sb3I9IiNhODU1ZjciLz48c3RvcCBvZmZzZXQ9IjI1JSIgc3RvcC1jb2xvcj0iI2ZmNTcyMiIvPjxzdG9wIG9mZnNldD0iNTAlIiBzdG9wLWNvbG9yPSIjZmY2YjZiIi8+PHN0b3Agb2Zmc2V0PSI3NSUiIHN0b3AtY29sb3I9IiNmZjVhOGYiLz48L2xpbmVhckdyYWRpZW50PjwvZGVmcz48L3N2Zz4=" alt="Design System" />
  <img src="https://img.shields.io/badge/.NET%20Framework-4.8-512BD4?style=for-the-badge&logo=.net" alt=".NET Framework" />
  <img src="https://img.shields.io/badge/Node.js-REST%20API-339933?style=for-the-badge&logo=node.js" alt="Node.js" />
  <img src="https://img.shields.io/badge/MySQL-8.4%20LTS-4479A1?style=for-the-badge&logo=mysql" alt="MySQL" />
  <img src="https://img.shields.io/badge/Redis-8.10-DC382D?style=for-the-badge&logo=redis" alt="Redis" />
</p>

## Giới thiệu

**Nexa** là ứng dụng mạng xã hội được phát triển bởi Nhóm 1 lớp NT106 tại Trường Đại học Công nghệ Thông tin (UIT). Ứng dụng kết hợp **WinForms Desktop Host (.NET Framework 4.8)** đóng vai trò máy chủ HTTP tĩnh đa luồng với **Web SPA Vanilla ES Module** mang phong cách thiết kế **Deep Purple → Coral Gradient & Glassmorphism**, kết nối trực tiếp tới **Node.js REST API Server** trên MySQL 8.4 LTS và Redis 8.10 Cache.

### Design System

Nexa sử dụng hệ thống màu gradient độc đáo (Deep Purple → Coral) kết hợp 5 màu chính:

- 💜 **Deep Purple** (#523BE0) — Sáng tạo, huyền bí
- 🔮 **Violet** (#9D4EDD) — Năng động, táo bạo
- 💗 **Fuchsia** (#C94EAC) — Rực rỡ, đam mê
- 🌸 **Pink** (#D94E7A) — Vui tươi, ấm áp
- 🧡 **Coral** (#FF7A66) — Rạng rỡ, khép dải gradient

Gradient chính: `linear-gradient(110deg, #523BE0 0%, #9D4EDD 45%, #D94E7A 75%, #FF7A66 100%)`

> 📖 Xem chi tiết tại [Brand Guidelines](docs/BRAND_GUIDELINES.md)

## Tính năng chính

- **Xác thực & Tài khoản**: Đăng nhập, đăng ký với mật khẩu băm SHA-256, đăng nhập nhanh bằng Google và khôi phục mật khẩu qua mã xác nhận.
- **Bảng tin (Newsfeed) & Tạo bài viết**: Hỗ trợ đăng ảnh đơn, album nhiều ảnh (carousel) hoặc video kèm bộ lọc màu, gắn thẻ vị trí, âm thanh; chuyển đổi giữa các chế độ *Dành cho bạn*, *Đang theo dõi* và *Xu hướng*.
- **Cảm xúc & Bình luận lồng 2 cấp**: Bộ chọn 6 biểu tượng cảm xúc, bình luận và trả lời bình luận thời gian thực, lưu bài viết yêu thích.
- **Tin 24h (Stories)**: Đăng tin ảnh/văn bản với nhạc nền Web Audio synthesizer và trình xem toàn màn hình.
- **Reels**: Trình phát video ngắn dọc với điều hướng cuộn mượt mà.
- **Khám phá & Tìm kiếm**: Lưới khám phá đa phương tiện, tìm kiếm tức thì theo tên, username, tiểu sử hoặc hashtag, gợi ý kết bạn và hệ thống Theo dõi / Chặn hai chiều.
- **Nhắn tin thời gian thực (Messenger)**: Trò chuyện trực tiếp, gửi ảnh, biểu tượng cảm xúc và khung chat thu nhỏ nổi (floating mini-chat dock).
- **Thông báo & Hồ sơ cá nhân**: Trung tâm thông báo thời gian thực, trang cá nhân tùy biến ảnh đại diện, thông tin giới thiệu và gửi báo cáo hỗ trợ.

## Bắt đầu sử dụng

### Yêu cầu hệ thống

- Hệ điều hành Windows có sẵn **.NET Framework 4.x** (hoặc [Visual Studio](https://visualstudio.microsoft.com/) hỗ trợ .NET Framework 4.8).
- Trình duyệt Microsoft Edge hoặc Google Chrome.
- (Tùy chọn) Python 3 nếu muốn chạy máy chủ tĩnh phục vụ trực tiếp thư mục `WebApp`.

### Cài đặt & Khởi chạy

1. **Sao chép kho mã nguồn**:
   ```bash
   git clone https://github.com/tranthehuuphuc/Group1_NT106.git
   ```

2. **Khởi chạy nhanh bằng script tự động**:
   Chạy tệp `start-nexa.bat` ở thư mục gốc của dự án:
   ```cmd
   start-nexa.bat
   ```
   Script sẽ tự động biên dịch `Nexa.exe` bằng trình biên dịch C# có sẵn của Windows, khởi chạy máy chủ nhúng tại `http://127.0.0.1:5173/` và mở giao diện ứng dụng Nexa.

3. **Hoặc mở bằng Visual Studio**:
   - Mở `Nexa.sln` trong Visual Studio.
   - Nhấn `F5` hoặc chọn `Build` > `Build Solution` rồi khởi chạy ứng dụng.

4. **Hoặc chạy trực tiếp giao diện Web SPA**:
   ```bash
   python -m http.server 5173 --directory WebApp
   ```
   Sau đó truy cập `http://127.0.0.1:5173/` trên trình duyệt.

## Công nghệ sử dụng

- **Desktop Host & Máy chủ nhúng**: C# (.NET Framework 4.8, Windows Forms, `TcpListener` đa luồng)
- **Giao diện người dùng (Frontend)**: HTML5, CSS3 (Youthful Gradient & Glassmorphism), Vanilla JavaScript (ES Modules, Zero-Build)
- **Backend API & Dịch vụ**: Node.js REST API Server (`Server/api-server.js`) với cơ chế xác thực Stateless Bearer Token (HMAC-SHA256)
- **Cơ sở dữ liệu & Bộ nhớ đệm**: MySQL 8.4 LTS kết hợp Redis 8.10 In-Memory Cache (hỗ trợ phân trang Reels và gộp Bundle song song $O(1)$)
- **Bảo mật & Mã hóa**: Băm mật khẩu `scrypt` với muối ngẫu nhiên (salt 16-byte), so sánh thời gian hằng `crypto.timingSafeEqual`, kiểm tra chữ ký nhị phân Magic-Bytes, giới hạn tần suất brute-force (Rate Limiting), kiểm soát quyền sở hữu Zero-Trust (IDOR Protection) và kẹp dải phân đoạn HTTP Range Streaming

## Kiểm thử bảo mật (Security Tests)

Chạy bộ kiểm thử tự động của module bảo mật backend:
```bash
node --test Server/security.test.js
```

## Đóng góp

Mọi đóng góp nhằm hoàn thiện Nexa đều được trân trọng:

1. Fork dự án
2. Tạo nhánh tính năng (`git checkout -b feature/TinhNangMoi`)
3. Commit thay đổi (`git commit -m 'Thêm tính năng mới'`)
4. Push lên nhánh (`git push origin feature/TinhNangMoi`)
5. Mở Pull Request

## Nhóm tác giả

- **Trần Thế Hữu Phúc**: [@tranthehuuphuc](https://github.com/tranthehuuphuc)
- **Trần Thị Thúy Vy**: [@vytr09](https://github.com/vytr09)
- **Lê Thị Bích Tuyền**: [@tuyen2201](https://github.com/tuyen2201)
- **Nguyễn Nhật Quang**: [@NhatWoan-20](https://github.com/NhatWoan-20)

## Giấy phép

Dự án được phân phối theo giấy phép MIT — xem chi tiết tại tệp [LICENSE.md](LICENSE.md).
