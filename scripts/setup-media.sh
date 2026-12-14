#!/bin/sh
# Installs the audio libraries (librosa, WhisperX) once per machine.
# Runs in the background from the SessionStart hook, so sessions never wait on it.
# Log: /tmp/setup-media.log
set -u

if python3 -c "import librosa, whisperx" >/dev/null 2>&1; then
  exit 0
fi

LOCK=/tmp/setup-media.lock
[ -e "$LOCK" ] && exit 0
touch "$LOCK"

{
  echo "[setup-media] $(date) installing librosa + whisperx"
  # CPU-only torch first, so WhisperX doesn't pull multi-GB CUDA wheels.
  python3 -m pip install --quiet --break-system-packages \
    --index-url https://download.pytorch.org/whl/cpu torch torchaudio || true
  python3 -m pip install --quiet --break-system-packages librosa whisperx
  echo "[setup-media] $(date) done"
} >>/tmp/setup-media.log 2>&1

rm -f "$LOCK"
