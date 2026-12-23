# L2 - Hints

## 1. Project BOLA
- Query `project(id:)` có kiểm tra tenant không?
- Bob thuộc Acme Corp (org 1). Thử id của org khác.

## 2. BFLA trên admin mutation
- Mutation `adminSetFeatureFlag` yêu cầu gì: đăng nhập, hay đúng role?
- Bob là member thường.

## 3. Field-level authorization
- `organization(id:)` có check membership. Nhưng `Organization.billingSecret` là field resolver riêng.
- Thử đi qua một user thuộc org khác: `user(id: 1) { organization { billingSecret } }`.

## 4. Relay node
- `node(id:)` nhận global id dạng base64 của `Type:id`.
- Thử `Invoice:2`, và dùng inline fragment để lấy field của Invoice.

## 5. MFA brute force
- OTP chỉ 4 số, không lockout.
- Rate limiter key lấy từ `X-Forwarded-For`. Header này do client gửi.
- Có thể gộp nhiều lần thử vào một HTTP request bằng alias.

## 6. Race condition
- `redeemCoupon` đọc trạng thái coupon, chờ, rồi mới ghi.
- Gửi nhiều request đồng thời với cùng coupon.

## 7. SSRF
- `fetchUrl` fetch URL bất kỳ từ server.
- Có service nội bộ tên `internal-api`, port 9000, không mở ra host.
- Thử đường dẫn metadata quen thuộc.

## 8. Path traversal
- `uploadFile` và `downloadFile` ghép tên file vào thư mục uploads.
- Thư mục uploads nằm ở `/app/uploads`; secret nằm ở `/app/secrets`.

## 9. Reset token
- Request reset cho `admin@acme-saas.test`.
- Token không random. Thử hàm hash phổ biến của email.

## 10. Mass assignment
- `updateProfile` nhận `ProfileInput`. Field nào bị map thẳng vào cột DB?
- `orgId` đổi tenant của chính bạn. Sau đó `organization(id: 2) { privateData }`.
