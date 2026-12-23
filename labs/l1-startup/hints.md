# L1 - Hints

Từng bài có 3 mức gợi ý, đọc từ trên xuống, dừng khi đủ.

## 1. Introspection leak
- Mức 1: Endpoint chính chặn introspection, nhưng có endpoint khác...
- Mức 2: Đọc `robots.txt`.
- Mức 3: `POST /graphql/dev` với `{ __schema { types { description } } }`.

## 2. Field suggestion
- Mức 1: Introspection tắt không có nghĩa là không đoán được field.
- Mức 2: Gõ sai tên field và đọc message "Did you mean".
- Mức 3: `{ internalNot }` cho ra suggestion `internalNote`.

## 3. IDOR
- Mức 1: `user(id:)` nhận id bất kỳ.
- Mức 2: Admin là user id 1.
- Mức 3: `{ user(id: 1) { username apiKey } }`.

## 4. Missing auth
- Mức 1: Có query admin không kiểm tra token.
- Mức 2: Schema có `adminDashboard`.
- Mức 3: `{ adminDashboard { totalUsers flag } }` không cần header.

## 5. SQL injection
- Mức 1: `searchPosts` ghép chuỗi trực tiếp vào SQL.
- Mức 2: Dùng `union select` từ bảng `secrets`.
- Mức 3: `{ searchPosts(term: "' UNION SELECT 1,'leak',value,1 FROM secrets -- ") { title body } }`.

## 6. OTP batching
- Mức 1: Rate limit đếm HTTP request, không đếm GraphQL operation.
- Mức 2: Một request có thể chứa nhiều alias `a1: login(...)`.
- Mức 3: Brute force OTP 4 số của `alice` bằng 1000 alias/request, sau đó `me { privateNote }`.

## 7. Mass assignment
- Mức 1: `updateUser` nhận `input` object, hãy xem field nào bị lọc.
- Mức 2: `UpdateUserInput` có field `role`.
- Mức 3: Login `bob`, `updateUser(id: 3, input: { role: "admin" })`, rồi query `adminVault`.

## 8. JWT alg none
- Mức 1: JWT được verify bằng tay.
- Mức 2: Thử header `{"alg":"none"}`.
- Mức 3: Tạo `base64url({"alg":"none"}) + "." + base64url({"sub":1}) + "."`, gửi vào `Authorization: Bearer`, query `me { vaultCode }`.

## 9. Path traversal
- Mức 1: Có tính năng tải report.
- Mức 2: Tên file được join trực tiếp vào thư mục.
- Mức 3: `{ downloadReport(name: "../../secrets/secret.txt") }`.

## 10. Debug endpoint
- Mức 1: Có endpoint debug bị bỏ quên.
- Mức 2: `robots.txt` liệt kê nó.
- Mức 3: `GET /debug`.
