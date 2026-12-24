#!/bin/sh
cd "$(dirname "$0")" || exit 1
sh ./install.sh "$@"
status=$?
if [ "$#" -eq 0 ] && [ -t 0 ]; then
  printf '\n%s' '按回车关闭安装窗口。'
  read -r ignored
fi
exit "$status"
