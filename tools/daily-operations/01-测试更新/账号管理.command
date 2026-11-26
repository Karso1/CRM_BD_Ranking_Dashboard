#!/bin/bash
cd "$(dirname "$0")/../../.." || exit 1
open "https://staging.upaydashboard.com/?settings=accounts&lang=zh"
result=$?
printf '\n按 Enter 关闭窗口…'
read -r
exit "$result"
