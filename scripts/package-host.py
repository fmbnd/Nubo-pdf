"""Package one clean Vite build for static hosts and Caddy 2."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json
import re
import subprocess

root = Path(__file__).resolve().parents[1]
dist = root / "dist"
out = root / "host-package"
version = json.loads((root / "package.json").read_text())["version"]
revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=root).strip()

# Use the same four response headers for both hosting paths.
rules = (dist / "_headers").read_text().splitlines()
if rules[0] != "/*":
    raise ValueError("Expected one global header policy")
headers = {}
for line in rules[1:]:
    name, value = line.strip().split(": ", 1)
    headers[name] = value
if set(headers) != {"Content-Security-Policy", "Referrer-Policy", "Permissions-Policy",
                    "X-Content-Type-Options"}:
    raise ValueError("Review the changed header policy before packaging")

template = (root / "hosting" / "Caddyfile.template").read_text()
directives = "\n        ".join(f'{name} "{value}"' for name, value in headers.items())
config = template.replace("# BUILD_HEADERS", directives)
if config == template:
    raise ValueError("Missing Caddy header placeholder")

# Exclude stray documents, local configuration and build leftovers.
tracked = subprocess.check_output(["git", "ls-files", "-z", "public"], cwd=root)
assets = {name.removeprefix("public/") for name in tracked.decode().split("\0") if name}
required = assets | {
    "_headers", "index.html", "editor.html", "sw.js",
    "ocr/eng.traineddata.gz", "ocr/por.traineddata.gz",
    "ocr/tesseract-core-lstm.wasm.js", "ocr/worker.min.js",
}
generated = re.compile(r"assets/[\w.-]+-[\w-]{8}\.(?:css|js|mjs|svg|wasm|woff2)")
files = {}
for path in sorted(dist.rglob("*")):
    if path.is_symlink():
        raise ValueError(f"Unexpected symlink in the site build: {path}")
    if path.is_file():
        name = path.relative_to(dist).as_posix()
        if name not in required and not generated.fullmatch(name):
            raise ValueError("Unexpected file in dist. Start with a clean build.")
        data = path.read_bytes()
        if name in assets and data != (root / "public" / name).read_bytes():
            raise ValueError(f"Static asset differs from public/: {name}")
        files[name] = data
if not required <= files.keys():
    raise ValueError("Build the complete web app before packaging")
if version.encode() not in files["index.html"]:
    raise ValueError("Rebuild the site after a version change")


def package(title, contents):
    # Fixed timestamps and permissions keep repeat builds comparable.
    path = out / f"Nubo-{version}-{title}.zip"
    with ZipFile(path, "w") as archive:
        archive.comment = revision
        for name, data in sorted(contents.items()):
            info = ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, ZIP_DEFLATED, compresslevel=9)
    with ZipFile(path) as check:
        if any(check.read(name) != data for name, data in contents.items()):
            raise ValueError(f"Archive comparison failed for {title}")
    return f"{sha256(path.read_bytes()).hexdigest()}  {path.name}\n"


out.mkdir(exist_ok=True)
static = package("Web", files)
caddy = {"public/" + name: data for name, data in files.items() if name != "_headers"}
caddy["Caddyfile"] = config.encode()
caddy["README.md"] = (root / "hosting" / "README.md").read_bytes()
server = package("Caddy", caddy)
(out / "SHA256SUMS").write_text(static + server, encoding="ascii", newline="\n")
print(static + server, end="")
