"""Build the standalone, local-only demo. Never copy a runtime directory."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
folder = "拾语-本地试用版/"
archive = ROOT / "dist" / (sys.argv[1] if len(sys.argv) > 1 else "拾语-本地试用版-20261213.zip")
archive.parent.mkdir(exist_ok=True)
source = json.loads((ROOT / "package.json").read_text(encoding="utf8"))
manifest = {
    "name": "shiyu-local-trial",
    "private": True,
    "type": "module",
    "engines": {"node": ">=22"},
    "scripts": {k: v for k, v in source["scripts"].items() if k.startswith("studio")},
    "devDependencies": {"playwright-core": "1.65.2"},
}
allowed = [
    "启动拾语.command", "启动拾语.cmd", "studio/README.md",
    "studio/server.mjs", "studio/registry.mjs", "studio/start.mjs",
    "docs/拾语-验收.md", "docs/拾语-整体方案.md",
    "output/playwright/evidence.json", "output/playwright/test-results.txt",
    "output/playwright/flow-results.txt",
]
allowed += ["studio/test/" + name for name in ("browser.mjs", "domain.test.mjs", "management.test.mjs")]
allowed += ["studio/public/" + name for name in (
    "app.mjs", "domain.mjs", "admin.mjs", "ui.mjs", "views.mjs", "space.mjs",
    "style-engine.mjs", "dialogs.mjs", "style.css", "client.html", "admin.html",
)]
allowed += ["output/playwright/" + name + ".png" for name in (
    "admin", "bad-import", "calendar", "contacts-1280", "contacts-1440", "draft", "empty",
    "expired", "inventory", "learning", "loading", "mobile-learning", "mobile-list", "mobile-profile",
    "queue", "rules", "seats", "style", "guide", "guide-new", "login", "mobile-chat",
    "mobile-recent", "recent-1440", "recent-1280", "recent-takeover", "resource-issues",
    "message-center", "queue-merged", "practice-pending", "practice-ready",
    "mobile-message-center", "mobile-practice",
)]
for name in allowed:
    path = ROOT / name
    if not path.is_file() or path.resolve() != path:
        raise ValueError(name)
with ZipFile(archive, mode="x", compression=ZIP_DEFLATED) as z:
    for name in allowed:
        z.write(ROOT / name, folder + name)
    z.writestr(folder+"package.json", json.dumps(manifest, indent=2) + "\n")
    z.writestr(folder+"README.md", (ROOT/"studio/README.md").read_text(encoding="utf8").replace("../docs/", "docs/"))
with ZipFile(archive) as z:
    assert not z.testzip()
    assert len(z.namelist()) == len(allowed) + 2
    for name in allowed:
        assert (ROOT/name).read_bytes() == z.read(folder+name)
    print(archive.name, len(z.namelist()), "files, verified")

