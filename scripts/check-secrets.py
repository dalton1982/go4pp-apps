#!/usr/bin/env python3
"""Scan source, Git history and packages without logging matched content."""
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile

ARCHIVE_SUFFIXES = (".zip", ".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tar.xz", ".7z", ".rar")
SECRET_SUFFIXES = {".kdbx", ".key", ".p12", ".pem", ".pfx", ".sqlite", ".sqlite3"}
ENV_TEMPLATES = {".dist", ".example", ".sample", ".template"}
HASH = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")

def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)

def private_filename(relative):
    name = PurePosixPath(relative).name.lower()
    suffix = PurePosixPath(name).suffix
    is_runtime_env = (
        name == ".env" or (name.startswith(".env.") and suffix not in ENV_TEMPLATES)
    )
    return is_runtime_env or suffix in SECRET_SUFFIXES or name in {"id_rsa", "id_ed25519"}

def check_path_names(names):
    count = sum(private_filename(name) for name in names)
    if count:
        print(f"Publicação bloqueada. Arquivos de configuração privada: {count}.", file=sys.stderr)
        raise SystemExit(1)

def check_archive_names(path):
    name = path.name.lower()
    if name.endswith(".zip"):
        with zipfile.ZipFile(path) as archive:
            members = archive.infolist()
            if any(member.flag_bits & 1 for member in members):
                raise RuntimeError("Pacote criptografado impede a verificação.")
            check_path_names(member.filename for member in members if not member.is_dir())
    elif name.endswith((".7z", ".rar")):
        raise RuntimeError("Use pacote ZIP ou TAR para verificar a publicação.")
    else:
        with tarfile.open(path, mode="r|*") as archive:
            check_path_names(member.name for member in archive if member.isfile())


def run_gitleaks(binary, config_path, ignore_path, mode, path, *flags):
    command = [
        binary, mode, "--no-banner", "--redact=100", "--exit-code=17",
        "--config", str(config_path), "--gitleaks-ignore-path", str(ignore_path),
        "--ignore-gitleaks-allow", *flags, "--", str(path)
    ]
    result = subprocess.run(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if result.returncode == 17:
        print("Publicação bloqueada. O verificador detectou possível credencial.", file=sys.stderr)
        raise SystemExit(1)
    if result.returncode:
        raise RuntimeError(f"Falha no verificador ({result.returncode}).")

def scan_git(binary, temp, config, ignore, revisions):
    repo = Path(os.fsdecode(git("rev-parse", "--show-toplevel").rstrip(b"\r\n")))
    names = git("log", "--format=", "--name-only", "-z", *revisions).split(b"\x00")
    check_path_names(os.fsdecode(name) for name in set(names) if name)
    run_gitleaks(binary, config, ignore, "git", repo, "--log-opts", " ".join(revisions))
    packages = temp / "packages"
    packages.mkdir()
    for entry in git("rev-list", "--objects", *revisions).splitlines():
        parts = entry.split(b" ", maxsplit=1)
        if len(parts) != 2:
            continue
        object_id, relative = (os.fsdecode(part) for part in parts)
        suffix = next((ext for ext in ARCHIVE_SUFFIXES if relative.lower().endswith(ext)), None)
        if suffix is None or not HASH.fullmatch(object_id):
            continue
        archive_path = packages / (object_id + suffix)
        with archive_path.open("wb") as archive:
            subprocess.run(["git", "cat-file", "blob", object_id], check=True,
                           stdout=archive, stderr=subprocess.DEVNULL)
        check_archive_names(archive_path)
    run_gitleaks(binary, config, ignore, "dir", packages, "--max-archive-depth=3")

def pushed_objects():
    objects = set()
    for line in sys.stdin:
        fields = line.split()
        if len(fields) != 4 or not HASH.fullmatch(fields[1]):
            raise RuntimeError("Dados do pre-push inválidos.")
        if any(digit != "0" for digit in fields[1]):
            objects.add(fields[1])
    return sorted(objects)

def main():
    args = sys.argv[1:]
    if args not in (["git"], ["pre-push"]) and not (len(args) == 2 and args[0] == "package"):
        raise RuntimeError("Uso: check-secrets.py git | pre-push | package DIRETORIO")
    revisions = pushed_objects() if args[0] == "pre-push" else ["--all", "HEAD"]
    if not revisions:
        return
    binary = shutil.which("gitleaks")
    if not binary:
        raise RuntimeError("Instale o Gitleaks e adicione-o ao PATH.")
    with tempfile.TemporaryDirectory(prefix="go4pp-security-") as work:
        temp = Path(work)
        config = temp / "gitleaks.toml"
        config.write_text("[extend]\nuseDefault = true\n", encoding="utf-8")
        ignore = temp / ".gitleaksignore"
        ignore.touch()
        if args[0] == "package":
            source = Path(args[1]).resolve(strict=True)
            if not source.is_dir():
                raise RuntimeError("Informe a pasta que contém o pacote ou o código.")
            files = [p for p in source.rglob("*") if p.is_file()]
            check_path_names(p.relative_to(source).as_posix() for p in files)
            for path in files:
                if path.name.lower().endswith(ARCHIVE_SUFFIXES):
                    check_archive_names(path)
            run_gitleaks(binary, config, ignore, "dir", source, "--max-archive-depth=3")
        else:
            scan_git(binary, temp, config, ignore, revisions)
    print("Verificação de credenciais concluída.")

if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        sys.exit(2)
    except (OSError, subprocess.CalledProcessError, tarfile.TarError, zipfile.BadZipFile):
        print("Não foi possível verificar toda a publicação.", file=sys.stderr)
        sys.exit(2)
