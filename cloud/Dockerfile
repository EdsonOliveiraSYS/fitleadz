FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 1000 fitleadz && install -d -o fitleadz -g fitleadz /home/fitleadz/app /home/fitleadz/app/dados
USER fitleadz
WORKDIR /home/fitleadz/app
ENV PATH="/home/fitleadz/.local/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
COPY --chown=fitleadz:fitleadz prospecting/requirements.txt ./prospecting/requirements.txt
RUN pip install --no-cache-dir -r prospecting/requirements.txt \
    && python -c "import duckdb; duckdb.connect().execute('INSTALL httpfs')"
COPY --chown=fitleadz:fitleadz prospecting/ ./prospecting/
EXPOSE 7860
CMD ["python", "prospecting/cloud_server.py"]
