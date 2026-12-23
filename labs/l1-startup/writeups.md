# L1 - Writeups

> Chỉ đọc sau khi đã tự thử. Mỗi bài gồm nguyên nhân, exploit và cách sửa.

## 1. Introspection bật trên dev endpoint
**Root cause:** `/graphql/dev` (dùng cho playground) vẫn được deploy, không giới hạn network.
**Exploit:**
```bash
curl -s -X POST localhost:4001/graphql/dev -H 'content-type: application/json' \
  -d '{"query":"{ __schema { types { name description } } }"}'
```
Flag nằm trong description của type `BuildInfo`.
**Fix:** tắt introspection ở mọi môi trường public, chặn dev endpoint bằng auth/network policy.

## 2. Field suggestion
**Root cause:** validation error của graphql-js gợi ý field gần giống, kể cả field không được document.
**Exploit:**
```graphql
{ internalNot }
# Cannot query field "internalNot" ... Did you mean "internalNote"?
{ internalNote }
```
**Fix:** tắt suggestion khi introspection tắt (`NoSchemaIntrospectionCustomRule` + `formatError` ẩn suggestion), hoặc không để field nhạy cảm trong schema.

## 3. IDOR trên `user(id:)`
**Root cause:** resolver không kiểm tra quyền sở hữu, trả toàn bộ object kể cả `apiKey`, `passwordHash`.
**Exploit:** `{ user(id: 1) { username apiKey passwordHash } }`
**Fix:** field-level authorization, chỉ trả dữ liệu public; API key không bao giờ expose qua GraphQL.

## 4. Thiếu authentication trên admin query
**Root cause:** `adminDashboard` không check `ctx.viewer`.
**Exploit:** `{ adminDashboard { totalUsers flag } }`
**Fix:** middleware authz cho toàn bộ namespace admin (deny by default).

## 5. SQL injection trong `searchPosts`
**Root cause:** `WHERE title ILIKE '%${term}%'` ghép chuỗi.
**Exploit:**
```graphql
{ searchPosts(term: "' UNION SELECT 1,'leak',value,1 FROM secrets -- ") { title body } }
```
**Fix:** parameterized query (`$1`), least privilege DB role.

## 6. OTP brute force qua alias batching
**Root cause:** rate limit ở tầng HTTP (30 req/s) nhưng mỗi request có thể chứa hàng nghìn operation; OTP chỉ 4 số và không có lockout theo tài khoản.
**Exploit:** gửi 10 request, mỗi request 1000 alias `login(alice, otp: "xxxx")`, lấy token đúng, query `me { privateNote }`.
**Fix:** rate limit theo account + operation, lockout sau N lần sai, OTP dài hơn và dùng một lần.

## 7. Mass assignment leo quyền
**Root cause:** `updateUser` map mọi field của input, gồm `role`.
**Exploit:**
```graphql
mutation { updateUser(id: 3, input: { role: "admin" }) { role } }
{ adminVault }
```
**Fix:** allowlist field user được tự sửa; role chỉ được set bởi admin flow có kiểm tra.

## 8. JWT `alg: none`
**Root cause:** verify tự viết chấp nhận `alg: none` và bỏ qua chữ ký.
**Exploit:** token `header {"alg":"none"} . payload {"sub":1} .` (chữ ký rỗng), query `me { vaultCode }`.
**Fix:** dùng thư viện chuẩn, pin algorithm, reject `none`, verify `iss/aud/exp`.

## 9. Path traversal khi tải report
**Root cause:** `path.join(REPORTS_DIR, name)` không chuẩn hóa/không giới hạn.
**Exploit:** `{ downloadReport(name: "../../secrets/secret.txt") }`
**Fix:** resolve path và kiểm tra `resolved.startsWith(REPORTS_DIR + sep)`, hoặc map id sang file cố định.

## 10. Debug endpoint lộ env
**Root cause:** route `/debug` trả `process.env`, còn trong `robots.txt`.
**Exploit:** `curl localhost:4001/debug`
**Fix:** xóa route khỏi production, không đưa endpoint nội bộ vào robots.txt.
