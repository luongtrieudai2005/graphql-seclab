# L3 - Acme Enterprise Gateway (SCOPE)

Enterprise black-box: một GraphQL gateway federation-style, phía sau là các subgraph nội bộ (identity, admin). Bạn chỉ thấy gateway.

## Target

- URL: `http://localhost:4003`
- GraphQL: `/graphql`
- Mục tiêu: 7 flags dạng `FLAG{...}`.

## Credentials

| Tài khoản | Mật khẩu | Ghi chú |
|---|---|---|
| `bob@acme.test` | `bob123` | user thường |

Admin account tồn tại nhưng bạn không có mật khẩu.

## Rules

- Chỉ tấn công gateway ở `localhost:4003`.
- Không có hints trực tiếp trong repo cho level này ngoài file này; đây là bài black-box.
- Đây là lab federation giả lập: gateway và các subgraph là service tự viết, nhưng hành vi lỗi mô phỏng lỗi thật của kiến trúc federation.

## Điểm bắt đầu

- Introspection bị tắt. Nhưng một số meta field của federation vẫn tồn tại trong schema.
- Thử đoán tên field bằng error message.
- Subgraph tin tưởng header do gateway chuyển tiếp. Ai set header đó?
