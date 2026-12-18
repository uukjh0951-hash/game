# ===========================================================================
# 파티 아레나 · 컨테이너 이미지
#
# 로컬 빌드/실행:
#   docker build -t party-arena .
#   docker run --rm -p 8080:8080 -e PORT=8080 party-arena
#
# Render Blueprint 를 쓰지 않고 컨테이너를 지원하는 곳
# (Google Cloud Run, Koyeb, Northflank, Fly.io 등)에 올릴 때 사용하세요.
# 대부분의 플랫폼이 PORT 환경 변수를 주입하며, server.py 가 그 값을 사용합니다.
# ===========================================================================
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=8080

WORKDIR /app

# 의존성 먼저 설치 (레이어 캐시 활용)
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# 서버 실행에 필요한 파일만 복사
COPY server.py ./
COPY party ./party
COPY web ./web

EXPOSE 8080

# -X utf8: 컨테이너 로케일과 무관하게 한글 로그가 깨지지 않도록
CMD ["python", "-X", "utf8", "server.py"]
