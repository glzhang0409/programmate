FROM docker.m.daocloud.io/library/python:3.10-slim

# 设置工作目录
WORKDIR /app

# 复制依赖文件
COPY requirements.txt .

# 创建简化的 requirements.txt（移除本地路径依赖）
RUN echo "flask==2.3.3" > requirements-docker.txt && \
    echo "werkzeug==2.3.8" >> requirements-docker.txt && \
    echo "flask-cors==4.0.0" >> requirements-docker.txt && \
    echo "flask-session==0.6.0" >> requirements-docker.txt && \
    echo "redis==4.6.0" >> requirements-docker.txt && \
    echo "requests==2.32.3" >> requirements-docker.txt && \
    echo "langchain==0.0.350" >> requirements-docker.txt && \
    echo "langchain-community==0.0.20" >> requirements-docker.txt && \
    echo "langchain-core==0.1.23" >> requirements-docker.txt && \
    echo "langsmith==0.0.87" >> requirements-docker.txt && \
    echo "packaging==23.2" >> requirements-docker.txt && \
    echo "numpy==1.26.4" >> requirements-docker.txt && \
    echo "pandas==2.1.4" >> requirements-docker.txt && \
    echo "python-dotenv==1.0.0" >> requirements-docker.txt && \
    echo "openpyxl==3.1.2" >> requirements-docker.txt && \
    echo "openai>=1.0.0" >> requirements-docker.txt && \
    echo "flask-sqlalchemy==3.1.1" >> requirements-docker.txt && \
    echo "pymysql==1.1.0" >> requirements-docker.txt && \
    echo "PyJWT>=2.8.0" >> requirements-docker.txt && \
    echo "defusedxml==0.7.1" >> requirements-docker.txt && \
    echo "gunicorn==22.0.0" >> requirements-docker.txt

# 安装 gcc（作业模式本地编译需要）
# RUN apt-get update && apt-get install -y gcc && rm -rf /var/lib/apt/lists/*
RUN echo "deb https://mirrors.aliyun.com/debian/ trixie main" > /etc/apt/sources.list && \
    echo "deb https://mirrors.aliyun.com/debian-security/ trixie-security main" >> /etc/apt/sources.list && \
    echo "deb https://mirrors.aliyun.com/debian/ trixie-updates main" >> /etc/apt/sources.list && \
    apt-get update && \
    apt-get install -y build-essential nodejs && \
    rm -rf /var/lib/apt/lists/*

# 安装 Python 依赖
RUN pip install --no-cache-dir -i https://mirrors.aliyun.com/pypi/simple/ --trusted-host mirrors.aliyun.com -r requirements-docker.txt

# 复制应用代码
COPY app.py cas_auth.py config.py llm_settings.py config_programming_assistant.py app_xiaohang.py app_xiaohang_enhanced.py app_teaching.py app_push.py models.py retriever.py ./
COPY static/ ./static/
COPY TeachingAgent/ ./TeachingAgent/
COPY generator_kit/ ./generator_kit/
COPY xiaohang_integration/ ./xiaohang_integration/
COPY admin/ ./admin/
COPY app_pregenerator/ ./app_pregenerator/
COPY data/ ./data/
COPY leetcode_db.json ./leetcode_db.json
COPY 代码诊断/ ./代码诊断/
COPY 分析结果/ ./分析结果/

# 创建非 root 用户
RUN useradd --create-home --shell /bin/bash app && \
    chown -R app:app /app
USER app

# 暴露端口
EXPOSE 5000

# 设置启动命令
CMD ["gunicorn", "--bind", "0.0.0.0:5000", "--workers", "1", "--threads", "8", "--timeout", "600", "--access-logfile", "-", "--error-logfile", "-", "app:app"]
