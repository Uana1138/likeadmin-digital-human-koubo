#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")"
root=$(pwd -P)
profile=${KOUBO_CONFIG_DIR:-"$HOME/.config/likeadmin-koubo"}
export KOUBO_CONFIG_DIR="$profile"

# Finder's Terminal starts with a short PATH.
if [ "$(uname -s)" = Darwin ]; then
  export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
fi
if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 &&
  node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)'; then
  exec node "$root/scripts/setup.mjs" "$@"
fi

case "$(uname -s)" in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  *) printf '%s\n' '此脚本用于 macOS 和 Linux。Windows 请双击安装.cmd。' >&2; exit 1 ;;
esac
case "$(uname -m)" in
  arm64|aarch64) arch=arm64 ;;
  x86_64|amd64) arch=x64 ;;
  *) printf '%s\n' '本向导支持 64 位 x64 和 ARM64。' >&2; exit 1 ;;
esac

version=$(head -n 1 "$root/scripts/node-release.txt")
name="node-$version-$os-$arch"
archive="$name.tar.gz"
bin="$profile/runtime/$name/bin"
if [ ! -x "$bin/node" ]; then
  checksum=$(awk -v name="$archive" '$2 == name { print $1 }' "$root/scripts/node-release.txt")
  [ "${#checksum}" -eq 64 ]
  mkdir -p "$profile/runtime"
  temp=$(mktemp -d "$profile/runtime/.node-XXXXXX")
  trap 'rm -rf "$temp"' EXIT HUP INT TERM
  cache=${KOUBO_DOWNLOAD_CACHE:-"$profile/downloads"}
  printf '%s\n' '正在准备 Node.js。第一次安装需要下载，后续会复用。'
  if [ -f "$cache/$archive" ]; then
    cp "$cache/$archive" "$temp/$archive"
  else
    curl --fail --location --silent --show-error --retry 2 --connect-timeout 20 \
      "https://nodejs.org/dist/$version/$archive" -o "$temp/$archive"
  fi
  if command -v shasum >/dev/null 2>&1; then
    actual=$(shasum -a 256 "$temp/$archive" | awk '{print $1}')
  else
    actual=$(sha256sum "$temp/$archive" | awk '{print $1}')
  fi
  [ "$actual" = "$checksum" ] || { printf '%s\n' 'Node.js 下载校验失败。请重试。' >&2; exit 1; }
  tar -xzf "$temp/$archive" -C "$temp"
  if [ ! -d "$profile/runtime/$name" ]; then
    mv "$temp/$name" "$profile/runtime/$name"
  fi
  rm -rf "$temp"
  trap - EXIT HUP INT TERM
fi

export PATH="$bin:$PATH"
exec "$bin/node" "$root/scripts/setup.mjs" "$@"
