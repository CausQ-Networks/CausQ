#!/usr/bin/env python3
"""Rsync only the paths that .cpanel.yml copies into the cPanel docroot.

Does not delete server-only files such as .htaccess, .well-known, or cgi-bin.
"""
import pathlib
import re
import subprocess
import sys

DEPLOY = "/home/tufadsas/causq.com"


def tasks(text):
    copies = []
    for raw in text.splitlines():
        line = raw.strip()
        recursive = re.search(r"/bin/cp -fR (\S+) (\S+)", line)
        plain = re.search(r"/bin/cp -f (\S+) (\S+)", line)
        match = recursive or plain
        if not match:
            continue
        src, dest = match.group(1), match.group(2)
        contents_only = src.endswith("/.")
        if contents_only:
            src = src[:-2]
        dest = dest.replace("$DEPLOYPATH", DEPLOY).rstrip("/")
        copies.append((src, dest, bool(recursive), contents_only))
    return copies


def remote_target(src, dest, recursive, contents_only):
    # cp -fR assets $DEPLOYPATH creates $DEPLOYPATH/assets.
    # cp -fR assets/img/motion/. $DEPLOYPATH/assets/img/motion/ copies contents.
    if recursive and not contents_only and dest == DEPLOY:
        return f"{DEPLOY}/{pathlib.PurePosixPath(src).name}"
    return dest


def main():
    copies = tasks(pathlib.Path(".cpanel.yml").read_text())
    if not copies:
        print("No copy tasks found in .cpanel.yml", file=sys.stderr)
        return 1

    subprocess.check_call(["ssh", "deploy", f"mkdir -p {DEPLOY}"])
    touched = []
    for src, dest, recursive, contents_only in copies:
        path = pathlib.Path(src)
        if not path.exists():
            print(f"Missing deploy source: {src}", file=sys.stderr)
            return 1
        target = remote_target(src, dest, recursive, contents_only)
        if recursive or path.is_dir():
            subprocess.check_call(["ssh", "deploy", f"mkdir -p {target}"])
            subprocess.check_call(["rsync", "-az", f"{src}/", f"deploy:{target}/"])
            touched.append(target)
        else:
            subprocess.check_call(["ssh", "deploy", f"mkdir -p {target}"])
            subprocess.check_call(["rsync", "-az", src, f"deploy:{target}/"])
            touched.append(f"{target}/{path.name}")
        print(f"synced {src} -> {target}")

    quoted = " ".join(f"'{path}'" for path in sorted(set(touched)))
    subprocess.check_call([
        "ssh",
        "deploy",
        f"chmod -R u+rwX,go+rX {quoted}",
    ])
    return 0


if __name__ == "__main__":
    sys.exit(main())
