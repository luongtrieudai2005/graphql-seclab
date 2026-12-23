# GraphQL SecLab

Lab GraphQL có chủ đích chứa lỗ hổng, chạy local bằng Docker, phục vụ luyện pentest và bug bounty. Không phải CTF: mỗi bài là một lỗi thật gặp trong báo cáo bounty hoặc pentest doanh nghiệp, và mục tiêu là luyện quy trình recon, khai thác, đánh giá impact, viết report.

Ba level, ba kiểu môi trường khác nhau:

| Level | Mô hình | Target | Số bài |
|---|---|---|---|
| L1 | Startup một service, JWT tự viết, PostgreSQL | `http://localhost:4001` | 10 |
| L2 | SaaS multi-tenant, Postgres + Redis + Mailpit + internal API | `http://localhost:4002` | 10 |
| L3 | Enterprise gateway federation-style + subgraph nội bộ | `http://localhost:4003` | 7 |
| Case 01 | Dựng lại case study thật: GitLab CI/CD secret exfiltration qua GraphQL | `http://localhost:4004` | 1 |

Tổng cộng 27 lỗ hổng ở 3 level và 1 case study thật, tất cả đều có script verify chạy thật.

## Cảnh báo

Các service này cố ý có lỗ hổng và cố ý dùng mật khẩu yếu. Chỉ chạy local. Compose bind ra `127.0.0.1`. Không deploy ra Internet hoặc mạng công ty.

## Quick start

Yêu cầu: Docker (đã test với Docker 29 và Compose v5), Python 3 nếu muốn chạy script verify.

Chạy từng level:

```bash
make l1       # http://localhost:4001
make l2       # http://localhost:4002, Mailpit UI: http://localhost:8026
make l3       # http://localhost:4003
make case01   # http://localhost:4004, request bin: :8030, victim bot: :8031
```

Có thể chạy nhiều level cùng lúc vì mỗi level dùng port và database riêng.

## Dashboard

Xem trạng thái toàn bộ lab thay vì nhớ từng lệnh:

```bash
make status     # bảng trạng thái một lần
make watch      # refresh mỗi 3 giây
make dashboard  # web UI: http://127.0.0.1:8090
```

Web dashboard hiển thị container, endpoint, credentials, docs và có nút Start, Stop, Reset cho từng lab. Reset xoá container và dữ liệu của đúng lab đó. Checkbox theo dõi tiến độ từng bài, lưu trong `progress.json`.

Tài liệu từng level:

- `labs/l1-startup/`: SCOPE, hints, writeups
- `labs/l2-saas/`: SCOPE, hints, writeups
- `labs/l3-enterprise/`: SCOPE, hints, writeups
- `labs/case01-ci-secret-exfil/`: SCOPE (kèm nguồn case study gốc), hints, writeups

## Tài khoản

| Level | Tài khoản | Mật khẩu |
|---|---|---|
| L1 | `alice` | `alice123` (có MFA) |
| L1 | `bob` | `bob123` |
| L2 | `bob@acme-saas.test` | `bob123` |
| L2 | `alice@acme-saas.test` | `alice123` (có MFA) |
| L3 | `bob@acme.test` | `bob123` |
| Case 01 | `bob@buildgrid.test` | `bob123` |

## Kiểm tra lab còn giải được

Mỗi level có script verify tự khai thác toàn bộ lỗ hổng và so flag:

```bash
python3 tools/l1/verify.py
python3 tools/l2/verify.py
python3 tools/l3/verify.py
python3 tools/case01/verify.py
```

Script cần target đang chạy. Vài bài có thay đổi dữ liệu (đổi role, đổi org, cộng ví, đổi mật khẩu admin), nên muốn chơi lại sạch từ đầu:

```bash
make reset   # xoá volume
make l2
```

## Cấu trúc

```text
graphql-seclab/
├── docker-compose.yml     # profiles l1, l2, l3
├── Makefile
├── services/
│   ├── l1/                # Acme Startup API
│   ├── l2/                # Acme SaaS
│   ├── l3/                # gateway, identity subgraph, admin subgraph
│   ├── case01/            # BuildGrid CI, request bin, victim bot
│   └── internal-api/      # service nội bộ cho SSRF ở L2
├── labs/                  # SCOPE, hints, writeups, registry.json
└── tools/                 # verify.py từng level, dashboard.py
```

## Stack

Node.js 22, GraphQL Yoga, PostgreSQL 16, Redis 7, Mailpit, Docker Compose. L3 mô phỏng federation bằng gateway và subgraph HTTP tự viết, dữ liệu giữ trong memory vì trọng tâm là lỗi ở tầng gateway.

## Tooling gợi ý

Altair hoặc GraphiQL để query, Burp Suite + InQL, `clairvoyance` khi introspection bị tắt, `graphw00f` để fingerprint, `jwt_tool`, và script Python tự viết cho batching.
