#!/bin/bash
# Double-click this file in Finder to start Athlete OS.
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npm start
