#!/bin/sh
# Serves the demo website, or the real app (needs a database and settings) when RUN_REAL_APP=true.
if [ "$RUN_REAL_APP" = "true" ]; then module=app.main; else module=app.demo; fi
echo "Starting $module on port ${PORT:-8080}"
exec python -m uvicorn "$module:app" --host 0.0.0.0 --port "${PORT:-8080}"
