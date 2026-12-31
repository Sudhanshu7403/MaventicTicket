# Holds two builds of the website: the demo, and the real app served together with the API.
FROM node:24-slim AS frontend
WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN VITE_DEMO=true npm run build -- --outDir /out/demo && VITE_DEMO=false npm run build -- --outDir /out/static

FROM python:3.12-slim
WORKDIR /srv
ENV PYTHONUNBUFFERED=1 APP_ENV=production
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY start.sh ./
COPY --from=frontend /out/ ./
RUN useradd --no-create-home app
USER app
CMD ["sh", "start.sh"]
