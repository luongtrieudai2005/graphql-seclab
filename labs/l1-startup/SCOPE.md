# L1 - Acme Startup API (SCOPE)

Giả lập một startup nhỏ: một GraphQL server duy nhất, auth JWT tự viết, PostgreSQL.

## Target

- URL: `http://localhost:4001`
- GraphQL: `/graphql`
- Mục tiêu: tìm **10 flags** dạng `FLAG{...}`.

## Credentials

| Tài khoản | Mật khẩu | Ghi chú |
|---|---|---|
| `alice` | `alice123` | MFA (OTP) đang bật |
| `bob` | `bob123` | User thường |

## Rules

- Chỉ tấn công `localhost:4001` (container lab), không tấn công máy host.
- Không cần DoS thật; các bài đều đọc/leo quyền được.
- Dùng mọi tool thoải mái: curl, Altair, Burp/InQL, graphqlmap, clairvoyance, script tự viết.
- Ghi lại từng finding kèm: request, response, root cause, impact, remediation.

## Gợi ý cách bắt đầu

1. Recon endpoint (`robots.txt`, dev tooling, methods GET/POST).
2. Dump schema nếu có thể; nếu không, dùng error message.
3. Map `role` × `object` × `field` để tìm authz sai.
4. Với từng mutation: thử input thừa field, thử đổi `id`, thử bỏ auth.
