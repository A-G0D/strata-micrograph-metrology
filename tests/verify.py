"""Run from any working directory. Rebuild in an isolated, disposable copy."""
from hashlib import sha256
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parent.parent
digest = 'c49eaa140db8f60ff47be98015a2ed4251aa1e1390c437190232264eb9fe4055'
if sha256((root / 'data/silica.jpg').read_bytes()).hexdigest() != digest:
    raise ValueError('Example SEM digest mismatch')
with tempfile.TemporaryDirectory() as folder:
    work = Path(folder)/'copy'
    shutil.copytree(root, work, ignore=shutil.ignore_patterns('.git', 'node_modules', '__pycache__'))
    for case in ['units', 'train', 'evaluate', 'noise']:
        subprocess.run(['node', f'tests/{case}.mjs'], check=True, cwd=work)
        if case == 'train' and (work/'model.mjs').read_bytes() != (root/'model.mjs').read_bytes():
            raise ValueError('Rebuilt model differs from shipped model')
    subprocess.run([sys.executable, 'tests/browser.py'], check=True, cwd=work)
print('PASS — image digest, exact model rebuild, numerical and browser tests')
