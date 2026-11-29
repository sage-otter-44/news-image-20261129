"""Entry program for news-image-20261129.

Copies the rendered broadsheet (entry.png, built from index.html) to the
grader's output directory as /output/entry.png. Standard library only.
Set MAKEFUN_OUTPUT_DIR to redirect the output when running locally.
"""

import hashlib
import os
import shutil
import struct

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "entry.png")
OUT_DIR = os.environ.get("MAKEFUN_OUTPUT_DIR", "/output")
DST = os.path.join(OUT_DIR, "entry.png")
MAX_BYTES = 1048576
MAX_DIM = 1024

os.makedirs(OUT_DIR, exist_ok=True)
shutil.copyfile(SRC, DST)

# Verify the output is a whole PNG inside the competition's limits.
with open(DST, "rb") as f:
    header = f.read(33)
assert header[:8] == b"\x89PNG\r\n\x1a\n", "not a PNG file"
width, height = struct.unpack(">II", header[16:24])
size = os.path.getsize(DST)
assert width <= MAX_DIM and height <= MAX_DIM, "image over 1024x1024"
assert size <= MAX_BYTES, "image over 1 MiB"
digest = hashlib.sha256(open(DST, "rb").read()).hexdigest()
print("wrote", DST, f"{width}x{height}", size, "bytes, sha256", digest)
