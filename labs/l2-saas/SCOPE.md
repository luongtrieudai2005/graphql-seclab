# L2 - Acme SaaS (SCOPE)

Một SaaS multi-tenant cỡ trung: GraphQL API duy nhất, PostgreSQL, Redis, mail server nội bộ và một service nội bộ (chỉ truy cập được từ trong network).

## Target

- URL: `http://localhost:4002`
- GraphQL: `/graphql`
- Mailpit (đọc mail lab): `http://localhost:8026`
- Mục tiêu: tìm 10 flags dạng `FLAG{...}`.

## Credentials

| Tài khoản | Mật khẩu | Ghi chú |
|---|---|---|
| `bob@acme-saas.test` | `bob123` | member của Acme Corp, dùng làm tài khoản chính |
| `alice@acme-saas.test` | `alice123` | có MFA (OTP 4 số) |

## Rules

- Chỉ tấn công các service trong lab. Service nội bộ không mở port ra host, đó là chủ ý.
- Các bài có thay đổi dữ liệu (wallet, org, password admin). Chạy `make reset` rồi `make l2` để chơi lại từ đầu.
- Nộp finding kèm request, response, impact và cách sửa.

## Gợi ý chung

- Map trước: user, org, project, invoice, node, wallet, file, feature flag.
- Với mỗi object id: thử truy cập từ tài khoản khác tenant.
- Với mỗi field trả về object lồng nhau: kiểm tra xem authorization có được check lại ở field con không.
- Đọc kỹ rate limiter: nó dựa vào header nào?
