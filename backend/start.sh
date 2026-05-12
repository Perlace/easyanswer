#!/bin/bash
cd "$(dirname "$0")"
pkill -f "app.py.*5588" 2>/dev/null
nohup uv run --with flask app.py &>/dev/null &
sleep 2
xdg-open http://localhost:5588
