#!/bin/bash
# Removes the Athlete OS Mac app and background server. Your data and the project folder stay.
LABEL="com.athleteos.server"
launchctl bootout "gui/$(id -u)/$LABEL" 2> /dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist"
rm -rf "/Applications/Athlete OS.app" "$HOME/Applications/Athlete OS.app"
echo "Removed. Your data is still in the athlete-os folder (data/ and backups/). Use npm start to run it from Terminal."
