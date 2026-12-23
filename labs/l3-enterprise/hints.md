# L3 - Hints

## 1. Federation SDL leak
- Introspection tắt, nhưng `_service` là field thường của gateway federation.
- Đoán tên field nếu chưa biết: gõ `_servic` xem suggestion.

## 2. Entity IDOR
- `_entities(representations:)` nhận danh sách `{ __typename, id }`.
- Gateway resolve entity thẳng xuống subgraph, không kiểm tra tenant.
- Thử `Invoice` id 2 bằng variables.

## 3. Entity type confusion
- Đọc SDL ở bài 1: có type nội bộ nào nằm trong union `_Entity` không?
- Gửi representation với `__typename` của type nội bộ đó.

## 4. Header trust
- Gateway chuyển `X-User-Role` của client xuống identity subgraph.
- Query `adminFlag` là chỗ nhận header đó. Thử set header khi gọi.

## 5. Subgraph field authorization
- `User.adminNotes` được resolve từ admin subgraph.
- Subgraph nhận user id của object, không nhận viewer id.
- Query `user(id: 1)` (admin) và xin `adminNotes`.

## 6. SSRF tới admin API
- `fetchUrl` fetch bất kỳ URL nào sau khi đăng nhập.
- Có service tên `admin-api` port 9001 trong network.
- Thử `/internal/flag`.

## 7. Subscription auth bypass
- Schema có subscription `adminEvents`.
- Gửi request SSE (`Accept: text/event-stream`) qua GET với query param.
- Không có check auth trong subscribe.
