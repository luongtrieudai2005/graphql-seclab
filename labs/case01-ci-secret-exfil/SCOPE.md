# Case 01 - BuildGrid CI: one-click exfiltration of CI secrets

Lab dựng lại một case study thật về GraphQL trên GitLab, nhưng bằng một sản phẩm CI hư cấu tên BuildGrid. Không có code nào của GitLab được copy; chỉ mô phỏng đúng nguyên nhân và đúng chuỗi khai thác.

## Case study gốc

- Writeup: https://albatraoz.hashnode.dev/stealing-gitlab-cicd-secrets-via-graphql
- Issue công khai: https://gitlab.com/gitlab-org/gitlab/-/issues/520373
- Đã fix trong GitLab 18.4 (tháng 9/2025), không có CVE.

Tóm tắt: GraphQL query gửi qua GET không có CSRF protection, vì thiết kế giả định query là read-only. Nhưng query `ciConfig` (lint file CI YAML) lại có side effect: nó resolve các biến CI/CD, kể cả biến protected, rồi thực hiện HTTP request ra ngoài khi gặp `include: remote:`. Kẻ tấn công lừa nạn nhân mở một link. Browser của nạn nhân gửi GET request kèm session cookie. Server chèn giá trị biến bí mật vào URL remote rồi fetch webhook của attacker. Secret nằm ngay trong path của request, attacker đọc log webhook là lấy được.

## Target

- App: `http://localhost:4004`, GraphQL tại `/graphql`
- Request bin, đóng vai webhook và trang tấn công: `http://localhost:8030`
  - `/log` xem request đã nhận, `/clear` xoá log
  - `/exploit?url=...` trả về redirect tới `url` (trang tấn công)
- Victim bot, đóng vai browser của nạn nhân: `http://localhost:8031/visit?url=...`

## Credentials

| Tài khoản | Mật khẩu | Ghi chú |
|---|---|---|
| `bob@buildgrid.test` | `bob123` | user thường, sở hữu project `sandbox` |

Nạn nhân (`victim@buildgrid.test`) sở hữu project `payments-service` với biến protected `DEPLOY_TOKEN`. Bạn không có mật khẩu của nạn nhân. Bot có session cookie hợp lệ của nạn nhân.

## Goal

Lấy giá trị của biến protected `DEPLOY_TOKEN`, dạng `FLAG{...}`, bằng cách khiến bot thực thi một GraphQL query do bạn kiểm soát.

## Rules

- Chỉ tấn công các service trong lab ở localhost. Không tấn công máy host.
- Bot chỉ dùng để mô phỏng nạn nhân trong lab này.
- Ghi lại report: request, response, impact, remediation.

## Khác biệt so với case thật

- Không có browser thật. Bot theo redirect thay vì chạy JavaScript.
- Không có webhook.site. Request bin là service local, log request vào bộ nhớ.
- Việc expand biến và fetch remote include được rút gọn, nhưng đúng thứ tự: expand trước, fetch sau.
- Ứng dụng dùng dữ liệu in-memory. Restart container là reset.
