# Case 01 - Hints

Đây là bài black-box có hướng dẫn tối thiểu. Dừng ở mức nào cũng được.

## Mức 1: Hiểu bề mặt

- Introspection bật. Query schema và tìm các query liên quan CI.
- `ciConfig` nhận `projectId`, `content`, `dryRun`. Nó là một query, không phải mutation.

## Mức 2: Thử primitive

- Gọi `ciConfig` với `content` chứa `include:` và `remote:` trỏ tới `http://case01-bin:8030/test`.
- Xem `http://localhost:8030/log`: server đã thực hiện request ra ngoài.
- Biến của project được expand trong `content` trước khi fetch. Ví dụ `$SANDBOX_KEY` ở project của bạn.

## Mức 3: Lấy secret của nạn nhân

- Project 1 là `payments-service`, thuộc nạn nhân. Biến protected tên `DEPLOY_TOKEN`.
- Bạn không gọi được `ciConfig` cho project 1, nhưng bot (đang đăng nhập là nạn nhân) thì làm được.
- Query gửi bằng GET không cần CSRF token. Mutation thì có.
- Cần một trang tấn công redirect bot tới URL dạng:
  `http://case01-app:4000/graphql?query=...&variables=...`
- Request bin có sẵn trang redirect `/exploit?url=...`.
- Sau khi bot chạy query, flag xuất hiện trong `/log` của bin, ở path `/$DEPLOY_TOKEN.yaml`.
