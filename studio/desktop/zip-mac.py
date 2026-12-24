"""Keep executable modes and framework links, and declare Chinese names as UTF-8."""
from pathlib import Path
from stat import S_ISLNK
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import os
import sys
import time


def pack(source, target):
    root = source.resolve(strict=True)
    if root.name != "拾语.app" or not root.is_dir():
        raise ValueError("请指定拾语.app")
    with ZipFile(target, "x", compression=ZIP_DEFLATED) as archive:
        for path in [root, *sorted(root.rglob("*"))]:
            name = path.relative_to(root.parent).as_posix()
            meta = path.lstat()
            if S_ISLNK(meta.st_mode):
                dest = os.readlink(path)
                if os.path.isabs(dest) or root not in path.resolve(strict=True).parents:
                    raise ValueError("应用内的链接必须指向包内文件")
                info = ZipInfo(name, time.localtime(meta.st_mtime)[:6])
                info.create_system = 3
                info.external_attr = meta.st_mode << 16
                archive.writestr(info, os.fsencode(dest))
            elif path.is_dir() or path.is_file():
                archive.write(path, name)
            else:
                raise ValueError("应用包存在非常规文件")


if __name__ == "__main__":
    pack(Path(sys.argv[1]), Path(sys.argv[2]))
