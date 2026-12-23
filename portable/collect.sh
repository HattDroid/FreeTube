#!/usr/bin/env bash
# Gives the build files fixed names, so that the links on the website always point to the latest release.
# Usage: collect.sh RUNTIME BUILD_FOLDER OUTPUT_FOLDER
set -Eeuo pipefail
# The names start with FreeTube on Windows and freetube on Linux
shopt -s nullglob nocaseglob

log=$(mktemp)

# Shows the reason in the summary of the workflow run
report() {
  local details
  details=$( (tail -n 15 "$log"; ls "$build") 2>&1 | tr -d '\r' | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')
  echo "::error title=collect.sh line $1::$2%0A$details"
}
trap 'report "$LINENO" "$BASH_COMMAND"' ERR

runtime=$1
build=$2
out=$3
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$out"
out=$(cd "$out" && pwd)

# take PATTERN NAME: there has to be exactly one match
take() {
  # no word splitting, as some names contain spaces
  local IFS= matches
  matches=("$build"/$1)
  if [ "${#matches[@]}" -ne 1 ]; then
    report "${BASH_LINENO[0]}" "Expected one file for $1, found ${#matches[@]}"
    exit 1
  fi
  mv "${matches[0]}" "$out/$2"
}

# make_portable ARCHIVE EXECUTABLE [FILES...]: adds portable.txt and FILES next to the executable
make_portable() {
  local archive="$out/$1" executable=$2 path folder temp
  shift 2
  path=$(7z l -ba -slt "$archive" | tr -d '\r' | tr '\\' '/' | sed -n 's/^Path = //p' | grep -xE "([^/]+/)?$executable")
  folder=$(dirname "$path")
  temp=$(mktemp -d)
  mkdir -p "$temp/$folder"
  touch "$temp/$folder/portable.txt"
  for file in "$@"; do cp "$file" "$temp/$folder/"; done
  (cd "$temp" && 7z a "$archive" ./* > "$log" 2>&1)
  7z l -ba -slt "$archive" | tr -d '\r' | tr '\\' '/' | sed -n 's/^Path = //p' | sed 's|^\./||' > "$temp/list"
  grep -qxF "${path%"$executable"}portable.txt" "$temp/list"
  echo "portable: $archive"
}

case $runtime in
  windows-x64) suffix= ;;
  windows-arm64) suffix=-arm64 ;;
  linux-x64) suffix= deb=amd64 rpm=x86_64 ;;
  linux-arm64) suffix=-arm64 deb=arm64 rpm=aarch64 ;;
  macos) ;;
  *) echo "Unknown runtime: $runtime" >&2; exit 1 ;;
esac

case $runtime in
  windows-*)
    take "freetube Setup *.exe" "FreeTube-$runtime-setup.exe"
    take "freetube [0-9]*.exe" "FreeTube-$runtime-portable.exe"
    for type in zip 7z; do
      take "freetube-*[0-9]$suffix-win.$type" "FreeTube-$runtime-portable.$type"
      make_portable "FreeTube-$runtime-portable.$type" FreeTube.exe "$here/import-from-freetube.bat"
    done
    ;;
  linux-*)
    take "FreeTube-*[0-9]$suffix.AppImage" "FreeTube-$runtime.AppImage"
    take "freetube_*_$deb.deb" "FreeTube-$runtime.deb"
    take "freetube-*.$rpm.rpm" "FreeTube-$runtime.rpm"
    if [ "$runtime" = linux-x64 ]; then
      take "freetube-*.pacman" "FreeTube-$runtime.pacman"
    fi
    for type in zip 7z; do
      take "freetube-*[0-9]$suffix.$type" "FreeTube-$runtime-portable.$type"
      make_portable "FreeTube-$runtime-portable.$type" freetube
    done
    ;;
  macos)
    # No portable.txt here: macOS runs downloaded apps from a read-only location until they are moved
    for type in dmg zip; do
      mac=-mac
      [ $type = zip ] || mac=
      # ARM64 has to be first, as the pattern for x64 matches both
      take "freetube-*[0-9]-arm64$mac.$type" "FreeTube-macos-arm64.$type"
      take "freetube-*[0-9]$mac.$type" "FreeTube-macos-x64.$type"
    done
    ;;
esac

ls -l "$out"
