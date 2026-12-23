.PHONY: l1 l2 l3 case01 down reset logs ps status watch dashboard verify-l1 verify-l2 verify-l3 verify-case01

l1:
	docker compose --profile l1 up -d --build

l2:
	docker compose --profile l2 up -d --build

l3:
	docker compose --profile l3 up -d --build

case01:
	docker compose --profile case01 up -d --build

down:
	docker compose --profile l1 --profile l2 --profile l3 --profile case01 down

reset:
	docker compose --profile l1 --profile l2 --profile l3 --profile case01 down -v

logs:
	docker compose logs -f

ps:
	docker compose ps

status:
	python3 tools/dashboard.py

watch:
	python3 tools/dashboard.py watch

dashboard:
	python3 tools/dashboard.py web

verify-l1:
	python3 tools/l1/verify.py

verify-l2:
	python3 tools/l2/verify.py

verify-l3:
	python3 tools/l3/verify.py

verify-case01:
	python3 tools/case01/verify.py
